import React, { useState, useEffect, useRef } from 'react'
import { Link, NavLink, useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useTheme } from '../ThemeContext.jsx'
import { useLogto, REDIRECT_URI, POST_LOGOUT_REDIRECT_URI } from '../logto.jsx'
import { IconSearch, IconContrast, IconCheck, IconDownload } from './Icons.jsx'
import { useMe } from '../App.jsx'
import { RedeemForm } from './Redeem.jsx'
import logoUrl from '../assets/logo.png'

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
  const { isAdmin, me, reload: reloadMe } = useMe()
  const [account, setAccount] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [redeemOpen, setRedeemOpen] = useState(false)
  const menuRef = useRef(null)

  // 点空白处收起头像菜单
  useEffect(() => {
    if (!menuOpen) return
    const onDoc = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [menuOpen])
  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    getIdTokenClaims()
      .then((c) => { if (!cancelled) setAccount(c?.username || c?.name || c?.email || '我') })
      .catch(() => { if (!cancelled) setAccount('我') })
    return () => { cancelled = true }
  }, [isAuthenticated, getIdTokenClaims])

  const onAccountClick = () => {
    if (isAuthenticated) setMenuOpen((v) => !v)
    else signIn(REDIRECT_URI)
  }

  /** 有效期小字（不出现 VIP 字样） */
  const validityText = (() => {
    if (!me || me.role === 'admin') return ''
    if (me.permanent) return '长期有效'
    if (!me.validUntil) return ''
    const d = new Date(me.validUntil)
    if (Number.isNaN(d.getTime())) return ''
    const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return d.getTime() < Date.now() ? `已于 ${s} 到期` : `有效期至 ${s}`
  })()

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
          <img className="logo-img" src={logoUrl} alt="看财新" />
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
          <div className="account-wrap" ref={menuRef}>
            <button className="account-avatar" onClick={onAccountClick} title={account || '已登录'}>
              {(account && [...account][0]?.toUpperCase()) || '·'}
            </button>
            {menuOpen ? (
              <div className="account-menu">
                <div className="account-menu-head">
                  <b>{account || '已登录'}</b>
                  {validityText ? <span>{validityText}</span> : null}
                </div>
                <button
                  className="account-menu-item"
                  onClick={() => {
                    setMenuOpen(false)
                    setRedeemOpen(true)
                  }}
                >
                  兑换激活码
                </button>
                <button
                  className="account-menu-item danger"
                  onClick={() => {
                    setMenuOpen(false)
                    signOut(POST_LOGOUT_REDIRECT_URI)
                  }}
                >
                  退出登录
                </button>
              </div>
            ) : null}
          </div>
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

      {redeemOpen ? (
        <div className="modal-overlay" onClick={() => setRedeemOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ width: 400 }}>
            <h4>兑换激活码</h4>
            <RedeemForm
              onDone={() => {
                setRedeemOpen(false)
                reloadMe?.()
              }}
            />
            <p className="redeem-hint">激活码由管理员发放，兑换后立即生效，可在原有效期上叠加。</p>
          </div>
        </div>
      ) : null}
    </header>
  )
}
