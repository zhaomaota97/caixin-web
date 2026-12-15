<p align="center">
  <img src="https://raw.githubusercontent.com/zhaomaota97/focus-infra/main/docs/assets/banner-caixin-web.png" alt="看财新 Web" width="100%" />
</p>

# 看财新 · Web 阅读器 + API（caixin-web）

<p align="center"><img src="https://raw.githubusercontent.com/zhaomaota97/caixin-web/main/public/favicon.svg" width="88" alt="看财新" /></p>

<p align="center">
  <b>Vite + React 单页阅读器，配套 FastAPI 只读 API 与访问控制</b><br/>
  <sub>React 18 · Vite 5 · FastAPI · PostgreSQL · Logto OIDC · Docker + Traefik</sub>
</p>

<p align="center">
  <a href="https://github.com/zhaomaota97/caixin-web/actions/workflows/deploy.yml"><img alt="ci" src="https://github.com/zhaomaota97/caixin-web/actions/workflows/deploy.yml/badge.svg?branch=main" /></a>
  <a href="https://github.com/zhaomaota97/caixin-web/commits/main"><img alt="last commit" src="https://img.shields.io/github/last-commit/zhaomaota97/caixin-web?color=3da639" /></a>
  <img alt="stack" src="https://img.shields.io/badge/stack-React%20%2B%20FastAPI-1f3a5f" />
  <img alt="license" src="https://img.shields.io/badge/license-MIT-3da639" />
  <img alt="deploy" src="https://img.shields.io/badge/deploy-ACR%20%2B%20Traefik-2496ed" />
  <a href="https://github.com/zhaomaota97/focus-infra/blob/main/docs/ECOSYSTEM.md"><img alt="ecosystem" src="https://img.shields.io/badge/eco-Focus%20Suite-6f42c1" /></a>
  <a href="https://github.com/zhaomaota97/caixin-web/stargazers"><img alt="stars" src="https://img.shields.io/github/stars/zhaomaota97/caixin-web?style=social" /></a>
</p>

