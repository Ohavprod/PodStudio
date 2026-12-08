"""Suggest short clips (Reels / Shorts / TikTok) from the episode.

Works offline from what the project already has: the transcript (subtitles), who talks when, and the
loudness of the mix. Candidate clips start and end on sentence boundaries; each one is scored on:
  hook       - opens with a question or a strong phrase
  energy     - louder / more animated than the episode average
  pace       - words per second above average
  exchange   - back-and-forth between speakers
  keywords   - punchy words (secret, never, most, mistake, numbers ...)
  complete   - ends on a full sentence
and the best non-overlapping clips are returned.
"""
import re
import numpy as np
from . import store

QUESTION_START = re.compile(r"^(למה|איך|מה|מי|מתי|האם|כמה|איפה|מאיפה|נכון ש)")
END = re.compile(r"[.?!…]$")
KEYWORDS = {
    # strong / emotional
    "הכי": 1.0, "אף פעם": 1.4, "תמיד": 0.8, "בחיים": 1.0, "מטורף": 1.4, "מדהים": 1.0, "משוגע": 1.2,
    "סוד": 1.6, "טעות": 1.4, "טעויות": 1.4, "האמת": 1.2, "בעצם": 0.4, "פחד": 1.2, "כסף": 1.0, "מיליון": 1.4,
    "חשוב": 0.9, "טיפ": 1.4, "טריק": 1.4, "שיעור": 1.0, "למדתי": 1.2, "הבנתי": 1.0, "שינה לי": 1.4,
    "לא תאמינו": 1.8, "תקשיבו": 1.2, "בוא נגיד": 0.6, "הדבר הראשון": 1.2, "הבעיה": 1.0, "הפתרון": 1.2,
    "צחוק": 1.0, "מצחיק": 1.0, "סיפור": 0.8, "פעם אחת": 1.0, "פתאום": 1.0, "לגמרי": 0.5, "ממש": 0.3,
}
NUM = re.compile(r"\d")


def _energy(p, hop=0.5):
    """Loudness (dB) of the mix every `hop` seconds, or None."""
    f = store.path(p["id"], "cache", "mix16k.wav")
    if not f.exists():
        return None
    import soundfile as sf
    x, sr = sf.read(str(f), dtype="float32")
    if x.ndim > 1:
        x = x.mean(1)
    n = int(sr * hop)
    k = len(x) // n
    if k == 0:
        return None
    rms = np.sqrt(np.mean(x[: k * n].reshape(k, n) ** 2, axis=1) + 1e-10)
    return 20 * np.log10(rms), hop


def _kw(text):
    s, hits = 0.0, []
    for w, v in KEYWORDS.items():
        if w in text:
            s += v
            hits.append(w)
    if NUM.search(text):
        s += 0.6
    return s, hits


def suggest(p, min_len=20.0, max_len=60.0, n=6):
    subs = sorted(p.get("subtitles") or [], key=lambda s: s["start"])
    if len(subs) < 3:
        return []
    dur = p["sync"]["duration"]
    en = _energy(p)
    if en:
        db, ehop = en
        voiced = db[db > np.percentile(db, 30)] if len(db) > 10 else db
        e_mu, e_sd = float(np.mean(voiced)), float(np.std(voiced) + 1e-6)
    words = [len(s["text"].split()) for s in subs]
    total_speech = sum(s["end"] - s["start"] for s in subs) or 1
    wps_mu = sum(words) / total_speech
    kw = [_kw(s["text"]) for s in subs]

    def starts_sentence(i):
        return i == 0 or subs[i]["start"] - subs[i - 1]["end"] > 0.5 or END.search(subs[i - 1]["text"]) \
            or subs[i].get("speaker") != subs[i - 1].get("speaker")

    def ends_sentence(j):
        return j == len(subs) - 1 or subs[j + 1]["start"] - subs[j]["end"] > 0.5 or END.search(subs[j]["text"]) \
            or subs[j].get("speaker") != subs[j + 1].get("speaker")

    target = (min_len + max_len) / 2
    cands = []
    for i in range(len(subs)):
        if not starts_sentence(i):
            continue
        a = max(0.0, subs[i]["start"] - 0.15)
        for j in range(i, len(subs)):
            b = min(dur, subs[j]["end"] + 0.25)
            L = b - a
            if L > max_len:
                break
            if L < min_len or not ends_sentence(j):
                continue
            seg = subs[i:j + 1]
            text = " ".join(s["text"] for s in seg)
            reasons = []
            # hook: first two lines
            opening = " ".join(s["text"] for s in seg[:2])
            hook = 0.0
            if QUESTION_START.search(seg[0]["text"]) or "?" in opening:
                hook += 1.6; reasons.append("נפתח בשאלה")
            k_open = sum(kw[x][0] for x in range(i, min(j + 1, i + 2)))
            if k_open >= 1.2:
                hook += min(1.5, k_open * 0.6)
                if "נפתח בשאלה" not in reasons:
                    reasons.append("פתיחה חזקה")
            # energy
            energy = 0.0
            if en:
                ia, ib = int(a / ehop), max(int(a / ehop) + 1, int(b / ehop))
                w = db[ia:ib]
                w = w[w > e_mu - 2 * e_sd] if len(w) else w
                if len(w):
                    energy = float((np.mean(w) - e_mu) / e_sd)
                    if energy > 0.35:
                        reasons.append("רגע אנרגטי")
            # pace
            speech = sum(s["end"] - s["start"] for s in seg) or 1
            pace = (sum(words[i:j + 1]) / speech) / wps_mu - 1
            if pace > 0.12:
                reasons.append("קצב מהיר")
            # exchange
            turns = sum(1 for x, y in zip(seg, seg[1:]) if x.get("speaker") != y.get("speaker"))
            exch = min(1.5, turns / max(1.0, L / 15))
            if turns >= 2:
                reasons.append("חילופי דברים")
            # keywords
            ks = sum(kw[x][0] for x in range(i, j + 1))
            hits = sorted({h for x in range(i, j + 1) for h in kw[x][1]})
            if hits:
                reasons.append("מילים חזקות: " + ", ".join(hits[:3]))
            complete = 0.6 if END.search(seg[-1]["text"]) else 0.0
            fit = -abs(L - target) / target
            score = 1.3 * hook + 0.9 * energy + 0.8 * pace + 0.6 * exch + 0.45 * min(4, ks) + complete + 0.8 * fit
            # title: the punchiest line
            best = max(range(i, j + 1), key=lambda x: kw[x][0] + (1.5 if QUESTION_START.search(subs[x]["text"]) or "?" in subs[x]["text"] else 0))
            title = subs[best]["text"]
            if len(title.split()) < 4 and best + 1 <= j:
                title += " " + subs[best + 1]["text"]
            cands.append({"start": round(a, 2), "end": round(b, 2), "score": score, "title": title,
                          "text": text, "reasons": reasons})
    cands.sort(key=lambda c: -c["score"])
    out = []
    for c in cands:
        if all(c["end"] <= o["start"] or c["start"] >= o["end"] for o in out):
            out.append(c)
        if len(out) >= n:
            break
    if out:
        top, low = out[0]["score"], min(o["score"] for o in out)
        for o in out:
            o["stars"] = 3 if o["score"] >= top - (top - low) * 0.34 else 2 if o["score"] >= top - (top - low) * 0.67 else 1
            o["score"] = round(o["score"], 2)
    return out
