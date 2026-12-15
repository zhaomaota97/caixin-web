import { useCallback, useRef } from 'react'
import { useLogto, API_RESOURCE, API_SCOPE } from './logto.jsx'

/** 稳定的设备标识（同一浏览器一个 id），后端据此限制同时在线设备数 */
function deviceId() {
  const KEY = 'caixin_device_id'
  try {
    let id = localStorage.getItem(KEY)
    if (!id) {
      id = (globalThis.crypto?.randomUUID?.() || `web-${Date.now()}-${Math.random().toString(36).slice(2)}`)
      localStorage.setItem(KEY, id)
    }
    return id
  } catch {
    return 'web-unknown'
  }
}

/**
 * 带 Logto access token 的 fetch。
 *
 * 所有 /api 请求都必须带 token —— 后端用 Logto JWKS 验签，
 * 没有有效 token 直接 401；另外后端还有「白名单」校验（403 = 待审批/无权限）。
 *
 * options 与 fetch 一致（method / headers / body），会与 Authorization 合并。
 */
/** 带 HTTP 状态的错误（App 里据此区分「要重新登录」和「没权限」） */
function apiError(message, status) {
  const err = new Error(message)
  err.status = status
  return err
}

export function useApi() {
  const { getAccessToken } = useLogto()
  const getTokenRef = useRef(getAccessToken)
  getTokenRef.current = getAccessToken

  return useCallback(async (path, options = {}) => {
    const token = await getTokenRef.current(API_RESOURCE, undefined, [API_SCOPE])
    if (!token) throw apiError('未登录', 401)
    const res = await fetch(path, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
        'X-Device-Id': deviceId(),
        'X-Device-Name': `Web · ${navigator.platform || 'browser'}`,
        Authorization: `Bearer ${token}`,
      },
    })
    if (res.status === 401) throw apiError('登录已失效，请重新登录', 401)
    if (res.status === 403) {
      let detail = ''
      try {
        const body = await res.json()
        detail = body?.detail || ''
      } catch {}
      throw apiError(detail || '没有访问权限', 403)
    }
    if (!res.ok) throw apiError(`接口错误 ${res.status}`, res.status)
    if (res.status === 204) return {}
    return res.json()
  }, [])
}
