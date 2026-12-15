"""财新周刊网页版后端。

- 提供只读 API（/api/*），数据来自共享 PostgreSQL（platform-postgres 的 caixin 库）
- 同时把前端 dist/ 作为静态站点托管
- 所有 /api 请求必须带有效的 Logto access token（不校验角色，登录即可）

环境变量：
    DATABASE_URL    postgresql://caixin:***@platform-postgres:5432/caixin
    LOGTO_ISSUER    https://auth.focus.beer/oidc
    LOGTO_AUDIENCE  https://caixin.focus.beer/api
    PORT            8080
"""

import os
import time
import threading
from collections import deque
from datetime import datetime
from typing import Any
from contextlib import asynccontextmanager

import psycopg2
import psycopg2.extras
import psycopg2.pool
import requests
from pydantic import BaseModel
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from jwt import PyJWKClient
import jwt

from logto_flow import (  # noqa: E402
    LogtoError,
    login_with_password,
    refresh_tokens,
    send_sms_code,
    verify_sms_code,
)

DATABASE_URL = os.environ["DATABASE_URL"]
ISSUER = os.environ.get("LOGTO_ISSUER", "https://auth.focus.beer/oidc")
AUDIENCE = os.environ.get("LOGTO_AUDIENCE", "https://caixin.focus.beer/api")
STATIC_DIR = os.environ.get("STATIC_DIR", "/app/dist")
# 管理员账号（Logto 用户名，逗号分隔）：启动后这些人自动获得 admin 角色 + 直接通过白名单
ADMIN_USERNAMES = {
    x.strip() for x in (os.environ.get("ADMIN_USERNAMES", "zhaomaota97") or "").split(",") if x.strip()
}


MEMBERS_DDL = """
create table if not exists members (
    user_id    text primary key,
    username   text,
    name       text,
    role       text not null default 'user',
    status     text not null default 'pending',
    apps       jsonb not null default '{"caixin": true}'::jsonb,
    device_limit int not null default 1,
    vip_until  timestamptz,              -- NULL = 永久有效；有空值以外的时间 = 到期时间
    note       text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index if not exists members_status_idx on members (status);
alter table members add column if not exists device_limit int not null default 1;
alter table members add column if not exists vip_until timestamptz;

create table if not exists member_devices (
    user_id    text not null,
    device_id  text not null,
    label      text,
    first_seen timestamptz not null default now(),
    last_seen  timestamptz not null default now(),
    primary key (user_id, device_id)
);
create index if not exists member_devices_seen_idx on member_devices (user_id, last_seen desc);

create table if not exists activation_codes (
    code            text primary key,
    duration        text not null,                 -- 1m / 3m / 6m / 1y
    max_uses        int  not null default 1,
    used_count      int  not null default 0,
    code_expires_at timestamptz,                   -- NULL = 激活码本身不过期
    note            text,
    created_by      text,
    disabled        boolean not null default false,
    created_at      timestamptz not null default now()
);

create table if not exists code_redemptions (
    id            bigserial primary key,
    code          text not null,
    user_id       text not null,
    redeemed_at   timestamptz not null default now(),
    granted_until timestamptz
);
create unique index if not exists code_redemptions_once_idx on code_redemptions (code, user_id);
"""

DURATION_INTERVALS = {
    "1m": "1 month",
    "3m": "3 months",
    "6m": "6 months",
    "1y": "1 year",
}
# 激活码字符集：去掉容易混的 0/O/1/I
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

# 一台设备超过这么久没动静就算下线（可重新占用名额）
DEVICE_TTL_DAYS = int(os.environ.get("DEVICE_TTL_DAYS", "30"))

# ---- 反爬/防刷参数 ----
RATE_WINDOW = 60.0  # 统计窗口（秒）
RATE_PER_IP = int(os.environ.get("RATE_PER_IP", "120"))  # 每 IP 每分钟请求数
RATE_PER_USER = int(os.environ.get("RATE_PER_USER", "90"))  # 每账号每分钟请求数
HARD_BAN_SECONDS = int(os.environ.get("HARD_BAN_SECONDS", "900"))  # 触发封禁时长
BAD_UA_MARKERS = (
    "scrapy",
    "python-requests",
    "aiohttp",
    "go-http-client",
    "headlesschrome",
    "puppeteer",
    "playwright",
    "selenium",
    "wget",
)

