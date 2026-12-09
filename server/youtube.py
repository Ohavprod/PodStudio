"""Upload finished videos to the user's YouTube channel (YouTube Data API v3).

The user makes their own Google Cloud project with an OAuth client of type "Desktop app" and pastes its
client ID and secret into the app once. Sign-in uses the loopback redirect (this local server), and the
refresh token is kept in <PODSTUDIO_HOME>/youtube.json on this computer only.
Note: Google keeps videos uploaded through an API project that has not passed its audit as private.
"""
import json, secrets, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

from . import store

CFG = store.BASE / "youtube.json"
AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN = "https://oauth2.googleapis.com/token"
API = "https://www.googleapis.com/youtube/v3"
UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos"
SCOPES = "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly"
CHUNK = 8 * 1024 * 1024          # multiple of 256 KiB, as the resumable protocol wants
_state = {}                       # pending sign-ins: state -> redirect_uri
_access = {"token": None, "exp": 0}


class YTError(Exception):
    pass


def load():
    try:
        return json.loads(CFG.read_text("utf-8"))
    except Exception:
        return {}


def save(c):
    CFG.parent.mkdir(parents=True, exist_ok=True)
    CFG.write_text(json.dumps(c, ensure_ascii=False, indent=1), "utf-8")


def status():
    c = load()
    return {"client": bool(c.get("client_id") and c.get("client_secret")), "connected": bool(c.get("refresh_token")),
            "channel": c.get("channel"), "client_id": c.get("client_id") or ""}


def set_client(cid, secret):
    c = load()
    if c.get("client_id") != cid:
        c.pop("refresh_token", None); c.pop("channel", None)
    c.update(client_id=cid.strip(), client_secret=secret.strip())
    save(c); _access.update(token=None, exp=0)


def disconnect():
    c = load()
    tok = c.pop("refresh_token", None); c.pop("channel", None); save(c)
    _access.update(token=None, exp=0)
    if tok:
        try:
            _post("https://oauth2.googleapis.com/revoke", {"token": tok})
        except Exception:
            pass


