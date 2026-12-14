"""Logto「自带 UI」登录（Experience API）—— Python 实现。

给 App 用的：不跳浏览器、不嵌 WebView，App 用原生表单提交，
后端照 Logto 托管登录页的顺序调一遍这套接口，最后拿真实 Logto token 返回给 App。

    1) GET  /oidc/auth?...              建交互会话（拿 cookie）
    2) PUT  /api/experience             初始化（interactionEvent=SignIn/Register）
    3) POST /api/experience/verification/password                 账号密码校验
       POST /api/experience/verification/verification-code        发短信验证码
       POST /api/experience/verification/verification-code/verify 校验验证码
    4) POST /api/experience/submit      拿到 redirectTo（内含 code）
    5) POST /oidc/token                 code + PKCE 换 token

会话（cookie + PKCE + state）按 flow_id 暂存内存，5 分钟过期。
"""

import base64
import hashlib
import os
import re
import secrets
import threading
import time
import uuid

import requests

LOGTO = (os.environ.get("LOGTO_ENDPOINT") or "https://auth.focus.beer").rstrip("/")
APP_ID = os.environ.get("LOGTO_APP_ID") or ""
REDIRECT_URI = os.environ.get("LOGTO_REDIRECT_URI") or "com.zhouyu.kancaixin:/callback"
API_RESOURCE = os.environ.get("LOGTO_API_RESOURCE") or "https://caixin.focus.beer/api"
SCOPE = os.environ.get("LOGTO_SCOPE") or "openid profile offline_access"

FLOW_TTL = 5 * 60
_TIMEOUT = 20

_flows: dict[str, dict] = {}
_lock = threading.Lock()




def _friendly(message: str | None) -> str:
    """把 Logto 的英文错误翻译成能直接展示给用户的中文。"""
    text = str(message or "").strip()
    if not text:
        return ""
    lowered = text.lower()
    if "identifier not found" in lowered or "identifier_not_found" in lowered:
        return "登录信息已失效，请重新获取验证码"
    if "incorrect account or password" in lowered or "invalid_credentials" in lowered:
        return "账号或密码不正确"
    if "verification code" in lowered and ("expired" in lowered or "invalid" in lowered):
        return "验证码不正确或已过期"
    if "session not found" in lowered or "session_not_found" in lowered:
        return "登录会话已过期，请重新操作"
    if "frequency" in lowered or "business_limit" in lowered or "freq" in lowered:
        return "短信发送太频繁，请 1 分钟后再试"
    if "connector" in lowered:
        return "短信发送失败，请稍后重试"
    return ""

class LogtoError(Exception):
    """可直接展示给用户的登录错误。"""


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _sweep() -> None:
    now = time.time()
    with _lock:
        for key in [k for k, v in _flows.items() if now - v["created_at"] > FLOW_TTL]:
            _flows.pop(key, None)


def _call(session: requests.Session, url: str, method: str = "GET", body=None, headers=None):
    merged = {"Content-Type": "application/json", "origin": LOGTO}
    if headers:
        merged.update(headers)
    return session.request(
        method,
        url,
        json=body,
        headers=merged,
        allow_redirects=False,
        timeout=_TIMEOUT,
    )


def _json(resp) -> dict:
    try:
        return resp.json()
    except Exception:  # noqa: BLE001
        return {"raw": resp.text[:200]}


def _start_flow(interaction_event: str = "SignIn") -> tuple[str, dict]:
    """步骤 1-2：建交互会话并初始化 experience，返回 flow_id 和会话对象。"""
    if not APP_ID:
        raise LogtoError("服务端未配置 LOGTO_APP_ID")

    session = requests.Session()
    state = str(uuid.uuid4())
    verifier = _b64url(secrets.token_bytes(32))
    challenge = _b64url(hashlib.sha256(verifier.encode()).digest())

    auth_url = f"{LOGTO}/oidc/auth"
    params = {
        "client_id": APP_ID,
        "redirect_uri": REDIRECT_URI,
        "response_type": "code",
        "scope": SCOPE,
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "resource": API_RESOURCE,
        # 必须带 prompt=consent：否则 Logto 会静默剥掉 offline_access，
        # 导致拿不到 refresh_token（token 只能用 1 小时就要重新登录）。
        # 同意页本身由 _resolve_code 里的 /api/interaction/consent 自动通过，用户看不到。
        "prompt": "consent",
    }
    auth_res = session.get(auth_url, params=params, allow_redirects=False, timeout=_TIMEOUT)
    if auth_res.status_code not in (200, 302, 303):
        raise LogtoError(f"authorize 失败: {auth_res.status_code}")

    exp_res = _call(
        session,
        f"{LOGTO}/api/experience",
        method="PUT",
        body={"interactionEvent": interaction_event},
    )
    if exp_res.status_code >= 400:
        raise LogtoError(_json(exp_res).get("message") or f"experience 初始化失败: {exp_res.status_code}")

    flow_id = str(uuid.uuid4())
    flow = {
        "session": session,
        "state": state,
        "verifier": verifier,
        "identifier": None,
        "verification_id": None,
        "interaction_event": interaction_event,
        "created_at": time.time(),
    }
    with _lock:
        _flows[flow_id] = flow
    return flow_id, flow


