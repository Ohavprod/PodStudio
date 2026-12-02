"""Turn speaker activity into a multicam edit (list of segments)."""
import numpy as np

GROUP = "split"


def speaker_cams(p):
    m = {}
    for c in p["cameras"]:
        if c.get("speaker") and c["speaker"] not in ("wide",) and c["speaker"] not in m:
            m[c["speaker"]] = c["id"]
    return m


def group_shot(p):
    wide = next((c["id"] for c in p["cameras"] if c.get("speaker") == "wide"), None)
    if wide:
        return wide
    return GROUP if len(speaker_cams(p)) >= 2 else (p["cameras"][0]["id"] if p["cameras"] else GROUP)


def auto_edit(p):
    s = p["settings"]
    act = p["activity"]
    hop = act["hop"]
    labels = act["labels"]
    dur = p["sync"]["duration"]
    cams = speaker_cams(p)
    grp = group_shot(p)

    def target(l):
        if l == "both":
            return grp if s["overlap_split"] else None
        if l in cams:
            return cams[l]
        if l:
            return grp
        return None

    T = [target(l) for l in labels]
    intro = float(s["intro_split"] or 0)
    first_speaker = next((t for t in T if t and t != grp), grp)
    cur = grp if intro > 0 else first_speaker
    cur_start = 0.0
    cuts = [(0.0, cur)]
    i0 = int(intro / hop)
    run_shot, run_start = None, None
    for i in range(i0, len(T)):
        t = i * hop
        cand = T[i]
        if cand is None or cand == cur:
            if cand == cur:
                run_shot = None
            continue
        if cand != run_shot:
            run_shot, run_start = cand, t
        need = s["switch_delay"] if cand != grp else max(1.0, s["switch_delay"] * 2)
        if t - run_start + hop >= need and run_start - cur_start >= s["min_shot"]:
            cut_t = max(cur_start + s["min_shot"], run_start - 0.15)
            if intro > 0 and len(cuts) == 1:
                cut_t = max(cut_t, intro)
            cuts.append((round(cut_t, 2), cand))
            cur, cur_start, run_shot = cand, cut_t, None
    # first cut after intro: if nobody triggered, switch at intro end to whoever talks
    if intro > 0 and len(cuts) == 1 and dur > intro:
        cuts.append((intro, first_speaker))
    segs = []
    for k, (t, shot) in enumerate(cuts):
        end = cuts[k + 1][0] if k + 1 < len(cuts) else dur
        if end - t > 0.05:
            segs.append({"start": round(t, 2), "end": round(end, 2), "shot": shot, "zoom": 0})
    segs = merge_same(segs)
    if s["punch_in"]:
        segs = punch_in(segs, labels, hop, s, set(cams.values()))
    return segs


def merge_same(segs):
    out = []
    for g in segs:
        if out and out[-1]["shot"] == g["shot"] and out[-1].get("zoom", 0) == g.get("zoom", 0):
            out[-1]["end"] = g["end"]
        else:
            out.append(dict(g))
    return out


def punch_in(segs, labels, hop, s, speaker_cam_ids):
    """Alternate normal / close-up inside long single-speaker shots, cutting at small pauses."""
    every = float(s["punch_every"])
    silent = np.array([l == "" for l in labels])
    out = []
    for g in segs:
        if g["shot"] not in speaker_cam_ids or g["end"] - g["start"] < every * 1.6:
            out.append(g)
            continue
        t = g["start"]
        z = 0
        while g["end"] - t > every * 1.6:
            target = t + every
            # look for a pause near target (+-3s)
            a, b = int((target - 3) / hop), int((target + 3) / hop)
            best = None
            for i in range(max(a, 0), min(b, len(silent) - 2)):
                if silent[i] and silent[i + 1]:
                    if best is None or abs(i * hop - target) < abs(best - target):
                        best = i * hop + hop
            cut = round(best if best else target, 2)
            out.append({"start": round(t, 2), "end": cut, "shot": g["shot"], "zoom": z})
            t, z = cut, 1 - z
        out.append({"start": round(t, 2), "end": g["end"], "shot": g["shot"], "zoom": z})
    return out


def shot_at(segs, t):
    for g in segs:
        if g["start"] <= t < g["end"]:
            return g
    return segs[-1] if segs else None