_rate_lock = threading.Lock()
_ip_hits: dict[str, deque] = {}
_user_hits: dict[str, deque] = {}
_banned_until: dict[str, float] = {}
_trap_hits: dict[str, int] = {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """建表 + 幂等迁移（白名单表）。"""
    conn = get_pool().getconn()
    try:
        with conn.cursor() as cur:
            cur.execute(MEMBERS_DDL)
        conn.commit()
    finally:
        get_pool().putconn(conn)
    yield


app = FastAPI(
    title="caixin-web",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
    lifespan=lifespan,
)

_jwks = PyJWKClient(ISSUER.rstrip("/") + "/jwks", cache_keys=True)


# 不透明 token 的校验结果缓存（token -> (claims, 过期时间)）
_opaque_cache: dict[str, tuple[dict[str, Any], float]] = {}
_OPAQUE_TTL = 300.0


def _verify_opaque(token: str) -> dict[str, Any]:
    """不透明 token 交给 Logto 的 userinfo 端点校验（App 用 Experience API 登录拿到的就是这种）。"""
    now = time.time()
    cached = _opaque_cache.get(token)
    if cached and cached[1] > now:
        return cached[0]

    resp = requests.get(
        ISSUER.rstrip("/") + "/me",
        headers={"Authorization": f"Bearer {token}"},
        timeout=10,
    )
    if resp.status_code != 200:
        raise HTTPException(status_code=401, detail="token 已失效")
    info = resp.json()
    claims = {
        "sub": info.get("sub"),
        "username": info.get("username") or info.get("preferred_username"),
        "name": info.get("name"),
        "via": "userinfo",
    }
    if len(_opaque_cache) > 500:
        _opaque_cache.clear()
    _opaque_cache[token] = (claims, now + _OPAQUE_TTL)
    return claims


def verify_token(request: Request) -> dict[str, Any]:
    """校验 Bearer token：JWT 走 JWKS；不透明 token 走 userinfo。不校验角色。"""
    header = request.headers.get("authorization", "")
    if not header.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="需要登录")
    token = header[7:].strip()

    if token.count(".") != 2:
        return _verify_opaque(token)

    try:
        signing_key = _jwks.get_signing_key_from_jwt(token)
        return jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES384", "RS256"],
            audience=AUDIENCE,
            issuer=ISSUER,
        )
    except Exception as error:  # noqa: BLE001
        raise HTTPException(status_code=401, detail=f"token 无效: {type(error).__name__}") from error


_pool: psycopg2.pool.ThreadedConnectionPool | None = None


def get_pool() -> psycopg2.pool.ThreadedConnectionPool:
    global _pool
    if _pool is None:
        _pool = psycopg2.pool.ThreadedConnectionPool(1, 8, DATABASE_URL)
    return _pool


def db():
    """从连接池取连接，用完归还（不每请求新建，避免打满 max_connections）。"""
    pool_ = get_pool()
    conn = pool_.getconn()
    try:
        yield conn
    finally:
        try:
            conn.rollback()
        except Exception:  # noqa: BLE001
            pass
        pool_.putconn(conn)


def rows(cur) -> list[dict[str, Any]]:
    cols = [c.name for c in cur.description]
    return [dict(zip(cols, row)) for row in cur.fetchall()]


# ---- 反爬 / 防刷 ----

def _client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for") or ""
    if xff:
        return xff.split(",")[0].strip()
    real = request.headers.get("x-real-ip")
    if real:
        return real.strip()
    return request.client.host if request.client else "unknown"


def _rate_hit(table: dict[str, deque], key: str, now: float, limit: int) -> int:
    """记一次请求，返回窗口内的次数（调用方需已持锁）。"""
    dq = table.get(key)
    if dq is None:
        dq = deque()
        table[key] = dq
    while dq and now - dq[0] > RATE_WINDOW:
        dq.popleft()
    dq.append(now)
    return len(dq)


def _too_many(detail: str, retry: int) -> JSONResponse:
    return JSONResponse(
        {"detail": detail},
        status_code=429,
        headers={"Retry-After": str(max(1, retry))},
    )


