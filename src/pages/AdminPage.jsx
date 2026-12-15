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
    </main>
  )
}
