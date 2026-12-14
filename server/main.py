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
from typing import Any

import psycopg2
import psycopg2.extras
import psycopg2.pool
import requests
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse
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

app = FastAPI(title="caixin-web", docs_url=None, redoc_url=None, openapi_url=None)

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


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"ok": "true"}




# ---- App 登录（Logto Experience API，自带 UI）----
from pydantic import BaseModel  # noqa: E402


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
    _claims: dict = Depends(verify_token),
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
def get_issue(cw_num: str, conn=Depends(db), _claims: dict = Depends(verify_token)):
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
def get_issue_articles(cw_num: str, conn=Depends(db), _claims: dict = Depends(verify_token)):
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
def get_article(article_id: str, conn=Depends(db), _claims: dict = Depends(verify_token)):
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
    _claims: dict = Depends(verify_token),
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
            select id, title, summary, author, source, publish_date, url, cover_image
            from news
            {where}
            order by publish_date desc nulls last, created_at desc
            limit %s offset %s
            """,
            params + [page_size, page * page_size],
        )
        return {"items": rows(cur)}


@app.get("/api/news/channels")
def list_news_channels(conn=Depends(db), _claims: dict = Depends(verify_token)):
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
def get_news(news_id: str, conn=Depends(db), _claims: dict = Depends(verify_token)):
    with conn.cursor() as cur:
        cur.execute(
            """
            select id, title, summary, author, source, publish_date, url, cover_image, content_html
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
    _claims: dict = Depends(verify_token),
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