@app.middleware("http")
async def anti_scrape(request: Request, call_next):
    """反爬中间件：IP 限速 + 封禁 + UA 粗筛 + 蜜罐。"""
    path = request.url.path
    if not path.startswith("/api/") or path in ("/api/health", "/api/auth/refresh"):
        return await call_next(request)

    ip = _client_ip(request)
    now = time.time()
    ua = (request.headers.get("user-agent") or "").lower()
    authorized = bool(request.headers.get("authorization"))

    with _rate_lock:
        until = _banned_until.get(ip, 0.0)
        if until > now:
            return _too_many("请求过于频繁，IP 已被临时封禁", int(until - now))
        # 蜜罐：正常用户永远不会请求这些路径
        if path.startswith("/api/__trap") or path.startswith("/api/news/__trap"):
            _trap_hits[ip] = _trap_hits.get(ip, 0) + 1
            _banned_until[ip] = now + HARD_BAN_SECONDS
            return JSONResponse({"detail": "拒绝访问"}, status_code=403)
        # UA 粗筛：未带 token 且像脚本 → 直接 403
        if not authorized and any(m in ua for m in BAD_UA_MARKERS):
            _banned_until[ip] = now + 600
            return JSONResponse({"detail": "拒绝访问"}, status_code=403)
        hits = _rate_hit(_ip_hits, ip, now, RATE_PER_IP)
        if hits > RATE_PER_IP:
            _banned_until[ip] = now + HARD_BAN_SECONDS
            return _too_many(
                f"请求过于频繁（每分钟上限 {RATE_PER_IP} 次），已暂停访问 {HARD_BAN_SECONDS // 60} 分钟",
                HARD_BAN_SECONDS,
            )
        # 简单清理，避免字典无限增长
        if len(_ip_hits) > 5000:
            stale = [k for k, v in _ip_hits.items() if not v or now - v[-1] > 300]
            for k in stale[:2000]:
                _ip_hits.pop(k, None)
            for k in list(_banned_until)[:500]:
                if _banned_until[k] <= now:
                    _banned_until.pop(k, None)

    response = await call_next(request)
    response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    return response


def _check_user_rate(user_id: str) -> None:
    """账号级限速：每个用户每分钟 RATE_PER_USER 次。"""
    now = time.time()
    with _rate_lock:
        hits = _rate_hit(_user_hits, user_id, now, RATE_PER_USER)
        if hits > RATE_PER_USER:
            raise HTTPException(
                status_code=429,
                detail=f"请求过于频繁（每分钟上限 {RATE_PER_USER} 次），请稍后再试",
            )


# ---- 白名单（访问控制）----
# 规则：任何登录用户第一次调接口时自动登记为 pending；已登记且 approved 才能读数据。
# 管理员（ADMIN_USERNAMES）自动 admin + approved，可在 /admin 里审批新用户。

def _claims_username(claims: dict[str, Any]) -> str:
    return str(claims.get("username") or claims.get("name") or "").strip()


def ensure_member(conn, claims: dict[str, Any]) -> dict[str, Any]:
    """取（或登记）当前用户的成员记录，返回该行。"""
    user_id = str(claims.get("sub") or "")
    username = _claims_username(claims)
    name = str(claims.get("name") or "")
    if not user_id:
        raise HTTPException(status_code=401, detail="token 缺少 sub")

    is_admin_name = username in ADMIN_USERNAMES
    with conn.cursor() as cur:
        cur.execute("select * from members where user_id = %s", (user_id,))
        found = rows(cur)
        if not found:
            cur.execute(
                """
                insert into members (user_id, username, name, role, status)
                values (%s, %s, %s, %s, %s)
                on conflict (user_id) do nothing
                returning *
                """,
                (
                    user_id,
                    username,
                    name,
                    "admin" if is_admin_name else "user",
                    "approved" if is_admin_name else "pending",
                ),
            )
            inserted = rows(cur)
        else:
            inserted = []
            # 用户名/昵称可能变化；管理员名单随时生效
            cur.execute(
                """
                update members set
                    username = coalesce(nullif(%s, ''), username),
                    name = coalesce(nullif(%s, ''), name),
                    role = case when %s then 'admin' else role end,
                    status = case when %s then 'approved' else status end,
                    updated_at = now()
                where user_id = %s and (
                    username is distinct from coalesce(nullif(%s, ''), username)
                    or name is distinct from coalesce(nullif(%s, ''), name)
                    or (%s and (role <> 'admin' or status <> 'approved'))
                )
                returning *
                """,
                (username, name, is_admin_name, is_admin_name, user_id, username, name, is_admin_name),
            )
            updated = rows(cur)
    conn.commit()

    if inserted:
        return inserted[0]
    if updated:
        return updated[0]
    with conn.cursor() as cur:
        cur.execute("select * from members where user_id = %s", (user_id,))
        return rows(cur)[0]


def require_member(request: Request, conn=Depends(db)) -> dict[str, Any]:
    """已登录 + 在白名单里（approved）。pending 用户拿到 403。"""
    claims = verify_token(request)
    member = ensure_member(conn, claims)
    _check_user_rate(member["user_id"])
    if member.get("role") == "admin":
        return member
    if member.get("status") != "approved":
        raise HTTPException(status_code=403, detail="账号待管理员审批")
    if not _access_valid(member):
        raise HTTPException(status_code=403, detail="访问有效期已结束，请联系管理员续期")
    apps = member.get("apps") or {}
    if not apps.get("caixin", False):
        raise HTTPException(status_code=403, detail="没有看财新的访问权限")
    # 设备并发限制：同一账号最多 device_limit 台设备同时在线
    _check_device(request, conn, member)
    return member


