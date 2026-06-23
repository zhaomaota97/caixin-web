# caixin-web · 财新周刊网页版

基于 [`caixin-app`](../caixin-app) 移动端的风格与功能，用 **Vite + React** 复刻的 PC 网页版。
复用同一套 Supabase 数据库（815 期期刊、约 28,000 篇报道）。

## 功能（与移动端对齐）

| 移动端 | 网页版 |
|--------|--------|
| 期刊封面双列网格 + 年份 tab | 自适应多列封面网格 + 年份过滤，滚动加载 |
| 全文搜索 + 关键词高亮 + 历史记录 | 顶栏即时搜索 `/search`，高亮命中、最近搜索 chip |
| 期刊目录（封面 + 分栏目录） | 左侧粘性封面 + 右侧分栏目录 |
| 文章阅读 + 站内查找（上一处/下一处） | 文章正文富文本还原 + 查找栏（↑/↓ 跳转、计数） |
| 标准 / 深色 / 护眼 / 深蓝 四主题 | 同四主题，CSS 变量驱动，记忆到 localStorage |

## 开发

```bash
npm install
npm run dev      # http://localhost:5180
npm run build    # 产物输出到 dist/
npm run preview
```

## 结构

```
src/
  ThemeContext.jsx     四套主题 → CSS 变量
  supabase.js          复用移动端连接信息（anon 只读）
  components/
    Header.jsx         顶栏：logo / 导航 / 搜索 / 主题切换
    Highlight.jsx      搜索结果关键词高亮
  pages/
    HomePage.jsx       期刊网格 + 年份过滤
    SearchPage.jsx     全文检索 + 历史
    IssuePage.jsx      封面 + 分栏目录
    ArticlePage.jsx    正文渲染 + 首图/懒加载处理 + 站内查找
```

数据表结构见 `../caixin-app/DATABASE.md`。
