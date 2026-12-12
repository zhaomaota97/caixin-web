import { useCallback, useRef } from 'react'
import { useLogto, API_RESOURCE, API_SCOPE } from './logto.jsx'

/**
 * 带 Logto access token 的 fetch。
 *
 * 所有 /api 请求都必须带 token —— 后端会用 Logto 的 JWKS 验签，
 * 没有有效 token 直接 401，所以未登录用户拿不到任何数据。
 *
 * 返回的函数保持稳定（用 ref 保存 getAccessToken），否则调用方把它写进
 * useEffect/useCallback 依赖会导致无限重复请求。
 */
export function useApi() {
  const { getAccessToken } = useLogto()
  const getTokenRef = useRef(getAccessToken)
  getTokenRef.current = getAccessToken

  return useCallback(async (path) => {
    // 注意签名：getAccessToken(resource?, organizationId?, scopes?)
    // 第二个参数是 organizationId，把 scope 传到第二位会被当成组织 ID（access_denied）
    const token = await getTokenRef.current(API_RESOURCE, undefined, [API_SCOPE])
    if (!token) throw new Error('未登录')
    const res = await fetch(path, { headers: { Authorization: `Bearer ${token}` } })
    if (res.status === 401) throw new Error('登录已失效，请重新登录')
    if (!res.ok) throw new Error(`接口错误 ${res.status}`)
    return res.json()
  }, [])
}