def _pick(flow_id: str) -> dict:
    _sweep()
    flow = _flows.get(flow_id)
    if not flow:
        raise LogtoError("登录会话已过期，请重新尝试")
    return flow


def normalize_phone(raw: str) -> str:
    """规整成 Logto 认的形式。

    注意两个坑（都是实测出来的）：
    - 带 `+` 会被 Logto 的 Zod 正则拒掉（guard.invalid_input）
    - Logto 里用户的 primary_phone 存的是 `86` + 11 位（如 8618772851729），
      用裸 11 位去发码虽然是 200，但 submit 会报「识别不到账号」
    """
    s = re.sub(r"[\s-]", "", raw or "")
    m = re.fullmatch(r"\+?86(1\d{10})", s)
    if m:
        return "86" + m.group(1)
    if re.fullmatch(r"1\d{10}", s):
        return "86" + s
    if re.fullmatch(r"\+\d{6,15}", s):
        return s.lstrip("+")
    if re.fullmatch(r"\d{6,15}", s):
        return s
    raise LogtoError("手机号格式不正确")


# ── 手机验证码 ──────────────────────────────────────────────


def send_sms_code(raw_phone: str) -> dict:
    phone = normalize_phone(raw_phone)
    flow_id, flow = _start_flow("SignIn")
    flow["identifier"] = {"type": "phone", "value": phone}

    def send(event: str):
        return _call(
            flow["session"],
            f"{LOGTO}/api/experience/verification/verification-code",
            method="POST",
            body={"identifier": flow["identifier"], "interactionEvent": event},
        )

    resp = send("SignIn")
    data = _json(resp)

    if resp.status_code >= 400:
        msg = str(data.get("message") or "")
        needs_register = bool(re.search(r"not.?exist|not.?found|user_not_exist", msg, re.I)) or (
            data.get("code") == "user.user_not_exist"
        )
        if not needs_register:
            with _lock:
                _flows.pop(flow_id, None)
            raise LogtoError(_friendly(msg) or msg or f"发送验证码失败: {resp.status_code}")

        # 未注册手机号 → 走注册流程（注册后自动登录）
        with _lock:
            _flows.pop(flow_id, None)
        flow_id, flow = _start_flow("Register")
        flow["identifier"] = {"type": "phone", "value": phone}
        resp = send("Register")
        data = _json(resp)
        if resp.status_code >= 400:
            with _lock:
                _flows.pop(flow_id, None)
            raise LogtoError(_friendly(data.get("message")) or data.get("message") or f"发送验证码失败: {resp.status_code}")

    flow["verification_id"] = data.get("verificationId") or data.get("id")
    if not flow["verification_id"]:
        with _lock:
            _flows.pop(flow_id, None)
        raise LogtoError("验证码已发送但未拿到 verificationId")
    return {"flowId": flow_id, "phone": phone}


def verify_sms_code(flow_id: str, code: str) -> dict:
    flow = _pick(flow_id)
    if not flow.get("verification_id"):
        raise LogtoError("请先获取验证码")

    resp = _call(
        flow["session"],
        f"{LOGTO}/api/experience/verification/verification-code/verify",
        method="POST",
        body={
            "identifier": flow["identifier"],
            "verificationId": flow["verification_id"],
            "code": str(code or "").strip(),
        },
    )
    if resp.status_code >= 400:
        raise LogtoError(_friendly(_json(resp).get("message")) or "验证码不正确或已过期")

    tokens = _submit_and_exchange(flow)
    with _lock:
        _flows.pop(flow_id, None)
    return tokens


# ── 账号密码 ────────────────────────────────────────────────


