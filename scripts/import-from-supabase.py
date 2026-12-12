#!/usr/bin/env python3
"""把 Supabase 里的财新数据搬到自建 PostgreSQL。

在 ECS 上运行（服务器可直连 Supabase，无需数据库密码，只用仓库里的 anon key）。

用法（服务器上）：
    CAIXIN_DB_URL="postgresql://caixin:<pass>@127.0.0.1/caixin" python3 import-from-supabase.py

只依赖标准库；通过 `docker exec -i platform-postgres psql` 写入，避免在宿主机装 psycopg。
"""

import csv
import io
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

SUPABASE = "https://qcqfaxefljeobaowiuaa.supabase.co/rest/v1"
ANON = (
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFjcWZheGVmbGpl"
    "b2Jhb3dpdWFhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNDI1NDksImV4cCI6MjA4ODgxODU0OX0."
    "5SZjClgxz1flT1Lcc2Al4PDDw5KLN29v_HL6GSMXdCU"
)
PAGE = 500
DB_URL = os.environ.get("CAIXIN_DB_URL", "")

ISSUE_COLS = [
    "cw_num", "issue_num", "year", "year_issue_num", "publish_date",
    "title", "cover_image", "cover_title", "link", "url", "format",
]
ARTICLE_COLS = [
    "article_id", "cw_num", "title", "subtitle", "summary", "author",
    "section_name", "section_order", "article_order", "status",
    "lead_image_html", "content_html",
]

SCHEMA = """
create table if not exists issues (
  cw_num          text primary key,
  issue_num       integer,
  year            integer,
  year_issue_num  text,
  publish_date    date,
  title           text,
  cover_image     text,
  cover_title     text,
  link            text,
  url             text,
  format          text
);
create index if not exists issues_issue_num_idx on issues (issue_num desc nulls last);
create index if not exists issues_year_idx on issues (year);

create table if not exists articles (
  article_id      text primary key,
  cw_num          text,
  title           text,
  subtitle        text,
  summary         text,
  author          text,
  section_name    text,
  section_order   integer,
  article_order   integer,
  status          text,
  lead_image_html text,
  content_html    text
);
create index if not exists articles_cw_num_idx on articles (cw_num);
create index if not exists articles_status_idx on articles (status);
create index if not exists articles_order_idx on articles (cw_num, section_order, article_order);
"""


def fetch_page(table: str, cols: list[str], offset: int, limit: int) -> list[dict]:
    url = f"{SUPABASE}/{table}?select={','.join(cols)}&order={cols[0]}&limit={limit}&offset={offset}"
    req = urllib.request.Request(url, headers={
        "apikey": ANON,
        "Authorization": f"Bearer {ANON}",
    })
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                raw = resp.read()
                # 少数情况下服务端仍会返回 gzip
                if raw[:2] == b"\x1f\x8b":
                    import gzip

                    raw = gzip.decompress(raw)
                return json.loads(raw)
        except (urllib.error.URLError, TimeoutError) as error:
            print(f"  重试 {attempt + 1}/4 ({error})", flush=True)
            time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"拉取失败: {table} offset={offset}")


def psql(sql: str, stdin: bytes | None = None, db_url: str | None = None) -> bytes:
    cmd = ["docker", "exec", "-i", "platform-postgres", "psql", db_url or DB_URL, "-v", "ON_ERROR_STOP=1", "-c", sql]
    result = subprocess.run(cmd, input=stdin, capture_output=True)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.decode()[:800])
    return result.stdout


def import_table(table: str, cols: list[str]) -> int:
    # 清空后重灌，保证可重复执行
    psql(f"TRUNCATE {table};")
    total = 0
    offset = 0
    while True:
        rows = fetch_page(table, cols, offset, PAGE)
        if not rows:
            break
        buf = io.StringIO()
        writer = csv.writer(buf)
        for row in rows:
            writer.writerow(["" if row.get(c) is None else row.get(c) for c in cols])
        copy_sql = f"\\copy {table} ({','.join(cols)}) from stdin with (format csv, null '', encoding 'UTF8')"
        psql(copy_sql, stdin=buf.getvalue().encode("utf-8"))
        total += len(rows)
        offset += len(rows)
        print(f"  {table}: {total} 行", flush=True)
        if len(rows) < PAGE:
            break
    return total


def main() -> None:
    if not DB_URL:
        print("必须设置 CAIXIN_DB_URL")
        sys.exit(2)
    print("== 建表 ==")
    psql(SCHEMA)
    print("== 导入 issues ==")
    issues = import_table("issues", ISSUE_COLS)
    print("== 导入 articles ==")
    articles = import_table("articles", ARTICLE_COLS)
    print("== 计数校验 ==")
    out = psql("select 'issues='||count(*) from issues union all select 'articles='||count(*) from articles;")
    print(out.decode())
    print(f"完成: issues={issues} articles={articles}")


if __name__ == "__main__":
    main()
