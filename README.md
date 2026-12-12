# caixin-web —— 财新周刊网页版

<https://caixin.focus.beer>　**必须登录才能访问**（未登录时后端直接 401，前端跳登录页）。

## 架构

```
浏览器 ──► caixin.focus.beer ──► caixin-web 容器（FastAPI）
                                  ├─ /           前端 SPA（dist，React 18 + Vite 5）
                                  └─ /api/*      只读 API（校验 Logto access token）
                                        │
                                        ▼
                              platform-postgres:5432（data 网络，库 caixin）
```

- **单容器**：Dockerfile 多阶段构建，前端 `npm run build` 后由 FastAPI 托管，不需要 nginx
- **数据**：831 期 / 28,806 篇，来自原 Supabase 项目，已全量迁入自建 PostgreSQL
- **图片**：正文与封面仍指向 `img.caixin.com`（外链，未镜像）
- **部署**：推 `main` → focus-infra（`type: docker`、`transport: ssh`，不经 ACR）

## 认证

| 项 | 值 |
|---|---|
| Logto 应用 | `caixin-web`（SPA，PKCE）client_id `ts47qszjun0zdzviu4uuh` |
| 回调 | `https://caixin.focus.beer/callback` |
| API resource | `https://caixin.focus.beer/api`，scope `read` |
| 后端校验 | JWKS 验签 + `iss`/`aud`/`exp`，**不校验角色**（登录即可） |

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查（唯一不需要 token 的接口） |
| GET | `/api/issues?year=&page=&page_size=` | 期号列表（按 `issue_num` 倒序） |
| GET | `/api/issues/{cw_num}` | 单期信息 |
| GET | `/api/issues/{cw_num}/articles` | 某期文章目录（按 section/article 排序） |
| GET | `/api/articles/{article_id}` | 文章正文（HTML） |
| GET | `/api/search?q=&offset=&limit=` | 全文检索（title/subtitle/summary/author ILIKE） |

## 本地开发

```bash
npm install
npm run dev          # 需要本地有 /api 反代，或直接连线上 API 调试
```

服务器侧环境变量在 `/srv/stack/caixin-web/.env`：

```ini
DATABASE_URL=postgresql://caixin:<口令>@platform-postgres:5432/caixin
LOGTO_ISSUER=https://auth.focus.beer/oidc
LOGTO_AUDIENCE=https://caixin.focus.beer/api
PORT=8080
```

## 数据迁移（已完成，留档）

`scripts/import-from-supabase.py` 在 ECS 上运行，用 anon key 分页拉 Supabase REST 并 `COPY` 入库：

```bash
CAIXIN_DB_URL="postgresql://caixin:<口令>@127.0.0.1/caixin" python3 import-from-supabase.py
```

## 已知取舍

- 正文 HTML 原样存储与渲染（来源可信、内容为公开报道）
- 搜索结果没有分页缓存，滚动到底自动加载
- 图片外链：caixin CDN 若加防盗链，图片会全部失效（见 需求池 R-26）