def _access_valid(member: dict[str, Any]) -> bool:
    """访问是否有效：vip_until 为空 = 长期；否则必须晚于当前时间。"""
    until = member.get("vip_until")
    if until is None:
        return True
    try:
        return until > datetime.now(until.tzinfo)
    except Exception:  # noqa: BLE001
        return False


def _device_id(request: Request) -> str:
    return (request.headers.get("x-device-id") or "").strip()[:64]


def _device_label(request: Request) -> str:
    raw = (request.headers.get("x-device-name") or request.headers.get("user-agent") or "").strip()
    return raw[:80]


def _check_device(request: Request, conn, member: dict[str, Any]) -> None:
    """校验/刷新设备占用。超过上限的**新设备**直接 403（已有设备照常放行）。

    规则：同一账号在 DEVICE_TTL_DAYS 天内活跃的设备数不得超过 device_limit。
    客户端要在请求头带 X-Device-Id（落地为 uuid）；没带的老客户端不限制，升级后自动生效。
    """
    device_id = _device_id(request)
    if not device_id:
        return  # 老客户端没带设备标识：不作限制（升级后自动生效）
    user_id = member["user_id"]
    limit = int(member.get("device_limit") or 1)
    if member.get("role") == "admin":
        limit = max(limit, 10)  # 管理员放宽，避免把自己锁在外面
    with conn.cursor() as cur:
        cur.execute(
            """
            select device_id from member_devices
            where user_id = %s and last_seen > now() - (%s || ' days')::interval
            order by last_seen desc
            """,
            (user_id, DEVICE_TTL_DAYS),
        )
        active = [r["device_id"] for r in rows(cur)]
        if device_id not in active and len(active) >= limit:
            conn.rollback()
            raise HTTPException(
                status_code=403,
                detail=f"同时在线设备已达上限（{limit} 台）。请在其它设备退出，或在设置里踢掉其他设备后重试",
            )
        cur.execute(
            """
            insert into member_devices (user_id, device_id, label)
            values (%s, %s, %s)
            on conflict (user_id, device_id) do update
              set last_seen = now(), label = coalesce(nullif(excluded.label, ''), member_devices.label)
            """,
            (user_id, device_id, _device_label(request)),
        )
    conn.commit()


def require_admin(request: Request, conn=Depends(db)) -> dict[str, Any]:
    claims = verify_token(request)
    member = ensure_member(conn, claims)
    if member.get("role") != "admin":
        raise HTTPException(status_code=403, detail="需要管理员权限")
    return member


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"ok": "true"}


@app.get("/robots.txt")
def robots_txt():
    return Response(
        "User-agent: *\nDisallow: /\n",
        media_type="text/plain",
    )


@app.get("/api/__trap")
def trap():
    """蜜罐：正常客户端不会请求这里，命中即由中间件封禁 IP。"""
    raise HTTPException(status_code=403, detail="拒绝访问")


# ---- 当前用户 & 白名单管理 ----

def _member_public(member: dict[str, Any]) -> dict[str, Any]:
    return {
        "userId": member.get("user_id"),
        "username": member.get("username"),
        "name": member.get("name"),
        "role": member.get("role"),
        "status": member.get("status"),
        "apps": member.get("apps") or {},
        "deviceLimit": member.get("device_limit"),
        "validUntil": member.get("vip_until"),
        "permanent": member.get("vip_until") is None,
        "note": member.get("note"),
        "createdAt": member.get("created_at"),
    }


@app.get("/api/me")
def api_me(request: Request, conn=Depends(db)):
    """当前登录用户的白名单状态（前端据此决定放行 / 显示待审批 / 显示管理入口）。"""
    claims = verify_token(request)
    member = ensure_member(conn, claims)
    data = _member_public(member)
    data["canAccess"] = bool(
        member.get("role") == "admin"
        or (
            member.get("status") == "approved"
            and (member.get("apps") or {}).get("caixin", False)
            and _access_valid(member)
        )
    )
    return data


@app.get("/api/me/devices")
def api_my_devices(request: Request, conn=Depends(db)):
    """当前账号的在线设备（含本机标记）与上限。"""
    claims = verify_token(request)
    member = ensure_member(conn, claims)
    current = _device_id(request)
    with conn.cursor() as cur:
        cur.execute(
            """
            select device_id, label, first_seen, last_seen
            from member_devices
            where user_id = %s and last_seen > now() - (%s || ' days')::interval
            order by last_seen desc
            """,
            (member["user_id"], DEVICE_TTL_DAYS),
        )
        devices = [
            {
                "deviceId": r["device_id"],
                "label": r["label"],
                "firstSeen": r["first_seen"],
                "lastSeen": r["last_seen"],
                "current": r["device_id"] == current,
            }
            for r in rows(cur)
        ]
    return {"items": devices, "deviceLimit": member.get("device_limit") or 1}


