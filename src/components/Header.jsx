import React, { useState, useEffect, useRef } from 'react'
import { Link, NavLink, useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useTheme } from '../ThemeContext.jsx'
import { useLogto, REDIRECT_URI, POST_LOGOUT_REDIRECT_URI } from '../logto.jsx'
import { IconSearch, IconContrast, IconCheck, IconDownload } from './Icons.jsx'
import { useMe } from '../App.jsx'

// 安卓安装包下载页挂在官网下
const APP_DOWNLOAD_URL = 'https://focus.beer/app/caixin/'

export default function Header() {
  const { theme, themeId, setThemeId, THEMES } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const [modal, setModal] = useState(false)
  const [q, setQ] = useState('')
  const debounceRef = useRef(null)

  // Optional Logto login — browsing stays public; this is just an entry point.
  const { isAuthenticated, signIn, signOut, getIdTokenClaims } = useLogto()
  const { isAdmin } = useMe()
  const [account, setAccount] = useState(null)
  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    getIdTokenClaims()
      .then((c) => { if (!cancelled) setAccount(c?.username || c?.name || c?.email || '我') })
      .catch(() => { if (!cancelled) setAccount('我') })
    return () => { cancelled = true }
  }, [isAuthenticated, getIdTokenClaims])

  const onAccountClick = () => {
    if (isAuthenticated) {
      if (window.confirm('退出登录？')) signOut(POST_LOGOUT_REDIRECT_URI)
    } else {
      signIn(REDIRECT_URI)
    }
  }

  // 进入/离开搜索页时同步输入框内容
  useEffect(() => {
    if (location.pathname === '/search') {
      setQ(params.get('q') || '')
    } else {
      setQ('')
    }
  }, [location.pathname, params])

  const onChange = (e) => {
    const val = e.target.value
    setQ(val)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      if (val.trim()) navigate(`/search?q=${encodeURIComponent(val.trim())}`)
      else if (location.pathname === '/search') navigate('/search')
    }, 350)
  }

  const onSubmit = (e) => {
    e.preventDefault()
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`)
  }

  return (
    <header className="header">
      <div className="header-inner">
        <Link to="/" className="logo">
          <div className="logo-mark">财</div>
          <div className="logo-text">
            <b>看财新</b>
            <span>CAIXIN WEEKLY</span>
          </div>
        </Link>

          <nav className="header-nav">
            <NavLink to="/" end>最新周刊</NavLink>
            <NavLink to="/news">财新新闻</NavLink>
            <NavLink to="/search">全文检索</NavLink>
            {isAdmin ? <NavLink to="/admin">管理</NavLink> : null}
          </nav>

        <form className="header-search" onSubmit={onSubmit}>
          <input
            value={q}
            onChange={onChange}
            placeholder="搜索标题、作者、摘要…"
            aria-label="搜索"
          />
          <span className="search-ico"><IconSearch size={17} /></span>
        </form>

        <a className="download-btn" href={APP_DOWNLOAD_URL} title="下载看财新 App（Android）">
          <IconDownload size={15} />
          <span className="download-label">下载 App</span>
        </a>

        <button className="theme-btn" onClick={() => setModal(true)} title="切换主题" aria-label="切换主题">
          <IconContrast size={18} />
        </button>
        {isAuthenticated ? (
          <button
            className="account-avatar"
            onClick={onAccountClick}
            title={`${account || '已登录'} · 点击退出登录`}
          >
            {(account && [...account][0]?.toUpperCase()) || '·'}
          </button>
        ) : (
          <button className="login-btn" onClick={onAccountClick}>
            登录<span className="login-suffix">&nbsp;/&nbsp;注册</span>
          </button>
        )}
      </div>

      {modal && (
        <div className="modal-overlay" onClick={() => setModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h4>切换主题</h4>
            {Object.values(THEMES).map((t) => (
              <div
                key={t.id}
                className={`theme-row ${themeId === t.id ? 'active' : ''}`}
                onClick={() => { setThemeId(t.id); setModal(false) }}
              >
                <span className="theme-dot" style={{ background: t.brand }} />
                <span className="label">{t.label}</span>
                {themeId === t.id && <span className="check"><IconCheck size={15} /></span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </header>
  )
}
