import React, { useEffect, useRef } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import Header from './components/Header.jsx'
import HomePage from './pages/HomePage.jsx'
import SearchPage from './pages/SearchPage.jsx'
import IssuePage from './pages/IssuePage.jsx'
import ArticlePage from './pages/ArticlePage.jsx'
import { SignInCallback, useLogto, REDIRECT_URI } from './logto.jsx'

export default function App() {
  const { isAuthenticated, isLoading, signIn } = useLogto()
  const location = useLocation()
  const onCallback = location.pathname === '/callback'

  // 一旦登录过就一直视为已登录：SDK 取 token 时 isAuthenticated 可能短暂抖动，
  // 若跟着它 unmount 子路由，页面会反复重新挂载并重复请求（曾导致上百次 /api 调用）。
  const everAuthed = useRef(false)
  if (isAuthenticated) everAuthed.current = true
  const authed = isAuthenticated || everAuthed.current

  // 未登录：强制跳转到 Logto 登录页，页面上什么都不渲染
  useEffect(() => {
    if (!onCallback && !isLoading && !authed) {
      signIn(REDIRECT_URI)
    }
  }, [onCallback, isLoading, authed, signIn])

  if (onCallback) return <SignInCallback />

  if (!authed) {
    return <div className="center-state" style={{ minHeight: '60vh' }}>正在验证登录…</div>
  }

  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/issue/:cwNum" element={<IssuePage />} />
        <Route path="/article/:articleId" element={<ArticlePage />} />
        <Route path="*" element={<HomePage />} />
      </Routes>
      <footer className="footer">
        财新周刊网页版 · 共 815 期 · 约 28,000 篇深度报道<br />
        数据来源于公开抓取，仅供学习研究
      </footer>
    </>
  )
}
