import { LogtoProvider, useLogto, useHandleSignInCallback } from '@logto/react'
import { useNavigate } from 'react-router-dom'

// Logto 统一账号（focus-auth）。应用：caixin-web（SPA，PKCE）
export const API_RESOURCE = 'https://caixin.focus.beer/api'
export const API_SCOPE = 'read'

export const logtoConfig = {
  endpoint: import.meta.env.VITE_LOGTO_ENDPOINT || 'https://auth.focus.beer/',
  appId: import.meta.env.VITE_LOGTO_APP_ID || 'ts47qszjun0zdzviu4uuh',
  // 请求 caixin API 的 access token（后端据此验签，不校验角色）
  resources: [API_RESOURCE],
  scopes: ['profile', API_SCOPE],
}

export const REDIRECT_URI = `${window.location.origin}/callback`
export const POST_LOGOUT_REDIRECT_URI = window.location.origin

export { LogtoProvider, useLogto }

// 挂在 /callback 路由：完成 OIDC 回调后返回首页
export function SignInCallback() {
  const navigate = useNavigate()
  useHandleSignInCallback(() => navigate('/', { replace: true }))
  return <div className="center-state">正在登录…</div>
}
