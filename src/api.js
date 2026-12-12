import { useCallback } from 'react'
import { useLogto, API_RESOURCE, API_SCOPE } from './logto.jsx'

/**
 * 带 Logto access token 的 fetch。
 *
 * 所有 /api 请求都必须带 token —— 后端会用 Logto 的 JWKS 验签，
 * 没有有效 token 直接 401，所以未登录用户拿不到任何数据。
 */
export function useApi() {
  const { getAccessToken } = useLogto()

  return useCallback(
    async (path) => {
      const token = await getAccessToken(API_RESOURCE, [API_SCOPE])
      if (!token) throw new Error('未登录')
      const res = await fetch(path, { headers: { Authorization: `Bearer ${token}` } })
      if (res.status === 401) throw new Error('登录已失效，请重新登录')
      if (!res.ok) throw new Error(`接口错误 ${res.status}`)
      return res.json()
    },
    [getAccessToken],
  )
}
