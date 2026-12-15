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
import { RedeemForm } from './components/Redeem.jsx'

export const MeContext = createContext({ me: null, canAccess: false, isAdmin: false, reload: () => {} })
export const useMe = () => useContext(MeContext)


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
  const signInStarted = useRef(false)

  const loadMe = React.useCallback(async () => {
    if (!authed) return
    setMeState('loading')
    setMeError('')
    try {
      const data = await api('/api/me')
      setMe(data)
      setMeState('done')
    } catch (e) {
      // 401 = 没登录 / 会话过期：直接踢回登录页，绝不显示「激活码」这类界面
      if (e?.status === 401) {
        everAuthed.current = false
        setMe(null)
        setMeState('idle')
        if (!signInStarted.current) {
          signInStarted.current = true
          signIn(REDIRECT_URI)
        }
        return
      }
      setMe(null)
      setMeError(e.message || '权限校验失败')
      setMeState('error')
    }
  }, [api, authed, signIn])

  useEffect(() => {
    if (onCallback || isLoading || !authed) return
    if (meState === 'idle') loadMe()
  }, [onCallback, isLoading, authed, meState, loadMe])

  useEffect(() => {
    if (!onCallback && !isLoading && !authed) {
      if (!signInStarted.current) {
        signInStarted.current = true
        signIn(REDIRECT_URI)
      }
    }
  }, [onCallback, isLoading, authed, signIn])

  if (onCallback) return <SignInCallback />

  if (!authed) {
    // 未登录：强制去登录页（不渲染任何业务界面，更不能出现激活码表单）
    return (
      <div className="center-state" style={{ minHeight: '60vh', textAlign: 'center' }}>
        <div style={{ marginBottom: 12 }}>正在跳转到登录页…</div>
        <button
          className="btn-load"
          onClick={() => {
            signInStarted.current = true
            signIn(REDIRECT_URI)
          }}
        >
          立即登录
        </button>
      </div>
    )
  }

  if (meState === 'loading' || meState === 'idle') {
    return <div className="center-state" style={{ minHeight: '60vh' }}>正在校验访问权限…</div>
  }

  if (meState === 'error') {
    // 只有「已登录但没开通/到期」才给激活码入口；其它错误一律只给重试/重新登录
    const canRedeem = /待审批|有效期|权限|开通/.test(meError || '')
    return (
      <div className="center-state" style={{ minHeight: '60vh', textAlign: 'center' }}>
        <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 10 }}>无法进入看财新</div>
        <div style={{ color: 'var(--subText)', marginBottom: 16, lineHeight: 1.7 }}>{meError}</div>
        {canRedeem ? (
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
            <RedeemForm onDone={() => loadMe()} compact />
          </div>
        ) : null}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button className="btn-load" onClick={loadMe}>重试</button>
          <button
            className="btn-load"
            onClick={() => {
              signInStarted.current = true
              signIn(REDIRECT_URI)
            }}
          >
            重新登录
          </button>
        </div>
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
    </MeContext.Provider>
  )
}
