import React, { useState } from 'react'
import { useApi } from '../api.js'

/** 兑换激活码：待审批 / 已到期用户自助开通（不显示 VIP 字样） */
export function RedeemForm({ onDone, compact = false }) {
  const api = useApi()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    if (!code.trim() || busy) return
    setBusy(true)
    setError('')
    setOk('')
    try {
      const res = await api('/api/me/redeem', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim() }),
      })
      const until = res?.validUntil ? String(res.validUntil).slice(0, 10) : ''
      setOk(until ? `兑换成功，有效期至 ${until}` : '兑换成功')
      setCode('')
      onDone?.(res)
    } catch (e2) {
      setError(e2.message || '兑换失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className={`redeem ${compact ? 'compact' : ''}`} onSubmit={submit}>
      <input
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="输入激活码，例如 ABCD-EFGH-JKLM"
        autoCapitalize="characters"
        spellCheck={false}
      />
      <button type="submit" disabled={busy || !code.trim()}>
        {busy ? '兑换中…' : '兑换'}
      </button>
      {error ? <div className="redeem-msg error">{error}</div> : null}
      {ok ? <div className="redeem-msg ok">{ok}</div> : null}
    </form>
  )
}

/** 页脚「兑换激活码」入口（弹层） */
export function RedeemEntry({ onDone }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="redeem-link" onClick={() => setOpen(true)}>
        兑换激活码
      </button>
      {open ? (
        <div className="modal-overlay" onClick={() => setOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ width: 380 }}>
            <h4>兑换激活码</h4>
            <RedeemForm
              onDone={(res) => {
                setOpen(false)
                onDone?.(res)
              }}
            />
            <p className="redeem-hint">激活码由管理员发放，兑换后立即生效并可叠加时长。</p>
          </div>
        </div>
      ) : null}
    </>
  )
}