def _post(url, form):
    req = urllib.request.Request(url, data=urllib.parse.urlencode(form).encode(),
                                 headers={"Content-Type": "application/x-www-form-urlencoded"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        raise YTError(_err(e))


def _err(e):
    try:
        b = json.loads(e.read() or b"{}")
        er = b.get("error")
        if isinstance(er, dict):
            reason = ((er.get("errors") or [{}])[0]).get("reason") or er.get("status") or ""
            msg = er.get("message") or ""
            if reason == "quotaExceeded":
                return "נגמרה המכסה היומית של יוטיוב לפרויקט הזה. אפשר לנסות שוב מחר."
            if reason in ("uploadLimitExceeded",):
                return "הגעתם למגבלת ההעלאות של הערוץ להיום."
            if reason in ("youtubeSignupRequired",):
                return "לחשבון הגוגל הזה אין עדיין ערוץ יוטיוב. יוצרים ערוץ ומנסים שוב."
            return f"{msg} ({reason})" if reason else msg or f"HTTP {e.code}"
        if er == "invalid_grant":
            return "החיבור ליוטיוב פג. מתחברים מחדש."
        if er == "invalid_client":
            return "ה-Client ID או ה-Secret לא נכונים."
        return b.get("error_description") or str(er) or f"HTTP {e.code}"
    except Exception:
        return f"HTTP {e.code}"


def auth_url(redirect_uri):
    c = load()
    if not c.get("client_id"):
        raise YTError("קודם מדביקים Client ID ו-Secret")
    st = secrets.token_urlsafe(16)
    _state[st] = redirect_uri
    q = {"client_id": c["client_id"], "redirect_uri": redirect_uri, "response_type": "code", "scope": SCOPES,
         "access_type": "offline", "prompt": "consent", "state": st, "include_granted_scopes": "true"}
    return AUTH + "?" + urllib.parse.urlencode(q)


def finish_auth(code, state):
    redirect = _state.pop(state or "", None)
    if not redirect:
        raise YTError("הבקשה פגה. מנסים להתחבר שוב מהתוכנה.")
    c = load()
    tok = _post(TOKEN, {"code": code, "client_id": c["client_id"], "client_secret": c["client_secret"],
                        "redirect_uri": redirect, "grant_type": "authorization_code"})
    if not tok.get("refresh_token"):
        raise YTError("גוגל לא החזיר הרשאה קבועה. מנסים שוב.")
    c["refresh_token"] = tok["refresh_token"]
    _access.update(token=tok.get("access_token"), exp=time.time() + float(tok.get("expires_in") or 0) - 60)
    save(c)
    try:
        ch = _api_get("/channels?part=snippet&mine=true")
        it = (ch.get("items") or [{}])[0]
        c["channel"] = (it.get("snippet") or {}).get("title") or ""
        save(c)
    except Exception:
        pass
    return c.get("channel")


def token():
    if _access["token"] and time.time() < _access["exp"]:
        return _access["token"]
    c = load()
    if not c.get("refresh_token"):
        raise YTError("לא מחוברים ליוטיוב")
    t = _post(TOKEN, {"client_id": c["client_id"], "client_secret": c["client_secret"],
                      "refresh_token": c["refresh_token"], "grant_type": "refresh_token"})
    _access.update(token=t["access_token"], exp=time.time() + float(t.get("expires_in") or 3600) - 60)
    return _access["token"]


def _api_get(path):
    req = urllib.request.Request(API + path, headers={"Authorization": "Bearer " + token()})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise YTError(_err(e))


def upload(path, title, description="", privacy="private", tags=None, made_for_kids=False,
           progress=lambda f: None, cancelled=lambda: False):
    """Resumable upload. Returns the video id."""
    path = Path(path)
    size = path.stat().st_size
    meta = {"snippet": {"title": (title or path.stem)[:100], "description": (description or "")[:5000],
                        "categoryId": "22"},
            "status": {"privacyStatus": privacy if privacy in ("private", "unlisted", "public") else "private",
                       "selfDeclaredMadeForKids": bool(made_for_kids)}}
    if tags:
        meta["snippet"]["tags"] = [t.strip() for t in tags if t.strip()][:30]
    req = urllib.request.Request(UPLOAD + "?uploadType=resumable&part=snippet,status", method="POST",
                                 data=json.dumps(meta).encode(),
                                 headers={"Authorization": "Bearer " + token(),
                                          "Content-Type": "application/json; charset=UTF-8",
                                          "X-Upload-Content-Length": str(size), "X-Upload-Content-Type": "video/mp4"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            loc = r.headers["Location"]
    except urllib.error.HTTPError as e:
        raise YTError(_err(e))
    pos, tries = 0, 0
    with open(path, "rb") as f:
        while pos < size:
            if cancelled():
                raise YTError("ההעלאה בוטלה")
            f.seek(pos)
            chunk = f.read(CHUNK)
            end = pos + len(chunk) - 1
            put = urllib.request.Request(loc, data=chunk, method="PUT",
                                         headers={"Authorization": "Bearer " + token(), "Content-Length": str(len(chunk)),
                                                  "Content-Range": f"bytes {pos}-{end}/{size}"})
            try:
                with urllib.request.urlopen(put, timeout=300) as r:
                    body = json.loads(r.read() or b"{}")
                    progress(1.0)
                    return body.get("id")
            except urllib.error.HTTPError as e:
                if e.code == 308:                       # chunk stored, continue after the last byte Google has
                    rng = e.headers.get("Range")
                    pos = int(rng.split("-")[1]) + 1 if rng else 0
                    tries = 0
                    progress(pos / size)
                    continue
                if e.code in (500, 502, 503, 504) and tries < 5:
                    tries += 1; time.sleep(2 ** tries); pos = _resume_pos(loc, size, pos); continue
                raise YTError(_err(e))
            except (urllib.error.URLError, TimeoutError, ConnectionError):
                if tries >= 5:
                    raise YTError("החיבור לאינטרנט נפל באמצע ההעלאה")
                tries += 1; time.sleep(2 ** tries); pos = _resume_pos(loc, size, pos)
    raise YTError("ההעלאה לא הסתיימה")


def _resume_pos(loc, size, fallback):
    """Ask Google how much it has after a broken connection."""
    req = urllib.request.Request(loc, data=b"", method="PUT",
                                 headers={"Authorization": "Bearer " + token(), "Content-Range": f"bytes */{size}"})
    try:
        urllib.request.urlopen(req, timeout=30)
        return size
    except urllib.error.HTTPError as e:
        if e.code == 308:
            rng = e.headers.get("Range")
            return int(rng.split("-")[1]) + 1 if rng else 0
    except Exception:
        pass
    return fallback
