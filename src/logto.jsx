import { LogtoProvider, useLogto, useHandleSignInCallback } from '@logto/react'
import { useNavigate } from 'react-router-dom'

// Optional login (browsing stays public). Authentication only — no API resource needed.
// Values are baked at build time, falling back to the production tenant.
export const logtoConfig = {
  endpoint: import.meta.env.VITE_LOGTO_ENDPOINT || 'https://auth.focus.beer/',
  appId: import.meta.env.VITE_LOGTO_APP_ID || '3bdujivqjviw34l76i7cy',
}

export const REDIRECT_URI = `${window.location.origin}/callback`
export const POST_LOGOUT_REDIRECT_URI = window.location.origin

export { LogtoProvider, useLogto }

// Mounted at the /callback route: completes the OIDC redirect, then returns home.
export function SignInCallback() {
  const navigate = useNavigate()
  useHandleSignInCallback(() => navigate('/', { replace: true }))
  return <div className="callback-loading">登录中…</div>
}
