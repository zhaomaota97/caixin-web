#!/usr/bin/env python3
"""为 caixin-web 建 Logto API resource + 应用（default 租户）。"""

import json
import os
import urllib.error
import urllib.parse
import urllib.request

TOKEN_URL = "https://admin.auth.focus.beer/oidc/token"
API = "https://auth.focus.beer/api"
RESOURCE = "https://default.logto.app/api"
CID = "m-default"
SECRET = os.environ["LOGTO_M_DEFAULT_SECRET"]   # 从环境变量取，勿写死（会进公开仓库）

API_INDICATOR = "https://caixin.focus.beer/api"
APP_NAME = "caixin-web"
REDIRECT_URIS = ["https://caixin.focus.beer/callback", "http://localhost:5173/callback"]


def token() -> str:
    data = urllib.parse.urlencode({
        "grant_type": "client_credentials",
        "client_id": CID,
        "client_secret": SECRET,
        "resource": RESOURCE,
        "scope": "all",
    }).encode()
    req = urllib.request.Request(TOKEN_URL, data=data,
                                headers={"Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read())["access_token"]


def call(tok: str, method: str, path: str, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method,
                                headers={"Authorization": f"Bearer {tok}",
                                         "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            raw = resp.read()
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as error:
        raw = error.read()
        try:
            return error.code, json.loads(raw)
        except json.JSONDecodeError:
            return error.code, raw.decode("utf-8", "replace")


def main() -> None:
    tok = token()

    # 1) API resource
    st, resources = call(tok, "GET", "/resources")
    existing = next((r for r in (resources or []) if r.get("indicator") == API_INDICATOR), None)
    if existing:
        res = existing
        print(f"[resource] 已存在 {res['id']}")
    else:
        st, res = call(tok, "POST", "/resources", {
            "name": "caixin-web API",
            "indicator": API_INDICATOR,
        })
        print(f"[resource] 创建 -> {st} {res if st != 200 else res.get('id')}")

    # 2) scope
    st, scopes = call(tok, "GET", f"/resources/{res['id']}/scopes")
    scope = next((s for s in (scopes or []) if s.get("name") == "read"), None)
    if scope:
        print(f"[scope] 已存在 {scope['id']}")
    else:
        st, scope = call(tok, "POST", f"/resources/{res['id']}/scopes", {
            "name": "read",
            "description": "读取财新周刊内容",
        })
        print(f"[scope] 创建 -> {st} {scope if st != 200 else scope.get('id')}")

    # 3) 应用
    st, apps = call(tok, "GET", "/applications")
    app = next((a for a in (apps or []) if a.get("name") == APP_NAME), None)
    if app:
        print(f"[app] 已存在 {app['id']}")
    else:
        st, app = call(tok, "POST", "/applications", {
            "name": APP_NAME,
            "type": "SPA",
            "description": "财新周刊 PC 网页版",
            "oidcClientMetadata": {
                "redirectUris": REDIRECT_URIS,
                "postLogoutRedirectUris": [u.replace("/callback", "/") for u in REDIRECT_URIS],
            },
        })
        print(f"[app] 创建 -> {st} client_id={app.get('id') if st == 200 else app}")

    # 4) 给应用授权该 scope
    st, result = call(tok, "POST", f"/applications/{app['id']}/scopes", {"scopeIds": [scope["id"]]})
    print(f"[app-scope] POST /applications/{app['id']}/scopes -> {st} {str(result)[:160]}")

    st, app_scopes = call(tok, "GET", f"/applications/{app['id']}/scopes")
    if st == 200:
        print("[app-scope] 现有:", [(s.get('name'), s.get('resourceId')) for s in app_scopes])

    print(json.dumps({
        "indicator": API_INDICATOR,
        "scope": "read",
        "client_id": app["id"],
        "redirect_uris": REDIRECT_URIS,
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
