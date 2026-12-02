"""Streaming spectral noise reduction (hiss / hum / room tone) for one mic.

STFT (sqrt-Hann, 75% overlap) -> per-bin noise floor tracked with minimum statistics ->
smoothed Wiener-style gain with a floor of -`nr` dB -> overlap-add. Fixed latency is compensated,
so output sample i corresponds to input sample i.
"""
import numpy as np
from scipy.ndimage import uniform_filter1d

N_FFT = 1024
HOP = 256


class Denoiser:
    def __init__(self, nr_db=12.0, over=1.6):
        self.gmin = 10 ** (-abs(nr_db) / 20)
        self.over = over
        self.win = np.sqrt(np.hanning(N_FFT + 1)[:-1]).astype(np.float64)
        self.inbuf = np.zeros(N_FFT - HOP)
        self.olabuf = np.zeros(N_FFT)
        self.noise = None
        self.pprev = None
        self.gprev = None
        self.pending = np.zeros(0)
        self.skip = N_FFT - HOP  # latency to drop at start
        self.frames = 0

    def _frames(self, x):
        n = (len(x) - N_FFT) // HOP + 1
        if n <= 0:
            return np.zeros((0, N_FFT)), 0
        idx = np.arange(N_FFT)[None, :] + HOP * np.arange(n)[:, None]
        return x[idx], n

    def _process_block(self, x):
        buf = np.concatenate([self.inbuf, x])
        F, n = self._frames(buf)
        if n == 0:
            self.inbuf = buf
            return np.zeros(0)
        self.inbuf = buf[n * HOP:]
        X = np.fft.rfft(F * self.win, axis=1)
        P = (X.real ** 2 + X.imag ** 2)
        if self.noise is None:
            self.noise = np.median(P[: max(1, min(len(P), 40))], axis=0) * 1.4 + 1e-12
            self.pprev = P[0].copy()
            self.gprev = np.ones(P.shape[1])
        G = np.empty_like(P)
        noise, pprev, gprev = self.noise, self.pprev, self.gprev
        for i in range(n):
            p = 0.6 * P[i] + 0.4 * pprev  # temporal smoothing of the periodogram
            pprev = p
            # minimum statistics: fall fast, rise slowly (~1.5 dB/s)
            # noise-like bins update a running mean; others let the estimate creep up slowly
            quiet = p < 2.5 * noise
            noise = np.where(quiet, 0.96 * noise + 0.04 * p, noise * 1.0006)
            g = 1.0 - self.over * noise / (p + 1e-12)
            g = np.clip(g, self.gmin, 1.0)
            g = np.maximum(g, 0.6 * gprev)  # release smoothing against musical noise
            gprev = g
            G[i] = g
        self.noise, self.pprev, self.gprev = noise, pprev, gprev
        G = uniform_filter1d(G, 3, axis=1)
        Y = np.fft.irfft(X * G, N_FFT, axis=1) * self.win
        out = np.zeros(n * HOP)
        ola = self.olabuf
        for i in range(n):
            ola[:] += Y[i]
            out[i * HOP:(i + 1) * HOP] = ola[:HOP]
            ola[:-HOP] = ola[HOP:]
            ola[-HOP:] = 0
        # sqrt-hann^2 with 75% overlap sums to 2.0
        return out / 2.0

    def feed(self, x, final=False):
        y = self._process_block(np.asarray(x, dtype=np.float64))
        if final:
            y = np.concatenate([y, self._process_block(np.zeros(N_FFT * 2))])
        if self.skip:
            k = min(self.skip, len(y))
            y = y[k:]
            self.skip -= k
        self.pending = np.concatenate([self.pending, y])

    def take(self, n):
        out = self.pending[:n]
        self.pending = self.pending[n:]
        if len(out) < n:
            out = np.pad(out, (0, n - len(out)))
        return out.astype(np.float32)
