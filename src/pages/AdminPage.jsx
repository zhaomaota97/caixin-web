import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useApi } from '../api.js'
import { useMe } from '../App.jsx'

const STATUS_LABEL = { pending: '待审批', approved: '已开通', blocked: '已禁用' }
const QUICK = [
  { key: '1m', label: '1 个月' },
  { key: '3m', label: '3 个月' },
  { key: '6m', label: '6 个月' },
  { key: '1y', label: '1 年' },
  { key: 'permanent', label: '永久' },
]

function validText(m) {
  if (m.permanent) return '长期'
  if (!m.validUntil) return '—'
  const d = new Date(m.validUntil)
  if (Number.isNaN(d.getTime())) return '—'
  const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return d.getTime() < Date.now() ? `已到期（${s}）` : `至 ${s}`
}

function isExpired(m) {
  if (m.permanent) return false
  if (!m.validUntil) return true
  return new Date(m.validUntil).getTime() < Date.now()
}

export default function AdminPage() {
  const api = useApi()
  const { me } = useMe()
  const [view, setView] = useState('users') // users | codes
  const [members, setMembers] = useState([])
  const [counts, setCounts] = useState({})
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState('')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams()
      if (filter) qs.set('status', filter)
      if (q.trim()) qs.set('q', q.trim())
      const data = await api(`/api/admin/members?${qs.toString()}`)
      setMembers(data.items || [])
      setCounts(data.counts || {})
    } catch (e) {
      setError(e.message || '加载失败')
    } finally {
      setLoading(false)
    }
  }, [api, filter, q])

  useEffect(() => {
    load()
  }, [load])

  const patch = async (userId, body) => {
    setBusy(userId)
    setError('')
    try {
      await api(`/api/admin/members/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      })
      await load()
    } catch (e) {
      setError(e.message || '操作失败')
    } finally {
      setBusy('')
    }
  }

  const remove = async (userId, username) => {
    if (!window.confirm(`从白名单移除「${username || userId}」？该账号将无法再访问看财新。`)) return
    setBusy(userId)
    try {
      await api(`/api/admin/members/${encodeURIComponent(userId)}`, { method: 'DELETE' })
      await load()
    } catch (e) {
      setError(e.message || '操作失败')
    } finally {
      setBusy('')
    }
  }

  const resetDevices = async (userId, username) => {
    if (!window.confirm(`清空「${username || userId}」的全部在线设备？`)) return
    setBusy(userId)
    try {
      await api(`/api/admin/members/${encodeURIComponent(userId)}/devices/reset`, { method: 'POST' })
      await load()
    } catch (e) {
      setError(e.message || '操作失败')
    } finally {
      setBusy('')
    }
  }

  const tabs = useMemo(
    () => [
      { key: '', label: `全部 (${Object.values(counts).reduce((a, b) => a + b, 0)})` },
      { key: 'pending', label: `待审批 (${counts.pending || 0})` },
      { key: 'approved', label: `已开通 (${counts.approved || 0})` },
      { key: 'blocked', label: `已禁用 (${counts.blocked || 0})` },
    ],
    [counts],
  )

  return (
    <main className="page">
      <div className="admin-head">
        <h1>访问管理</h1>
        <p>
          新注册用户默认「待审批」，开通后按所选有效期生效（Web 与 App 同步）。到期后自动失效，可随时续期。
          当前管理员：<b>{me?.username || '-'}</b>
        </p>
      </div>

      <div className="admin-switch">
        <button className={view === 'users' ? 'active' : ''} onClick={() => setView('users')}>
          用户与权限
        </button>
        <button className={view === 'codes' ? 'active' : ''} onClick={() => setView('codes')}>
          激活码
        </button>
      </div>

      {view === 'codes' ? (
        <CodesPanel api={api} />
      ) : (
        <>
      <div className="admin-toolbar">
        <div className="year-tabs admin-tabs">
          {tabs.map((t) => (
            <button key={t.key} className={filter === t.key ? 'active' : ''} onClick={() => setFilter(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
        <input className="admin-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索用户名" />
        <button className="btn-load" onClick={load} disabled={loading}>
          {loading ? '刷新中…' : '刷新'}
        </button>
      </div>

      {error ? <div className="admin-error">{error}</div> : null}

      <div className="admin-table">
        <div className="admin-row admin-row-head">
          <span>用户</span>
          <span>角色</span>
          <span>状态</span>
          <span>看财新</span>
          <span>有效期</span>
          <span>设备上限</span>
          <span>操作</span>
          <span>续期</span>
        </div>
        {members.map((m) => {
          const isSelf = m.userId === me?.userId
          const pendingBusy = !!busy && busy === m.userId
          const expired = m.status === 'approved' && isExpired(m)
          return (
            <div className={`admin-row ${pendingBusy ? 'busy' : ''}`} key={m.userId}>
              <span className="admin-user">
                <b>{m.username || '(未命名)'}</b>
                <i>{m.userId}</i>
              </span>
              <span>
                <select
                  value={m.role}
                  disabled={isSelf || pendingBusy}
                  onChange={(e) => patch(m.userId, { role: e.target.value })}
                >
                  <option value="user">普通</option>
                  <option value="admin">管理员</option>
                </select>
              </span>
              <span>
                <span className={`admin-badge ${expired ? 'blocked' : m.status}`}>
                  {expired ? '已到期' : STATUS_LABEL[m.status] || m.status}
                </span>
              </span>
              <span>
                <input
                  type="checkbox"
                  checked={!!(m.apps && m.apps.caixin)}
                  disabled={pendingBusy}
                  onChange={(e) => patch(m.userId, { apps: { ...(m.apps || {}), caixin: e.target.checked } })}
                />
              </span>
              <span className={`admin-date ${expired ? 'expired' : ''}`}>{validText(m)}</span>
              <span>
                <input
                  className="admin-num"
                  type="number"
                  min={1}
                  max={20}
                  value={m.deviceLimit ?? 1}
                  disabled={pendingBusy}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    if (v >= 1 && v <= 20) patch(m.userId, { deviceLimit: v })
                  }}
                />
              </span>
              <span className="admin-actions">
                {m.status !== 'approved' ? (
                  <button disabled={pendingBusy} onClick={() => patch(m.userId, { status: 'approved', validity: '1m' })}>
                    开通（1 个月）
                  </button>
                ) : (
                  <button disabled={pendingBusy || isSelf} onClick={() => patch(m.userId, { status: 'blocked' })}>
                    禁用
                  </button>
                )}
                <button disabled={pendingBusy} onClick={() => resetDevices(m.userId, m.username)}>
                  重置设备
                </button>
                <button className="danger" disabled={pendingBusy || isSelf} onClick={() => remove(m.userId, m.username)}>
                  移除
                </button>
              </span>
              <span className="admin-quick">
                {QUICK.map((b) => (
                  <button
                    key={b.key}
                    disabled={pendingBusy}
                    title={`有效期设为：${b.label}（从今天起算）`}
                    onClick={() =>
                      patch(m.userId, {
                        validity: b.key,
                        ...(m.status !== 'approved' ? { status: 'approved' } : {}),
                      })
                    }
                  >
                    {b.label}
                  </button>
                ))}
                <button
                  className="danger"
                  disabled={pendingBusy}
                  onClick={() => patch(m.userId, { validity: 'cancel' })}
                  title="立即失效"
                >
                  停用
                </button>
              </span>
            </div>
          )
        })}
        {!members.length && !loading ? <div className="center-state">没有匹配的用户</div> : null}
      </div>
        </>
      )}
    </main>
  )
}

/* ── 激活码管理 ── */
const CODE_DURATIONS = [
  { key: '1m', label: '1 个月' },
  { key: '3m', label: '3 个月' },
  { key: '6m', label: '6 个月' },
  { key: '1y', label: '1 年' },
]
const CODE_STATUS = { active: '可用', used: '已用完', expired: '已过期', disabled: '已停用' }

function CodesPanel({ api }) {
  const [codes, setCodes] = useState([])
  const [counts, setCounts] = useState({})
  const [duration, setDuration] = useState('1m')
  const [count, setCount] = useState(10)
  const [maxUses, setMaxUses] = useState(1)
  const [expiresInDays, setExpiresInDays] = useState(365)
  const [note, setNote] = useState('')
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState([])
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('')

  const load = React.useCallback(async () => {
    try {
      const qs = filter ? `?status=${filter}` : ''
      const data = await api(`/api/admin/codes${qs}`)
      setCodes(data.items || [])
      setCounts(data.counts || {})
    } catch (e) {
      setError(e.message || '加载失败')
    }
  }, [api, filter])

  useEffect(() => {
    load()
  }, [load])

  const generate = async (e) => {
    e.preventDefault()
    setCreating(true)
    setError('')
    setCreated([])
    try {
      const data = await api('/api/admin/codes', {
        method: 'POST',
        body: JSON.stringify({ count, duration, maxUses, expiresInDays, note: note || null }),
      })
      setCreated(data.codes || [])
      await load()
    } catch (e2) {
      setError(e2.message || '生成失败')
    } finally {
      setCreating(false)
    }
  }

  const disable = async (raw, code) => {
    if (!window.confirm(`停用激活码 ${code}？`)) return
    try {
      await api(`/api/admin/codes/${encodeURIComponent(raw)}/disable`, { method: 'POST' })
      await load()
    } catch (e) {
      setError(e.message || '操作失败')
    }
  }

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {}
  }

  return (
    <>
      <form className="code-form" onSubmit={generate}>
        <label>
          时长
          <select value={duration} onChange={(e) => setDuration(e.target.value)}>
            {CODE_DURATIONS.map((d) => (
              <option key={d.key} value={d.key}>{d.label}</option>
            ))}
          </select>
        </label>
        <label>
          数量
          <input type="number" min={1} max={200} value={count} onChange={(e) => setCount(Number(e.target.value))} />
        </label>
        <label>
          每码可用次数
          <input type="number" min={1} max={1000} value={maxUses} onChange={(e) => setMaxUses(Number(e.target.value))} />
        </label>
        <label>
          码有效期（天）
          <input
            type="number"
            min={0}
            placeholder="留空=不过期"
            value={expiresInDays ?? ''}
            onChange={(e) => setExpiresInDays(e.target.value === '' ? null : Number(e.target.value))}
          />
        </label>
        <label className="code-note">
          备注
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="例如：渠道 A 推广" />
        </label>
        <button className="btn-load" type="submit" disabled={creating}>
          {creating ? '生成中…' : '生成激活码'}
        </button>
      </form>

      {error ? <div className="admin-error">{error}</div> : null}

      {created.length ? (
        <div className="code-result">
          <div className="code-result-head">
            <b>刚生成的 {created.length} 个激活码</b>
            <button onClick={() => copy(created.join('\n'))}>复制全部</button>
          </div>
          <pre>{created.join('\n')}</pre>
        </div>
      ) : null}

      <div className="admin-toolbar">
        <div className="year-tabs admin-tabs">
          {[
            { key: '', label: `全部 (${Object.values(counts).reduce((a, b) => a + b, 0)})` },
            { key: 'active', label: `可用 (${counts.active || 0})` },
            { key: 'used', label: `已用完 (${counts.used || 0})` },
            { key: 'expired', label: `已过期 (${counts.expired || 0})` },
            { key: 'disabled', label: `已停用 (${counts.disabled || 0})` },
          ].map((t) => (
            <button key={t.key} className={filter === t.key ? 'active' : ''} onClick={() => setFilter(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="admin-table code-table">
        <div className="admin-row admin-row-head">
          <span>激活码</span>
          <span>时长</span>
          <span>已用 / 总数</span>
          <span>码有效期</span>
          <span>状态</span>
          <span>兑换人</span>
          <span>操作</span>
        </div>
        {codes.map((c) => (
          <div className="admin-row" key={c.raw}>
            <span className="code-text" onClick={() => copy(c.code)} title="点击复制">{c.code}</span>
            <span>{CODE_DURATIONS.find((d) => d.key === c.duration)?.label || c.duration}</span>
            <span>{c.usedCount} / {c.maxUses}</span>
            <span className="admin-date">
              {c.codeExpiresAt ? `至 ${String(c.codeExpiresAt).slice(0, 10)}` : '不过期'}
            </span>
            <span><span className={`admin-badge ${c.status === 'active' ? 'approved' : 'blocked'}`}>{CODE_STATUS[c.status] || c.status}</span></span>
            <span className="admin-date">{c.redeemedBy || '—'}</span>
            <span className="admin-actions">
              <button disabled={c.status === 'disabled'} onClick={() => disable(c.raw, c.code)}>停用</button>
            </span>
          </div>
        ))}
        {!codes.length ? <div className="center-state">还没有激活码</div> : null}
      </div>
    </>
  )
}