> **本仓库是 [Focus 生态](https://github.com/zhaomaota97/focus-infra/blob/main/docs/ECOSYSTEM.md) 的一部分**：
> 统一账号（focus-auth）· 统一部署（focus-infra）· 统一分发（OSS + CDN）· 统一 AI 能力（focus-llm）。
>
> 📚 生态总览 → [ECOSYSTEM.md](https://github.com/zhaomaota97/focus-infra/blob/main/docs/ECOSYSTEM.md)

---

## ✨ 特性

**阅读器**：单页应用 + History 路由（`/` 专题网格、`/news` 资讯流、`/search` 全文检索、
`/issue/:cwNum` 期目录、`/article/:articleId` 正文、`/news/:newsId` 资讯正文、`/admin` 管理、
`/callback` OIDC 回调）；`auto-fill minmax(180px, 1fr)` 响应式网格、封面 `1 / 1.38` 比例 +
骨架屏 shimmer + 0.4s 渐显、hover 抬升、「最新」角标；年份 tab `2014…2026`。

**内容浏览**：`useAutoLoad` 用 `IntersectionObserver` + `rootMargin: 1200px` 提前预取，
没有「加载更多」按钮、不监听 scroll 回调，首屏未填满自动续拉；期目录按栏目分组并显示篇数；
正文 HTML 注入后做 DOM 后处理 —— 首图插入首段之后、`data-src` 懒加载替换、`//` 协议补全为
`https:`、图片骨架屏与加载失败隐藏、空图注清理；「查找」栏高亮全部命中并显示 `当前 / 总数`，
支持上一处 / 下一处；`localStorage` 缓存列表 / 目录 / 正文 / 搜索历史 / 主题，切页先出缓存再校正。

**检索**：`/api/search` 命中标题 / 副题 / 摘要 / 作者，`<mark>` 高亮，逐页拼接并去重；
顶部搜索框 350ms 防抖直接改 URL（可分享、可后退）；查询结果内存缓存 30 条、搜索历史 20 条可清空；
资讯流频道 tab 由接口下发并按内置优先级排序，列表按「今天 / 昨天 / 12月14日」分组，缩略图带骨架屏。

**主题与响应式**：四套主题（标准 / 深色 / 护眼 / 深蓝）映射为 `:root` 上的 CSS 变量，全站（含正文）
即时响应，并同步 `color-scheme` 让滚动条与表单控件跟随明暗；主题写 `localStorage` 持久化；
`860px` 折叠顶部导航、`640px` 切移动端布局，tab 栏固定高度避免切换抖动。

**账号与访问控制（后端）**：前端 `@logto/react` 走 PKCE 授权码流程，未登录自动跳登录；
后端用 `PyJWKClient` 拉 JWKS 验签并校验 `iss` / `aud` / `exp`；App 端的不透明 token 走
`/me`（userinfo）校验并缓存 5 分钟；任何登录用户首次调接口自动登记为 `pending`，管理员审批
`approved` 且 `apps.caixin = true` 才可读；`vip_until` 为空表示长期有效；`X-Device-Id` 支撑
同时在线设备限制（默认 30 天活跃窗口），超限 403 并可在页面自助「踢掉其它设备」；
激活码批量生成、自助兑换（一码一人一次，可设次数 / 过期 / 停用）；中间件按 IP / 账号双维度限流、
蜜罐路径与可疑 UA 直接 403，响应统一加 `X-Robots-Tag: noindex`，`/robots.txt` 全站 Disallow。

**管理后台**：`/admin` 仅 `role = admin` 可用 —— 成员列表（待审批优先、按状态 / 关键词过滤、状态计数）、
审批 / 停用 / 删除、角色切换、应用权限、设备上限 1~20、有效期（1 / 3 / 6 / 12 个月 / 永久 / 立即失效）、
备注、重置全部在线设备；激活码批量生成、按状态过滤、查看兑换人、停用。

**部署形态**：多阶段 Dockerfile，前端 `npm run build` 后由 FastAPI 同时托管 `dist` 与 `/api`，
不需要独立 nginx；`/assets` 走 `StaticFiles`，其余路径回落 `index.html`（SPA history 回退）；
推 `main` 自动走 `focus-infra` 可复用流水线（构建 → ACR → 内网拉取 → Traefik 路由 → 健康检查回滚）；
生产构建 `base` 指向 `CDN_BASE`，带 hash 的 JS/CSS 走 CDN 长缓存，`index.html` 仍由源站提供。

---

## 🖼 界面预览

> 真实截图（从线上环境抓取，非示意稿）。

<p align="center">
  <img src="https://raw.githubusercontent.com/zhaomaota97/focus-infra/main/docs/assets/shots/shot-caixin-login.png" alt="登录入口（统一账号）" width="100%" />
</p>
<p align="center"><sub>登录入口（统一账号）</sub></p>

---

## 🧭 生态位

整套系统长这样（本仓库用 **粗体** 标出）：

```mermaid
flowchart LR
    C["客户端<br/>App / Web"] --> T["Traefik<br/>focus-infra"]
    T --> S["<b>caixin-web<br/>本仓库（阅读器 Web + API）</b>"]
    T --> A["focus-auth<br/>统一账号"]
    T --> U["focus-updates<br/>OTA"]
    T --> L["focus-llm<br/>AI 网关"]
    S --> D["focus-db<br/>PostgreSQL"]
    S --> O["OSS + CDN"]
    S -. JWKS 验签 / 登录 .-> A
    P["caixin-app<br/>Android 阅读器"] -. Bearer Token 取数 .-> S
```

| 仓库 | 职责 | 与本仓库的关系 |
|---|---|---|
| [focus-auth](https://github.com/zhaomaota97/focus-auth) | 统一账号（Logto + 短信桥） | **强依赖**：Web 端 PKCE 登录、后端 JWKS 验签、App 登录经 Experience API 代理 |
| [focus-db](https://github.com/zhaomaota97/focus-db) | 共享 PostgreSQL | **强依赖**：读写 `caixin` 库（内容表 + 访问名单 / 设备 / 激活码） |
| [focus-infra](https://github.com/zhaomaota97/focus-infra) | Traefik 边缘 + 可复用部署流水线 | **强依赖**：镜像构建发布、Traefik 路由与证书、健康检查回滚 |
| [focus-updates](https://github.com/zhaomaota97/focus-updates) | 自建 OTA 更新服务 | 无直接依赖（同生态 App 的 OTA 由它提供） |
| [focus-llm](https://github.com/zhaomaota97/focus-llm) | 统一 LLM 网关 + 积分计费 | 无直接依赖（当前版本未接入 AI 能力） |
| [caixin-app](https://github.com/zhaomaota97/caixin-app) | 看财新 App 阅读器 | **被依赖**：App 的全部业务接口由本仓库提供，两端共用主题与访问规则 |
| [caixin-web](https://github.com/zhaomaota97/caixin-web) | 看财新 Web 阅读器 + API | **本仓库** |
| [recall-api](https://github.com/zhaomaota97/recall-api) | Recall 后端 | 无直接依赖（同一套账号 / 部署约定的平行项目） |
| [recall-web](https://github.com/zhaomaota97/recall-web) | Recall 网页端 | 无直接依赖 |
| [recall-app](https://github.com/zhaomaota97/recall-app) | Recall App | 无直接依赖 |
| [voucherledger](https://github.com/zhaomaota97/voucherledger) | 账账包（代账工作台） | 无直接依赖 |
| [focus-website](https://github.com/zhaomaota97/focus-website) | 官网 / 导航 / 下载页 | 分发入口：官网与 App 下载页挂在同一套 CDN 分发链路 |

> 完整架构图与四条主线（账号 / 部署 / 分发 / AI）见 [ECOSYSTEM.md](https://github.com/zhaomaota97/focus-infra/blob/main/docs/ECOSYSTEM.md)。

---

## 🏗 架构与数据流

```mermaid
flowchart TB
    subgraph Browser["浏览器"]
        SPA["React SPA<br/>Vite 构建 dist"]
        CDN["CDN<br/>带 hash 的静态资源"]
    end
    subgraph Edge["边缘"]
        TR["Traefik<br/>TLS · 路由 · 压缩"]
    end
    subgraph App["caixin-web 容器（FastAPI）"]
        ST["StaticFiles /assets<br/>+ SPA 回退 index.html"]
        MW["限流中间件<br/>IP / 账号 / 蜜罐 / UA"]
        AU["verify_token<br/>JWKS + userinfo"]
        AC["require_member<br/>名单 + 有效期 + 设备数"]
        RT["业务路由<br/>issues / articles / news / search"]
        AD["管理员路由<br/>members / codes"]
        LG["/api/auth/*<br/>Logto Experience 代理"]
    end
    DB[("PostgreSQL<br/>caixin 库")]
    AUTH["focus-auth<br/>Logto"]
    SPA --> CDN
    SPA --> TR
    TR --> ST
    TR --> MW
    MW --> AU
    AU --> AC
    AC --> RT
    AC --> AD
    AU --> LG
    RT --> DB
    AD --> DB
    AC --> DB
    AU --> AUTH
    LG --> AUTH
```

```mermaid
sequenceDiagram
    participant U as 浏览器
    participant T as Traefik
    participant W as FastAPI
    participant A as focus-auth
    participant D as PostgreSQL
    U->>T: GET /api/issues（Bearer token + X-Device-Id）
    T->>W: 转发（X-Forwarded-For）
    W->>W: 中间件：IP 限流 / 蜜罐 / UA 粗筛
    W->>A: 拉 JWKS（缓存）
    W->>W: 验签 iss / aud / exp
    W->>D: 查 members（首次自动登记 pending）
    W->>W: 账号级限流 + 状态 / 有效期 / 应用权限 + 设备数
    W->>D: 查询列表数据
    D-->>W: 结果
    W-->>U: JSON（X-Robots-Tag: noindex）
```

---

## 🧰 技术栈

| 层 | 选型 |
|---|---|
| 前端 | React 18.3.1 · Vite 5.4.11 · react-router-dom 6.30 · @logto/react 3.0.16 |
| 样式 | 原生 CSS（`src/index.css`，CSS 变量驱动四套主题，无 UI 框架） |
| 后端 | FastAPI 0.115.6 · uvicorn 0.34 · psycopg2-binary 2.9.10 · PyJWT[crypto] 2.10.1 · requests |
| 数据 | PostgreSQL（共享实例，独立库 + 独立账号） |
| 认证 | Logto OIDC（前端 PKCE / 后端 JWKS + userinfo） |
| 运行时 | Node 22（构建）· Python 3.12（运行）· Docker 多阶段 |
| 部署 | focus-infra 可复用 workflow → 阿里云 ACR → 服务器 · Traefik |

---

## 📁 目录结构

```text
caixin-web/
├── index.html                # 站点入口（标题 / favicon / meta）
├── vite.config.js            # 端口 5180；生产构建 base 指向 CDN_BASE
├── Dockerfile                # 多阶段：node:22-alpine 构建 → python:3.12-slim 运行
├── docker-compose.yml        # 备用容器编排（nginx 预构建镜像，8084:80）
├── src/
│   ├── main.jsx              # StrictMode + ThemeProvider + BrowserRouter + LogtoProvider
│   ├── App.jsx               # 路由、登录守卫、/api/me 校验、待审批 / 错误态
│   ├── api.js                # useApi：Bearer + X-Device-Id 的 fetch，401/403 语义
│   ├── logto.jsx             # Logto 配置、回调组件、API resource / scope
│   ├── ThemeContext.jsx      # 四套主题 + 写入 :root CSS 变量
│   ├── useAutoLoad.js        # IntersectionObserver 无限滚动 hook
│   ├── index.css             # 主题变量、响应式、骨架屏、动效
│   ├── components/           # Header / Highlight / Icons / Redeem
│   └── pages/                # Home / Issue / Article / News / NewsArticle / Search / Admin
├── public/favicon.svg
├── server/
│   ├── main.py               # FastAPI：只读 API、鉴权、名单、设备、激活码、静态托管
│   ├── logto_flow.py         # Logto Experience API 登录流程（App 原生登录用）
│   └── requirements.txt
├── scripts/
│   ├── logto-setup.py        # 一次性初始化 Logto 应用 / 资源 / 回调
│   └── import-from-supabase.py  # 早期数据迁移脚本（历史留档，可不运行）
├── deploy/                   # 历史手工部署：nginx 配置、预构建镜像、deploy.sh
└── .github/workflows/deploy.yml   # 推 main 调用 focus-infra 可复用流水线
```

---

## 🚀 快速开始

| 工具 | 版本 | 说明 |
|---|---|---|
| Node.js | 22.x（Dockerfile 用 `node:22-alpine`） | Vite 5 要求 Node ≥ 18 |
| Python | 3.12（Dockerfile 用 `python:3.12-slim`） | 后端运行环境 |
| PostgreSQL | 14+ | 需要业务表（`issues` / `articles` / `news`）可读 |
| Docker | 可选 | 本地整栈运行 |

```bash
git clone https://github.com/zhaomaota97/caixin-web.git && cd caixin-web
npm install
npm run dev        # http://localhost:5180
npm run build      # 产物在 dist/
npm run preview    # 本地预览生产构建
```

> `vite.config.js` 里**没有内置 `/api` 代理**；本地开发需要自建一层反向代理指向后端 8080，
> 或直接连已部署的后端。

```bash
cd server && python -m venv .venv && . .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
export DATABASE_URL='postgresql://<user>:<password>@127.0.0.1:5432/caixin'
export LOGTO_ISSUER='https://<your-auth-host>/oidc'
export LOGTO_AUDIENCE='https://<your-api-host>/api'
export STATIC_DIR='../dist'
uvicorn main:app --port 8080 --reload
```

启动时自动执行幂等 DDL，创建 `members` / `member_devices` / `activation_codes` / `code_redemptions` 四张表（业务表需提前准备）。

```bash
docker build -t caixin-web .
docker run -d --name caixin-web -p 8080:8080 \
  -e DATABASE_URL='postgresql://<user>:<password>@<db-host>:5432/caixin' \
  -e LOGTO_ISSUER='https://<your-auth-host>/oidc' \
  -e LOGTO_AUDIENCE='https://<your-api-host>/api' caixin-web
curl -fsS http://127.0.0.1:8080/api/health   # {"ok":"true"}
```

---

## ⚙️ 环境变量

**后端（运行期）**

| 名称 | 必填 | 默认值 | 说明 |
|---|---|---|---|
| `DATABASE_URL` | ✅ | — | PostgreSQL 连接串（缺失直接启动失败） |
| `LOGTO_ISSUER` | ⬜ | `https://<your-auth-host>/oidc` | JWT issuer / JWKS 地址 |
| `LOGTO_AUDIENCE` | ⬜ | `<api>/api` | JWT audience |
| `STATIC_DIR` | ⬜ | `/app/dist` | 前端产物目录；不存在时只提供 API |
| `ADMIN_USERNAMES` | ⬜ | 空 | 管理员用户名（逗号分隔），命中者自动 `admin + approved` |
| `DEVICE_TTL_DAYS` | ⬜ | `30` | 设备活跃判定窗口（天） |
| `RATE_PER_IP` / `RATE_PER_USER` | ⬜ | `120` / `90` | 每 IP / 每账号每分钟请求上限 |
| `HARD_BAN_SECONDS` | ⬜ | `900` | 触发限流后的封禁时长 |
| `PORT` | ⬜ | `8080` | 容器内监听端口 |

App 原生登录流程另读：`LOGTO_ENDPOINT`、`LOGTO_APP_ID`、`LOGTO_REDIRECT_URI`、
`LOGTO_API_RESOURCE`、`LOGTO_SCOPE`（均有默认值，回调必须与 App 侧一致）。

**前端（构建期 / 运行期）**

| 名称 | 必填 | 默认值 | 说明 |
|---|---|---|---|
| `CDN_BASE` | ⬜ | `https://<your-cdn-host>` | 生产构建的静态资源基址（`vite build` 时读取） |
| `VITE_LOGTO_ENDPOINT` | ⬜ | `https://<your-auth-host>/` | Logto 实例 |
| `VITE_LOGTO_APP_ID` | ⬜ | 内置默认值 | Logto SPA 应用 ID（PKCE，无 secret） |

> 仓库只允许提交 `.env.example`；真实值放服务器 `.env`（600）或 GitHub Secrets。
> 改完环境变量必须重新部署（重建容器）才生效：`os.environ` 只在进程启动时读取，热重载不会重新加载。

---

## 🔌 关键接口

除 `/api/health`、`/api/auth/*`、`/robots.txt` 外，所有接口都需要 `Authorization: Bearer <access_token>`。

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| `GET` | `/api/health` | 公开 | 健康检查，返回 `{"ok":"true"}` |
| `GET` | `/robots.txt` | 公开 | 全站 `Disallow: /` |
| `POST` | `/api/auth/sms/send` / `/api/auth/sms/verify` | 公开 | 发送验证码 / 校验换 token（App 原生登录） |
| `POST` | `/api/auth/password/login` / `/api/auth/refresh` | 公开 | 账号密码登录 / 刷新 token |
| `GET` | `/api/me` | 登录 | 白名单状态、角色、有效期、`canAccess` |
| `GET` `DELETE` | `/api/me/devices` | 登录 | 在线设备（含本机标记）/ 踢掉其它设备 |
| `POST` | `/api/me/redeem` | 登录 | 兑换激活码 `{ code }` |
| `GET` | `/api/issues?year=&page=&page_size=` | 成员 | 专题列表（按 `issue_num` 倒序，`page_size` 1~100） |
| `GET` | `/api/issues/{cw_num}` | 成员 | 单期信息 |
| `GET` | `/api/issues/{cw_num}/articles` | 成员 | 某期目录（按栏目 / 条目排序） |
| `GET` | `/api/articles/{article_id}` | 成员 | 正文（标题 / 作者 / 摘要 / 首图 / 正文 HTML） |
| `GET` | `/api/news?page=&page_size=&channel=&q=` | 成员 | 资讯列表（频道 / 关键词过滤） |
| `GET` | `/api/news/channels` | 成员 | 频道列表（条数 + 最新日期） |
| `GET` | `/api/news/{news_id}` | 成员 | 单条资讯正文 |
| `GET` | `/api/search?q=&offset=&limit=` | 成员 | 全文检索（标题 / 副题 / 摘要 / 作者） |
| `GET` | `/api/admin/members?status=&q=` | 管理员 | 成员列表 + 状态计数 |
| `PATCH` `DELETE` | `/api/admin/members/{user_id}` | 管理员 | 状态 / 角色 / 应用 / 设备上限 / 有效期 / 备注；移除 |
| `POST` | `/api/admin/members/{user_id}/devices/reset` | 管理员 | 清空某账号全部设备 |
| `POST` `GET` | `/api/admin/codes`、`/api/admin/codes?status=&limit=` | 管理员 | 批量生成（≤200 个/次）/ 列表 + 状态计数 |
| `POST` | `/api/admin/codes/{code}/disable` | 管理员 | 停用激活码 |

| 状态码 | 触发条件 | 前端表现 |
|---|---|---|
| `401` | 无 `Bearer`、JWT 验签失败、不透明 token 校验失败、token 缺 `sub` | `useApi` 抛「登录已失效，请重新登录」 |
| `403` | 待审批、已停用、有效期结束、无 `caixin` 权限、设备超限、蜜罐 / 可疑 UA、非管理员访问 `/api/admin/*` | 展示后端 `detail`，进入待审批页或提示 |
| `429` | IP 或账号触发限流（带 `Retry-After`） | 提示稍后重试 |
| `400` / `404` | 参数非法（激活码无效 / 停用 / 用完 / 已兑换、取值越界）/ 资源不存在 | 原样展示 `detail` |

---

## 🚢 部署

推 `main` 触发 `.github/workflows/deploy.yml`，调用
`zhaomaota97/focus-infra/.github/workflows/deploy-app.yml@v2`：

```yaml
with:
  app: caixin-web
  domain: <your-domain>
  type: docker
  port: 8080
  health_path: /api/health
  data_network: true        # 加入内网 data 网络，直连 PostgreSQL
  use_env_file: true        # 服务器 .env 注入环境变量
  compress: true
  memory_limit: 384m
secrets: inherit
```

流水线：构建镜像 → 推阿里云 ACR → 服务器从 ACR 内网端点拉取 → 生成 compose + Traefik 标签 →
重建容器 → 健康检查失败自动回滚。镜像走 ACR 而非 Docker Hub（大陆网络下 Docker Hub 不可靠）。

```text
/srv/stack/caixin-web/
├── docker-compose.yml      # 由 workflow 生成
└── .env                    # DATABASE_URL / LOGTO_* / ADMIN_USERNAMES（600）
```

> `deploy/` 目录是**历史手工部署**方案（nginx 托管预构建 `dist`、`deploy.sh` 起容器），仅作留档。

---

## 🩺 常见问题 / 排障

<details>
<summary><b>1. 页面能打开，但所有接口 401</b></summary>

① 未登录会自动跳 Logto；已登录仍 401 时检查 `LOGTO_AUDIENCE` 与前端请求 token 的 `resource` 是否一致（不一致会因 `aud` 校验失败直接 401）；② Logto 应用的回调地址必须包含 `<origin>/callback`，否则换不到 token；③ App 的不透明 token 走后端 `/me` 校验并缓存 5 分钟，Logto 侧撤销后最多 5 分钟内仍可能通过。
</details>
<details>
<summary><b>2. 登录成功却看到「账号待审批」</b></summary>

首次调用接口会自动登记为 `pending`，需要管理员在 `/admin` 审批，或用户自己用激活码兑换开通。`ADMIN_USERNAMES` 命中的账号自动 `admin + approved`，改完环境变量需重启容器生效。
</details>
<details>
<summary><b>3. 403「同时在线设备已达上限」</b></summary>

前端在 `localStorage` 持久化 `caixin_device_id` 并通过 `X-Device-Id` 上报；同一账号 30 天内活跃设备数超过 `device_limit` 时新设备被拒。页面提供「踢掉其它设备」（`DELETE /api/me/devices` 保留当前这台），管理员也可在后台重置。
</details>
<details>
<summary><b>4. 429 请求过于频繁</b></summary>

IP 与账号双维度限流（默认 120 / 90 次每分钟），超限封禁 15 分钟并带 `Retry-After`。批量刷新、脚本并发、伪造 UA 都可能触发；命中蜜罐路径会直接封禁，属于预期防护。
</details>
<details>
<summary><b>5. 生产环境静态资源 404 / 样式全丢</b></summary>

生产构建把 `base` 设成了 `CDN_BASE`，若 CDN 未同步 `dist/assets` 或 `CDN_BASE` 与实际分发地址不一致就会 404。检查顺序：`vite build` 时的 `CDN_BASE` → CDN 上 `assets/*` 是否可访问 → `index.html` 是否仍由源站返回。
</details>
<details>
<summary><b>6. 直接刷新深链接（如 /article/xxx）报 404</b></summary>

SPA 需要 history 回退：当前实现由 FastAPI 兜底路由返回 `index.html`；换成 nginx 托管时记得加 `try_files $uri $uri/ /index.html;`（`deploy/nginx.conf` 有示例）。
</details>
<details>
<summary><b>7. 正文里的图片不显示</b></summary>

正文 HTML 里的图片可能是 `//` 开头的协议相对地址，前端已统一补成 `https:`；仍不显示通常是图片源站加了防盗链 —— 属于外链取舍，不走本地镜像。
</details>
<details>
<summary><b>8. 深色主题下正文 / 滚动条颜色不对</b></summary>

主题通过 `:root` 上的 CSS 变量驱动（`--bg` `--text` `--cardBg` …）并同步 `color-scheme`。新增样式只用变量，不要写死颜色；正文容器用 `--articleBg` / `--articleText`。
</details>
<details>
<summary><b>9. 切换年份 / 频道时页面跳动</b></summary>

tab 栏固定高度、选中项字号变化不再撑高行盒；列表切换时保留旧内容直到新数据到达（`.dimmed` 降透明度），避免高度塌陷；请求带 `reqId`，旧响应直接丢弃。
</details>
<details>
<summary><b>10. 容器起来了但访问 500 / 静态目录不存在</b></summary>

`STATIC_DIR` 指向的目录不存在时只能提供 API，根路径返回 `{"error":"静态目录不存在"}`。确认镜像里 `COPY --from=web /web/dist ./dist` 是否生效，或本地运行时把 `STATIC_DIR` 指到 `../dist`。
</details>
<details>
<summary><b>11. 数据库连接数打满 / 接口偶发超时</b></summary>

后端用 `ThreadedConnectionPool(1, 8)` 复用连接，请求结束 `rollback` 后归还；多实例共用一个库时注意调小单实例上限。容器内存上限 384m，`uvicorn` 单 worker 足够。
</details>
<details>
<summary><b>12. 改了前端环境变量不生效</b></summary>

`VITE_*` 变量在 `vite build` 时被内联进产物，改完必须重新构建镜像；后端变量同理，必须重建容器才会重新读取 `os.environ`。
</details>

---

## ⚖️ 许可与声明

- 本仓库**仅供学习与研究使用**，不提供商业使用许可或任何担保。
- 仓库内不包含任何凭据、密钥或数据；敏感配置只存在于服务器 `.env`（600）与 GitHub Secrets。
- 正文以 HTML 形式下发并直接注入渲染（`dangerouslySetInnerHTML`），属于已知取舍：只应部署在
  受信任的接口之上，如需对外复用请自行加净化层。
- 使用前请自行确认所在地法律法规与相关服务条款的要求，因使用产生的责任由使用者自行承担。

---

## 🔗 生态导航

<table>
  <tr>
    <td align="center" width="25%"><b>账号</b><br/><a href="https://github.com/zhaomaota97/focus-auth">focus-auth</a></td>
    <td align="center" width="25%"><b>数据</b><br/><a href="https://github.com/zhaomaota97/focus-db">focus-db</a></td>
    <td align="center" width="25%"><b>部署</b><br/><a href="https://github.com/zhaomaota97/focus-infra">focus-infra</a></td>
    <td align="center" width="25%"><b>OTA</b><br/><a href="https://github.com/zhaomaota97/focus-updates">focus-updates</a></td>
  </tr>
  <tr>
    <td align="center"><b>AI 网关</b><br/><a href="https://github.com/zhaomaota97/focus-llm">focus-llm</a></td>
    <td align="center"><b>阅读器 App</b><br/><a href="https://github.com/zhaomaota97/caixin-app">caixin-app</a></td>
    <td align="center"><b>阅读器 Web</b><br/><a href="https://github.com/zhaomaota97/caixin-web">caixin-web</a></td>
    <td align="center"><b>官网</b><br/><a href="https://github.com/zhaomaota97/focus-website">focus-website</a></td>
  </tr>
  <tr>
    <td align="center"><b>Recall API</b><br/><a href="https://github.com/zhaomaota97/recall-api">recall-api</a></td>
    <td align="center"><b>Recall Web</b><br/><a href="https://github.com/zhaomaota97/recall-web">recall-web</a></td>
    <td align="center"><b>Recall App</b><br/><a href="https://github.com/zhaomaota97/recall-app">recall-app</a></td>
    <td align="center"><b>账账包</b><br/><a href="https://github.com/zhaomaota97/voucherledger">voucherledger</a></td>
  </tr>
</table>

<p align="center"><sub>Focus Suite · 自托管 · 统一账号 · 统一部署</sub></p>
