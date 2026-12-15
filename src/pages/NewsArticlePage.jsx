import React, { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useApi } from '../api.js'
import { IconArrowLeft } from '../components/Icons.jsx'

/** 把正文里的图片做懒加载（新闻正文同样存在 // 协议相对地址） */
function processContent(el) {
  if (!el) return
  el.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') || ''
    if (src.startsWith('//')) img.src = 'https:' + src
    img.loading = 'lazy'
  })
}

export default function NewsArticlePage() {
  const { newsId } = useParams()
  const navigate = useNavigate()
  const api = useApi()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const contentRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    setData(null)
    setError('')
    api(`/api/news/${encodeURIComponent(newsId)}`)
      .then((d) => {
        if (!cancelled) setData(d)
      })
      .catch((e) => {
        if (!cancelled) setError(e.message || '加载失败')
      })
    return () => {
      cancelled = true
    }
  }, [api, newsId])

  useEffect(() => {
    processContent(contentRef.current)
  }, [data])

  if (error) {
    return (
      <main className="page">
        <div className="center-state">
          {error}
          <div style={{ marginTop: 16 }}>
            <button className="btn-load" onClick={() => navigate('/news')}>返回新闻列表</button>
          </div>
        </div>
      </main>
    )
  }

  if (!data) {
    return (
      <main className="page">
        <div className="center-state"><div className="spinner" /></div>
      </main>
    )
  }

  return (
    <div className="article-shell">
      <div className="article-wrap">
        <button className="article-back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/news'))}>
          <IconArrowLeft size={15} /> 返回
        </button>
        <h1 className="art-title">{data.title}</h1>
        <div className="art-meta">
          {data.source ? <span className="news-chip">{data.source}</span> : null}
          {data.author ? <span>{data.author}</span> : null}
          {data.publish_date ? <span className="art-date">{data.publish_date}</span> : null}
        </div>
        {data.summary ? <p className="art-summary">{data.summary}</p> : null}
        {data.content_html ? (
          <div
            className="article-content"
            ref={contentRef}
            dangerouslySetInnerHTML={{ __html: data.content_html }}
          />
        ) : (
          <div className="center-state" style={{ padding: '40px 0' }}>
            这篇新闻的正文还在抓取中，稍后再来看看。
          </div>
        )}
        {data.url ? (
          <p className="art-source">
            原文：<a href={data.url} target="_blank" rel="noreferrer noopener">财新网</a>
          </p>
        ) : null}
      </div>
    </div>
  )
}
