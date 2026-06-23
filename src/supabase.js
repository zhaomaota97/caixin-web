import { createClient } from '@supabase/supabase-js'

// 复用 caixin-app 移动端的 Supabase 连接信息（anon key 仅有公开 SELECT 权限）
const SUPABASE_URL = 'https://qcqfaxefljeobaowiuaa.supabase.co'
const SUPABASE_ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFjcWZheGVmbGplb2Jhb3dpdWFhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNDI1NDksImV4cCI6MjA4ODgxODU0OX0.5SZjClgxz1flT1Lcc2Al4PDDw5KLN29v_HL6GSMXdCU'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON)