@app.delete("/api/me/devices")
def api_clear_my_devices(request: Request, conn=Depends(db)):
    """踢掉其它设备（保留当前这台），用于设备数超限时自救。"""
    claims = verify_token(request)
    member = ensure_member(conn, claims)
    current = _device_id(request)
    with conn.cursor() as cur:
        if current:
            cur.execute(
                "delete from member_devices where user_id = %s and device_id <> %s",
                (member["user_id"], current),
            )
        else:
            cur.execute("delete from member_devices where user_id = %s", (member["user_id"],))
        removed = cur.rowcount
    conn.commit()
    return {"removed": removed}


# ---- 激活码：用户自助兑换，兑换后自动开通/续期 ----

def _normalize_code(raw: str) -> str:
    return "".join(ch for ch in (raw or "").upper() if ch.isalnum())


def _format_code(raw: str) -> str:
    """ABCDEFGHJK → ABCD-EFGH-JK（方便抄写）"""
    raw = _normalize_code(raw)
    return "-".join(raw[i : i + 4] for i in range(0, len(raw), 4))


@app.post("/api/me/redeem")
def api_redeem_code(
    payload: dict,
    request: Request,
    conn=Depends(db),
):
    """兑换激活码：待审批/已到期/普通用户都能用；兑换后自动开通并顺延有效期。"""
    claims = verify_token(request)
    member = ensure_member(conn, claims)
    code = _normalize_code(str(payload.get("code") or ""))
    if not code:
        raise HTTPException(status_code=400, detail="请输入激活码")

    with conn.cursor() as cur:
        cur.execute("select * from activation_codes where code = %s", (code,))
        found = rows(cur)
    if not found:
        raise HTTPException(status_code=404, detail="激活码无效")
    row = found[0]
    if row["disabled"]:
        raise HTTPException(status_code=400, detail="激活码已被停用")
    if row["code_expires_at"] is not None and row["code_expires_at"] < datetime.now(row["code_expires_at"].tzinfo):
        raise HTTPException(status_code=400, detail="激活码已过期")
    if int(row["used_count"]) >= int(row["max_uses"]):
        raise HTTPException(status_code=400, detail="激活码已被用完")

    user_id = member["user_id"]
    with conn.cursor() as cur:
        cur.execute("select 1 from code_redemptions where code = %s and user_id = %s", (code, user_id))
        if rows(cur):
            raise HTTPException(status_code=400, detail="你已经兑换过这个激活码了")
        interval = DURATION_INTERVALS.get(row["duration"])
        if not interval:
            raise HTTPException(status_code=400, detail="激活码配置有误，请联系管理员")
        cur.execute(
            """
            update members set
                status = 'approved',
                apps = coalesce(apps, '{}'::jsonb) || '{"caixin": true}'::jsonb,
                vip_until = greatest(coalesce(vip_until, now()), now()) + %s::interval,
                updated_at = now()
            where user_id = %s
            returning vip_until
            """,
            (interval, user_id),
        )
        granted = rows(cur)[0]["vip_until"]
        cur.execute(
            "insert into code_redemptions (code, user_id, granted_until) values (%s, %s, %s)",
            (code, user_id, granted),
        )
        cur.execute(
            "update activation_codes set used_count = used_count + 1 where code = %s",
            (code,),
        )
    conn.commit()
    return {"ok": True, "validUntil": granted, "duration": row["duration"], "code": _format_code(code)}


class MemberPatch(BaseModel):
    status: str | None = None  # approved | pending | blocked
    role: str | None = None  # admin | user
    apps: dict[str, bool] | None = None
    deviceLimit: int | None = None
    # 有效期：1m / 3m / 6m / 1y（从现在起算）/ permanent（置空）/ cancel（立即失效）
    validity: str | None = None
    note: str | None = None


@app.get("/api/admin/members")
def admin_list_members(
    status: str | None = Query(None),
    q: str | None = Query(None, max_length=50),
    conn=Depends(db),
    _admin: dict = Depends(require_admin),
):
    """白名单列表（管理员）。待审批的排在最前。"""
    clauses: list[str] = []
    params: list[Any] = []
    if status:
        clauses.append("status = %s")
        params.append(status)
    if q:
        clauses.append("(coalesce(username,'') ilike %s or coalesce(name,'') ilike %s)")
        params += [f"%{q}%", f"%{q}%"]
    where = ("where " + " and ".join(clauses)) if clauses else ""
    with conn.cursor() as cur:
        cur.execute(
            f"""
            select * from members
            {where}
            order by case status when 'pending' then 0 when 'approved' then 1 else 2 end,
                     created_at desc
            """,
            params,
        )
        items = [_member_public(m) for m in rows(cur)]
        cur.execute(
            """
            select status, count(*)::int as n from members group by status
            """
        )
        counts = {r["status"]: r["n"] for r in rows(cur)}
    return {"items": items, "counts": counts}


