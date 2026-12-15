import React, { useEffect, useRef, useState, createContext, useContext } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import Header from './components/Header.jsx'
import HomePage from './pages/HomePage.jsx'
import SearchPage from './pages/SearchPage.jsx'
import IssuePage from './pages/IssuePage.jsx'
import ArticlePage from './pages/ArticlePage.jsx'
import NewsPage from './pages/NewsPage.jsx'
import NewsArticlePage from './pages/NewsArticlePage.jsx'
import AdminPage from './pages/AdminPage.jsx'
import { SignInCallback, useLogto, REDIRECT_URI } from './logto.jsx'
import { useApi } from './api.js'
import { RedeemForm, RedeemEntry } from './components/Redeem.jsx'

export const MeContext = createContext({ me: null, canAccess: false, isAdmin: false, reload: () => {} })
export const useMe = () => useContext(MeContext)


/** 页脚低调显示访问有效期 */
function validityText(me) {
  if (!me || me.role === 'admin') return ''
  if (me.permanent) return ' · 长期有效'
  if (!me.validUntil) return ''
  const d = new Date(me.validUntil)
  if (Number.isNaN(d.getTime())) return ''
  const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return d.getTime() < Date.now() ? ` · 已于 ${s} 到期` : ` · 有效期至 ${s}`
}
function PendingScreen({ me, onRedeemed }) {
  return (
    <div className="center-state" style={{ minHeight: '60vh', textAlign: 'center', padding: '0 24px' }}>
      <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 12 }}>账号待审批</div>
      <div style={{ color: 'var(--subText)', lineHeight: 1.8 }}>
        {me?.username ? `「${me.username}」` : '你的账号'}已登记，等待管理员开通「看财新」权限。
        <br />
        已有激活码可直接在下面兑换开通。
      </div>
      <div style={{ marginTop: 20, display: 'flex', justifyContent: 'center' }}>
        <RedeemForm onDone={onRedeemed} />
      </div>
    </div>
  )
}

export default function App() {
  const { isAuthenticated, isLoading, signIn } = useLogto()
  const location = useLocation()
  const onCallback = location.pathname === '/callback'
  const api = useApi()

  // 一旦登录过就一直视为已登录：SDK 只拿 token 时 isAuthenticated 可能短暂抖动
  const everAuthed = useRef(false)
  if (isAuthenticated) everAuthed.current = true
  const authed = isAuthenticated || everAuthed.current

  const [me, setMe] = useState(null)
  const [meState, setMeState] = useState('idle') // idle | loading | done | error
  const [meError, setMeError] = useState('')

  const loadMe = React.useCallback(async () => {
    if (!authed) return
    setMeState('loading')
    setMeError('')
    try {
      const data = await api('/api/me')
      setMe(data)
      setMeState('done')
    } catch (e) {
      setMe(null)
      setMeError(e.message || '权限校验失败')
      setMeState('error')
    }
  }, [api, authed])

  useEffect(() => {
    if (onCallback || isLoading || !authed) return
    if (meState === 'idle') loadMe()
  }, [onCallback, isLoading, authed, meState, loadMe])

  useEffect(() => {
    if (!onCallback && !isLoading && !authed) {
      signIn(REDIRECT_URI)
    }
  }, [onCallback, isLoading, authed, signIn])

  if (onCallback) return <SignInCallback />

  if (!authed) {
    return <div className="center-state" style={{ minHeight: '60vh' }}>正在验证登录…</div>
  }

  if (meState === 'loading' || meState === 'idle') {
    return <div className="center-state" style={{ minHeight: '60vh' }}>正在校验访问权限…</div>
  }

  if (meState === 'error') {
    return (
      <div className="center-state" style={{ minHeight: '60vh', textAlign: 'center' }}>
        <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 10 }}>无法进入看财新</div>
        <div style={{ color: 'var(--subText)', marginBottom: 16, lineHeight: 1.7 }}>{meError}</div>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
          <RedeemForm onDone={() => loadMe()} compact />
        </div>
        <button className="btn-load" onClick={loadMe}>重试</button>
      </div>
    )
  }

  const isAdmin = me?.role === 'admin'
  const canAccess = !!me?.canAccess

  return (
    <MeContext.Provider value={{ me, canAccess, isAdmin, reload: loadMe }}>
      <Header />
      {canAccess ? (
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/news" element={<NewsPage />} />
          <Route path="/news/:newsId" element={<NewsArticlePage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/issue/:cwNum" element={<IssuePage />} />
          <Route path="/article/:articleId" element={<ArticlePage />} />
          {isAdmin && <Route path="/admin" element={<AdminPage />} />}
          <Route path="*" element={<HomePage />} />
        </Routes>
      ) : (
        <PendingScreen me={me} onRedeemed={() => loadMe()} />
      )}
      <footer className="footer">
        看财新 · 财新周刊 + 每日新闻
        <br />
        数据来源于公开抓取，仅供个人学习研究
        <span className="footer-validity">{validityText(me)}</span>
        {canAccess ? (
          <span className="footer-redeem">
            <RedeemEntry onDone={() => loadMe()} />
          </span>
        ) : null}
      </footer>
    </MeContext.Provider>
  )
}
