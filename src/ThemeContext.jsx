import React, { createContext, useContext, useState, useEffect } from 'react'

// 与 caixin-app 移动端完全一致的四套主题
export const THEMES = {
  light: {
    id: 'light', label: '标准',
    bg: '#f5f5f5', cardBg: '#fff', text: '#111', subText: '#555',
    mutedText: '#999', border: '#e6e6e6',
    brand: '#d32f2f', brandLight: '#fff0f0',
    headerBg: '#d32f2f', headerText: '#fff',
    searchBg: '#ffffff', searchText: '#111', searchPlaceholder: '#aaa',
    sectionBg: '#f5f5f5',
    // 文章正文专用色（移动端 light 主题下正文用纯白卡片）
    articleBg: '#ffffff', articleCard: '#f8f9fa', articleText: '#1f2937', articleSub: '#6b7280',
    skeleton: '#f3f4f6', skeletonHl: '#e5e7eb', shadow: 'rgba(0,0,0,0.10)',
  },
  dark: {
    id: 'dark', label: '深色',
    bg: '#111', cardBg: '#1c1c1e', text: '#f2f2f7', subText: '#aeaeb2',
    mutedText: '#636366', border: '#2c2c2e',
    brand: '#ff5a5a', brandLight: '#3a1512',
    headerBg: '#1c1c1e', headerText: '#f2f2f7',
    searchBg: '#2c2c2e', searchText: '#f2f2f7', searchPlaceholder: '#636366',
    sectionBg: '#111',
    articleBg: '#111', articleCard: '#1c1c1e', articleText: '#f2f2f7', articleSub: '#aeaeb2',
    skeleton: '#374151', skeletonHl: '#4b5563', shadow: 'rgba(0,0,0,0.5)',
  },
  sepia: {
    id: 'sepia', label: '护眼',
    bg: '#f4efe6', cardBg: '#faf6ef', text: '#2c1a0e', subText: '#7a5c40',
    mutedText: '#a08060', border: '#e8ddc8',
    brand: '#8b4513', brandLight: '#f7ede0',
    headerBg: '#8b4513', headerText: '#fff',
    searchBg: '#faf6ef', searchText: '#2c1a0e', searchPlaceholder: '#a08060',
    sectionBg: '#f4efe6',
    articleBg: '#faf6ef', articleCard: '#f0e7d6', articleText: '#2c1a0e', articleSub: '#7a5c40',
    skeleton: '#ede3d0', skeletonHl: '#e0d2b8', shadow: 'rgba(80,50,20,0.15)',
  },
  financeBlue: {
    id: 'financeBlue', label: '深蓝',
    bg: '#0A1121', cardBg: '#131E32', text: '#F0F4F8', subText: '#9BA9C4',
    mutedText: '#64748B', border: '#1E2D4A',
    brand: '#00D2FF', brandLight: 'rgba(0, 210, 255, 0.15)',
    headerBg: '#0D1829', headerText: '#F0F4F8',
    searchBg: '#131E32', searchText: '#F0F4F8', searchPlaceholder: '#64748B',
    sectionBg: '#0A1121',
    articleBg: '#0A1121', articleCard: '#131E32', articleText: '#F0F4F8', articleSub: '#9BA9C4',
    skeleton: '#131E32', skeletonHl: '#1E2D4A', shadow: 'rgba(0,0,0,0.6)',
  },
}

const ThemeContext = createContext(null)

// 把主题对象映射成 CSS 变量，挂到 :root，全站（含文章正文）自动响应
function applyTheme(theme) {
  const root = document.documentElement
  Object.entries(theme).forEach(([k, v]) => {
    if (k === 'id' || k === 'label') return
    root.style.setProperty(`--${k}`, v)
  })
  root.style.colorScheme = theme.id === 'dark' || theme.id === 'financeBlue' ? 'dark' : 'light'
}

export function ThemeProvider({ children }) {
  const [themeId, setThemeId] = useState(() => localStorage.getItem('theme_id') || 'light')

  useEffect(() => {
    applyTheme(THEMES[themeId] || THEMES.light)
    localStorage.setItem('theme_id', themeId)
  }, [themeId])

  return (
    <ThemeContext.Provider value={{ theme: THEMES[themeId], themeId, setThemeId, THEMES }}>
      {children}
    </ThemeContext.Provider>
  )
}

export const useTheme = () => useContext(ThemeContext)