@app.patch("/api/admin/members/{user_id}")
def admin_update_member(
    user_id: str,
    payload: MemberPatch,
    conn=Depends(db),
    _admin: dict = Depends(require_admin),
):
    sets: list[str] = []
    params: list[Any] = []
    if payload.status is not None:
        if payload.status not in ("approved", "pending", "blocked"):
            raise HTTPException(status_code=400, detail="status 只能是 approved/pending/blocked")
        sets.append("status = %s")
        params.append(payload.status)
    if payload.role is not None:
        if payload.role not in ("admin", "user"):
            raise HTTPException(status_code=400, detail="role 只能是 admin/user")
        sets.append("role = %s")
        params.append(payload.role)
    if payload.apps is not None:
        sets.append("apps = %s")
        params.append(psycopg2.extras.Json({k: bool(v) for k, v in payload.apps.items()}))
    if payload.deviceLimit is not None:
        if payload.deviceLimit < 1 or payload.deviceLimit > 20:
            raise HTTPException(status_code=400, detail="deviceLimit 取值 1~20")
        sets.append("device_limit = %s")
        params.append(payload.deviceLimit)
    if payload.validity is not None:
        mapping = {
            "1m": "1 month",
            "3m": "3 months",
            "6m": "6 months",
            "1y": "1 year",
        }
        if payload.validity == "permanent":
            sets.append("vip_until = NULL")
        elif payload.validity == "cancel":
            sets.append("vip_until = now() - interval '1 second'")
        elif payload.validity in mapping:
            sets.append("vip_until = now() + %s::interval")
            params.append(mapping[payload.validity])
        else:
            raise HTTPException(status_code=400, detail="validity 取值 1m/3m/6m/1y/permanent/cancel")
    if payload.note is not None:
        sets.append("note = %s")
        params.append(payload.note)
    if not sets:
        raise HTTPException(status_code=400, detail="没有要修改的字段")
    sets.append("updated_at = now()")
    params.append(user_id)
    with conn.cursor() as cur:
        cur.execute(f"update members set {', '.join(sets)} where user_id = %s returning *", params)
        data = rows(cur)
    conn.commit()
    if not data:
        raise HTTPException(status_code=404, detail="用户不存在")
    return _member_public(data[0])


@app.post("/api/admin/members/{user_id}/devices/reset")
def admin_reset_devices(
    user_id: str,
    conn=Depends(db),
    _admin: dict = Depends(require_admin),
):
    """管理员清空某用户的全部在线设备（用户下次打开需重新占用名额）。"""
    with conn.cursor() as cur:
        cur.execute("delete from member_devices where user_id = %s", (user_id,))
        removed = cur.rowcount
    conn.commit()
    return {"removed": removed}


# ---- 激活码管理（管理员）----

class CodeCreateIn(BaseModel):
    count: int = 1
    duration: str = "1m"  # 1m / 3m / 6m / 1y
    maxUses: int = 1
    expiresInDays: int | None = 365  # 激活码本身的有效期（None = 不过期）
    note: str | None = None


def _code_status(row: dict[str, Any]) -> str:
    if row["disabled"]:
        return "disabled"
    exp = row.get("code_expires_at")
    if exp is not None and exp < datetime.now(exp.tzinfo):
        return "expired"
    if int(row["used_count"]) >= int(row["max_uses"]):
        return "used"
    return "active"


@app.post("/api/admin/codes")
def admin_create_codes(
    payload: CodeCreateIn,
    conn=Depends(db),
    admin: dict = Depends(require_admin),
):
    """批量生成激活码（默认 1 个码 1 次、1 个月内可用）。"""
    import secrets

    if payload.duration not in DURATION_INTERVALS:
        raise HTTPException(status_code=400, detail="duration 取值 1m/3m/6m/1y")
    if not 1 <= payload.count <= 200:
        raise HTTPException(status_code=400, detail="一次最多生成 200 个")
    if not 1 <= payload.maxUses <= 1000:
        raise HTTPException(status_code=400, detail="maxUses 取值 1~1000")
    codes: list[str] = []
    with conn.cursor() as cur:
        for _ in range(payload.count):
            for _try in range(20):
                raw = "".join(secrets.choice(CODE_ALPHABET) for _ in range(12))
                try:
                    cur.execute(
                        """
                        insert into activation_codes
                          (code, duration, max_uses, code_expires_at, note, created_by)
                        values (%s, %s, %s,
                                case when %s is null then null else now() + (%s || ' days')::interval end,
                                %s, %s)
                        """,
                        (raw, payload.duration, payload.maxUses, payload.expiresInDays, payload.expiresInDays,
                         payload.note, admin.get("username") or admin.get("user_id")),
                    )
                    codes.append(_format_code(raw))
                    break
                except psycopg2.errors.UniqueViolation:  # noqa: PERF203
                    conn.rollback()
                    continue
    conn.commit()
    return {"codes": codes, "duration": payload.duration, "maxUses": payload.maxUses}


