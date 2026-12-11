import json
import os
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from fastapi import HTTPException


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        return None


firebase_http = build_opener(ProxyHandler({}), NoRedirect())


def firebase_api_key():
    key = os.getenv("SOMOY_FIREBASE_API_KEY", "").strip()
    return key if re.fullmatch(r"AIza[0-9A-Za-z_-]{35}", key) else ""


def verified_firebase_user(id_token):
    key = firebase_api_key()
    if not key:
        raise HTTPException(503, "Firebase sign-in is unavailable.")
    query = urlencode({"key": key})
    request = Request(f"https://identitytoolkit.googleapis.com/v1/accounts:lookup?{query}",
                      data=json.dumps({"idToken": id_token}).encode(), headers={"Content-Type": "application/json"})
    try:
        with firebase_http.open(request, timeout=8) as response:
            users = json.loads(response.read(65536))["users"]
            if len(users) != 1 or not isinstance(users[0], dict):
                raise ValueError("Invalid Firebase account")
            user = users[0]
    except HTTPError as error:
        if error.code in (400, 401, 404):
            raise HTTPException(401, "Your Firebase sign-in expired. Sign in again.") from None
        raise HTTPException(503, "Firebase sign-in is temporarily unavailable.") from None
    except (URLError, OSError, ValueError, KeyError, TypeError) as error:
        raise HTTPException(503, "Firebase sign-in is temporarily unavailable.") from None
    uid, email = user.get("localId"), user.get("email")
    if user.get("disabled") or not isinstance(uid, str) or not 1 <= len(uid) <= 128 or not isinstance(email, str):
        raise HTTPException(401, "This Firebase account cannot sign in.")
    if user.get("emailVerified") is not True:
        raise HTTPException(403, "Verify your email address before signing in.")
    email = email.strip().lower()
    if not 3 <= len(email) <= 254:
        raise HTTPException(401, "This Firebase account cannot sign in.")
    name = user.get("displayName")
    return uid, email, name.strip()[:120] if isinstance(name, str) else ""