def login_with_password(identifier: str, password: str, identifier_type: str = "username") -> dict:
    ident = {"type": identifier_type, "value": str(identifier or "").strip()}
    if not ident["value"]:
        raise LogtoError("请输入账号")
    if not password:
        raise LogtoError("请输入密码")

    flow_id, flow = _start_flow("SignIn")
    flow["identifier"] = ident

    resp = _call(
        flow["session"],
        f"{LOGTO}/api/experience/verification/password",
        method="POST",
        body={"identifier": ident, "password": password},
    )
    data = _json(resp)
    if resp.status_code >= 400:
        with _lock:
            _flows.pop(flow_id, None)
        message = str(data.get("message") or "")
        friendly = _friendly(message)
        if friendly:
            raise LogtoError(friendly)
        if re.search(r"invalid|incorrect|wrong|not.?match", message, re.I):
            raise LogtoError("账号或密码不正确")
        raise LogtoError(message or f"登录失败: {resp.status_code}")

    flow["verification_id"] = data.get("verificationId") or data.get("id")
    flow["needs_identification"] = True
    if not flow["verification_id"]:
        with _lock:
            _flows.pop(flow_id, None)
        raise LogtoError("校验通过但未拿到 verificationId")

    tokens = _submit_and_exchange(flow)
    with _lock:
        _flows.pop(flow_id, None)
    return tokens


# ── 公共：submit → code → token ──────────────────────────────


def _submit_and_exchange(flow: dict) -> dict:
    session: requests.Session = flow["session"]

    # submit 前必须把 verificationId 交给 identification（验证码和密码两条路都需要），
    # 否则 submit 会报 session.identifier_not_found。
    ident_resp = _call(
        session,
        f"{LOGTO}/api/experience/identification",
        method="POST",
        body={"verificationId": flow["verification_id"]},
    )
    if ident_resp.status_code >= 400 and ident_resp.status_code != 409:
        raise LogtoError(_friendly(_json(ident_resp).get("message")) or "识别账号失败")

    submit_resp = _call(session, f"{LOGTO}/api/experience/submit", method="POST", body={})
    data = _json(submit_resp)
    if submit_resp.status_code >= 400 or not data.get("redirectTo"):
        raise LogtoError(_friendly(data.get("message")) or data.get("message") or "登录未完成")

    code = _resolve_code(session, data["redirectTo"])
    if not code:
        raise LogtoError("未拿到授权码")

    token_res = requests.post(
        f"{LOGTO}/oidc/token",
        data={
            "grant_type": "authorization_code",
            "client_id": APP_ID,
            "code": code,
            "redirect_uri": REDIRECT_URI,
            "code_verifier": flow["verifier"],
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        timeout=_TIMEOUT,
    )
    tokens = _json(token_res)
    if token_res.status_code >= 400 or not tokens.get("access_token"):
        raise LogtoError(tokens.get("error_description") or tokens.get("error") or "换取 token 失败")
    return tokens


def _resolve_code(session: requests.Session, redirect_to: str) -> str | None:
    """跟随 Logto 的重定向链拿到 authorization code。

    submit 之后可能还会经过 /consent（第一方应用首次授权 API resource），
    需要调 /api/interaction/consent 表示同意，才会继续跳回我们的 callback。
    """
    from urllib.parse import parse_qs, urlparse

    current = redirect_to
    for _ in range(8):
        resp = session.get(current, allow_redirects=False, timeout=_TIMEOUT)
        location = resp.headers.get("location") or ""
        if not location:
            return None
        code = (parse_qs(urlparse(location).query).get("code") or [None])[0]
        if code:
            return code
        if "/consent" in location:
            consent = _call(
                session,
                f"{LOGTO}/api/interaction/consent",
                method="POST",
                body={},
            )
            if consent.status_code >= 400:
                raise LogtoError(_json(consent).get("message") or "授权确认失败")
            current = _json(consent).get("redirectTo") or ""
            if not current:
                return None
            continue
        current = location if location.startswith("http") else f"{LOGTO}{location}"
    return None



def refresh_tokens(refresh_token: str) -> dict:
    resp = requests.post(
        f"{LOGTO}/oidc/token",
        data={
            "grant_type": "refresh_token",
            "client_id": APP_ID,
            "refresh_token": refresh_token,
            "resource": API_RESOURCE,
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        timeout=_TIMEOUT,
    )
    data = _json(resp)
    if resp.status_code >= 400 or not data.get("access_token"):
        raise LogtoError(data.get("error_description") or data.get("error") or "续期失败")
    return data