@app.get("/api/admin/codes")
def admin_list_codes(
    status: str | None = Query(None),
    limit: int = Query(200, ge=1, le=1000),
    conn=Depends(db),
    _admin: dict = Depends(require_admin),
):
    with conn.cursor() as cur:
        cur.execute(
            """
            select c.*, (
                select string_agg(coalesce(m.username, r.user_id), ', ' order by r.redeemed_at desc)
                from code_redemptions r left join members m on m.user_id = r.user_id
                where r.code = c.code
            ) as redeemed_by
            from activation_codes c
            order by c.created_at desc
            limit %s
            """,
            (limit,),
        )
        items = []
        for r in rows(cur):
            items.append(
                {
                    "code": _format_code(r["code"]),
                    "raw": r["code"],
                    "duration": r["duration"],
                    "maxUses": r["max_uses"],
                    "usedCount": r["used_count"],
                    "codeExpiresAt": r["code_expires_at"],
                    "note": r["note"],
                    "createdBy": r["created_by"],
                    "createdAt": r["created_at"],
                    "status": _code_status(r),
                    "redeemedBy": r["redeemed_by"],
                }
            )
        if status:
            items = [i for i in items if i["status"] == status]
        counts: dict[str, int] = {}
        for i in items:
            counts[i["status"]] = counts.get(i["status"], 0) + 1
    return {"items": items, "counts": counts}


@app.post("/api/admin/codes/{code}/disable")
def admin_disable_code(
    code: str,
    conn=Depends(db),
    _admin: dict = Depends(require_admin),
):
    raw = _normalize_code(code)
    with conn.cursor() as cur:
        cur.execute("update activation_codes set disabled = true where code = %s returning code", (raw,))
        done = rows(cur)
    conn.commit()
    if not done:
        raise HTTPException(status_code=404, detail="激活码不存在")
    return {"disabled": _format_code(raw)}


@app.delete("/api/admin/members/{user_id}")
def admin_delete_member(
    user_id: str,
    conn=Depends(db),
    _admin: dict = Depends(require_admin),
):
    with conn.cursor() as cur:
        cur.execute("delete from members where user_id = %s returning user_id", (user_id,))
        gone = rows(cur)
    conn.commit()
    if not gone:
        raise HTTPException(status_code=404, detail="用户不存在")
    return {"deleted": user_id}




# ---- App 登录（Logto Experience API，自带 UI）----
class SmsSendIn(BaseModel):
    phone: str


class SmsVerifyIn(BaseModel):
    flowId: str
    code: str


class PasswordIn(BaseModel):
    identifier: str
    password: str
    identifierType: str = "username"


class RefreshIn(BaseModel):
    refreshToken: str


@app.post("/api/auth/sms/send")
def api_sms_send(payload: SmsSendIn):
    try:
        return send_sms_code(payload.phone)
    except LogtoError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.post("/api/auth/sms/verify")
def api_sms_verify(payload: SmsVerifyIn):
    try:
        return verify_sms_code(payload.flowId, payload.code)
    except LogtoError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.post("/api/auth/password/login")
def api_password_login(payload: PasswordIn):
    try:
        return login_with_password(payload.identifier, payload.password, payload.identifierType)
    except LogtoError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.post("/api/auth/refresh")
def api_refresh(payload: RefreshIn):
    try:
        return refresh_tokens(payload.refreshToken)
    except LogtoError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.get("/api/issues")
def list_issues(
    year: int | None = None,
    page: int = Query(0, ge=0),
    page_size: int = Query(18, ge=1, le=100),
    conn=Depends(db),
    _member: dict = Depends(require_member),
):
    where = ["issue_num is not null", "cover_image is not null", "issue_num > 0"]
    params: list[Any] = []
    if year is not None:
        where.append("year = %s")
        params.append(year)
    sql = f"""
        select cw_num, title, publish_date, cover_image, issue_num
        from issues where {' and '.join(where)}
        order by issue_num desc
        limit %s offset %s
    """
    params += [page_size, page * page_size]
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return {"items": rows(cur)}


