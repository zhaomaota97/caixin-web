import React from 'react'

// 把命中的关键词包裹成 <mark>，与移动端高亮逻辑一致
export default function Highlight({ text, keyword, clamp }) {
  if (!text) return null
  if (!keyword) return <span style={clampStyle(clamp)}>{text}</span>
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'))
  const kw = keyword.toLowerCase()
  return (
    <span style={clampStyle(clamp)}>
      {parts.map((part, i) =>
        part.toLowerCase() === kw ? <mark key={i} className="hl">{part}</mark> : part
      )}
    </span>
  )
}

function clampStyle(clamp) {
  if (!clamp) return undefined
  return {
    display: '-webkit-box',
    WebkitLineClamp: clamp,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  }
}