@app.get("/api/issues/{cw_num}")
def get_issue(cw_num: str, conn=Depends(db), _member: dict = Depends(require_member)):
    with conn.cursor() as cur:
        cur.execute(
            "select cw_num, title, publish_date, cover_image, issue_num from issues where cw_num = %s",
            (cw_num,),
        )
        data = rows(cur)
    if not data:
        raise HTTPException(status_code=404, detail="期号不存在")
    return data[0]


@app.get("/api/issues/{cw_num}/articles")
def get_issue_articles(cw_num: str, conn=Depends(db), _member: dict = Depends(require_member)):
    with conn.cursor() as cur:
        cur.execute(
            """
            select article_id, title, summary, section_name, section_order, article_order
            from articles
            where cw_num = %s and status <> 'no_link'
            order by section_order asc nulls last, article_order asc nulls last
            """,
            (cw_num,),
        )
        return {"items": rows(cur)}


@app.get("/api/articles/{article_id}")
def get_article(article_id: str, conn=Depends(db), _member: dict = Depends(require_member)):
    with conn.cursor() as cur:
        cur.execute(
            """
            select article_id, cw_num, title, subtitle, author, summary,
                   lead_image_html, content_html
            from articles where article_id = %s
            """,
            (article_id,),
        )
        data = rows(cur)
    if not data:
        raise HTTPException(status_code=404, detail="文章不存在")
    return data[0]


@app.get("/api/news")
def list_news(
    page: int = Query(0, ge=0),
    page_size: int = Query(20, ge=1, le=100),
    channel: str | None = Query(None, max_length=20),
    q: str | None = Query(None, max_length=50),
    conn=Depends(db),
    _member: dict = Depends(require_member),
):
    """财新新闻列表。channel 为空表示全部频道；q 按标题/摘要模糊搜索。"""
    clauses: list[str] = []
    params: list[Any] = []
    if channel:
        clauses.append("source = %s")
        params.append(channel)
    if q:
        clauses.append("(title ilike %s or summary ilike %s)")
        params += [f"%{q}%", f"%{q}%"]
    where = ("where " + " and ".join(clauses)) if clauses else ""
    with conn.cursor() as cur:
        cur.execute(
            f"""
            select id, title, summary, author, source, publish_date, url, cover_image,
                   (coalesce(content_html, '') <> '') as has_body
            from news
            {where}
            order by publish_date desc nulls last, created_at desc
            limit %s offset %s
            """,
            params + [page_size, page * page_size],
        )
        return {"items": rows(cur)}


@app.get("/api/news/channels")
def list_news_channels(conn=Depends(db), _member: dict = Depends(require_member)):
    """新闻频道列表（App 顶部分类 tab 用）。按条数倒序，保证常用频道在前。"""
    with conn.cursor() as cur:
        cur.execute(
            """
            select source, count(*)::int as total, max(publish_date) as latest
            from news
            where source is not null and source <> ''
            group by source
            order by total desc, source
            """
        )
        return {"items": rows(cur)}


@app.get("/api/news/{news_id}")
def get_news(news_id: str, conn=Depends(db), _member: dict = Depends(require_member)):
    with conn.cursor() as cur:
        cur.execute(
            """
            select id, title, summary, author, source, publish_date, url, cover_image, content_html,
                   (coalesce(content_html, '') <> '') as has_body
            from news where id = %s
            """,
            (news_id,),
        )
        data = rows(cur)
    if not data:
        raise HTTPException(status_code=404, detail="新闻不存在")
    return data[0]


@app.get("/api/search")
def search(
    q: str = Query(..., min_length=1, max_length=100),
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    conn=Depends(db),
    _member: dict = Depends(require_member),
):
    pattern = f"%{q}%"
    sql = """
        select article_id, cw_num, title, subtitle, summary, author
        from articles
        where status in ('ok', 'pending')
          and (title ilike %s or subtitle ilike %s or summary ilike %s or author ilike %s)
        order by cw_num desc
        limit %s offset %s
    """
    with conn.cursor() as cur:
        cur.execute(sql, (pattern, pattern, pattern, pattern, limit, offset))
        return {"items": rows(cur)}


# ---- 静态站点（SPA）----
if os.path.isdir(STATIC_DIR):
    app.mount("/assets", StaticFiles(directory=os.path.join(STATIC_DIR, "assets")), name="assets")

    @app.get("/{full_path:path}")
    def spa(full_path: str):
        candidate = os.path.join(STATIC_DIR, full_path)
        if full_path and os.path.isfile(candidate):
            return FileResponse(candidate)
        return FileResponse(os.path.join(STATIC_DIR, "index.html"))
else:
    @app.get("/")
    def no_static():
        return JSONResponse({"error": f"静态目录不存在: {STATIC_DIR}"}, status_code=500)
