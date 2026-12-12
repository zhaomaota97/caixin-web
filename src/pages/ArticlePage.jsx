import React, { useEffect, useState, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useApi } from '../api.js'
import { IconArrowUp, IconArrowDown, IconArrowLeft, IconSearch } from '../components/Icons.jsx'

// —— 处理正文 DOM：插入首图 + 懒加载图片骨架（移植自移动端 WebView 脚本）——
function processArticleDom(content, leadImageHtml) {
  // 1) 插入首图
  try {
    if (leadImageHtml) {
      const paras = content.querySelectorAll('p:not(.aitt)')
      if (paras.length > 0) {
        const wrap = document.createElement('div')
        wrap.className = 'article_img_container'
        wrap.innerHTML = leadImageHtml
        wrap.querySelectorAll('img[data-src]').forEach((img) => {
          img.src = img.getAttribute('data-src'); img.removeAttribute('data-src')
        })
        wrap.querySelectorAll('img[src^="//"]').forEach((img) => {
          img.src = 'https:' + img.getAttribute('src')
        })
        wrap.querySelectorAll('dd').forEach((dd) => {
          const text = dd.textContent.trim()
          if (text) {
            const cap = document.createElement('div')
            cap.className = 'article_img_talk'; cap.textContent = text
            dd.parentNode.replaceChild(cap, dd)
          } else { dd.parentNode.removeChild(dd) }
        })
        paras[0].parentNode.insertBefore(wrap, paras[0].nextSibling)
      }
    } else {
      const introBG = content.querySelector('#intro img#introBG, #intro img')
      if (introBG) {
        let src = introBG.getAttribute('src') || ''
        if (src.startsWith('//')) src = 'https:' + src
        const paras = content.querySelectorAll('p:not(.aitt)')
        if (src && paras.length > 0) {
          const wrap = document.createElement('div')
          wrap.className = 'article_img_container'
          const img = document.createElement('img'); img.src = src
          wrap.appendChild(img)
          paras[0].parentNode.insertBefore(wrap, paras[0].nextSibling)
        }
      }
    }
  } catch {}

  // 2) 懒加载图片 + 骨架屏
  const setupImage = (img) => {
    if (img.classList.contains('img-loading') || img.classList.contains('loaded')) return
    img.classList.add('img-loading')
    const wrapper = document.createElement('div')
    wrapper.className = 'img-wrapper'
    img.parentNode.insertBefore(wrapper, img)
    wrapper.appendChild(img)
    const done = () => { img.classList.remove('img-loading'); img.classList.add('loaded'); wrapper.classList.add('loaded-wrapper') }
    img.onload = done
    img.onerror = () => { img.classList.remove('img-loading'); wrapper.style.display = 'none' }
    if (img.complete && img.naturalWidth > 0) done()
  }
  content.querySelectorAll('img[data-src]').forEach((img) => {
    img.src = img.getAttribute('data-src'); img.removeAttribute('data-src'); setupImage(img)
  })
  content.querySelectorAll('img[src^="//"]').forEach((img) => {
    img.src = 'https:' + img.getAttribute('src'); setupImage(img)
  })
  content.querySelectorAll('img:not(.img-loading):not(.loaded)').forEach(setupImage)

  // 3) 清理空图注
  content.querySelectorAll('.article_img_talk, .imageText').forEach((el) => {
    if (!el.textContent.trim()) el.parentNode.removeChild(el)
  })
}

export default function ArticlePage() {
  const { articleId } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const contentRef = useRef(null)
  const originalHtmlRef = useRef('')

  // 查找栏状态
  const [finding, setFinding] = useState(false)
  const [find, setFind] = useState('')
  const [matchTotal, setMatchTotal] = useState(0)
  const [matchIndex, setMatchIndex] = useState(0)
  const api = useApi()

  useEffect(() => {
    let cancelled = false
    setData(null)
    window.scrollTo({ top: 0 })
    try {
      const cached = localStorage.getItem(`article_data_${articleId}`)
      if (cached) setData(JSON.parse(cached))
    } catch {}
    async function run() {
      try {
        const row = await api(`/api/articles/${encodeURIComponent(articleId)}`)
        if (cancelled || !row) return
        setData(row)
        try { localStorage.setItem(`article_data_${articleId}`, JSON.stringify(row)) } catch {}
      } catch (error) {
        if (!cancelled) console.error('Fetch article failed:', error.message)
      }
    }
    run()
    return () => { cancelled = true }
  }, [articleId])

  // 正文渲染后处理 DOM
  useEffect(() => {
    if (!data || !contentRef.current) return
    contentRef.current.innerHTML = data.content_html || ''
    processArticleDom(contentRef.current, data.lead_image_html)
    originalHtmlRef.current = contentRef.current.innerHTML
    // 重置查找
    setFind(''); setMatchTotal(0); setMatchIndex(0)
  }, [data])

  // —— 文章内查找：高亮 + 跳转 ——
  const clearHighlights = useCallback(() => {
    if (contentRef.current && originalHtmlRef.current) {
      contentRef.current.innerHTML = originalHtmlRef.current
    }
  }, [])

  const scrollToMatch = useCallback((idx, total) => {
    const marks = contentRef.current?.querySelectorAll('mark.search-hl') || []
    marks.forEach((m) => { m.style.background = 'var(--brandLight)'; m.style.color = 'var(--text)' })
    const active = marks[idx]
    if (active) {
      active.style.background = 'var(--brand)'
      active.style.color = '#fff'
      active.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    setMatchIndex(total > 0 ? idx + 1 : 0)
  }, [])

  const runFind = useCallback((keyword) => {
    if (!contentRef.current) return
    clearHighlights()
    if (!keyword.trim()) { setMatchTotal(0); setMatchIndex(0); return }
    const content = contentRef.current
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT, null)
    const nodes = []
    while (walker.nextNode()) nodes.push(walker.currentNode)
    const regex = new RegExp('(' + keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi')
    for (let i = nodes.length - 1; i >= 0; i--) {
      const node = nodes[i]
      const pn = node.parentNode.nodeName
      if (pn === 'SCRIPT' || pn === 'STYLE') continue
      const text = node.nodeValue
      if (regex.test(text)) {
        const span = document.createElement('span')
        span.innerHTML = text.replace(
          regex,
          '<mark class="search-hl" style="background: var(--brandLight); color: var(--text);">$1</mark>'
        )
        node.parentNode.replaceChild(span, node)
      }
    }
    const marks = content.querySelectorAll('mark.search-hl')
    setMatchTotal(marks.length)
    if (marks.length > 0) scrollToMatch(0, marks.length)
    else setMatchIndex(0)
  }, [clearHighlights, scrollToMatch])

  const onFindChange = (e) => {
    const val = e.target.value
    setFind(val)
    runFind(val)
  }
  const nextMatch = () => {
    if (matchTotal === 0) return
    const idx = matchIndex % matchTotal // matchIndex 是 1-based 当前项
    scrollToMatch(idx, matchTotal)
  }
  const prevMatch = () => {
    if (matchTotal === 0) return
    const idx = (matchIndex - 2 + matchTotal) % matchTotal
    scrollToMatch(idx, matchTotal)
  }
  const closeFind = () => {
    setFinding(false); setFind(''); clearHighlights(); setMatchTotal(0); setMatchIndex(0)
  }

  if (!data) {
    return <div className="article-shell"><div className="spinner" /></div>
  }

  return (
    <div className="article-shell">
      {finding && (
        <div className="find-bar">
          <input
            value={find}
            onChange={onFindChange}
            placeholder="在文章内查找…"
            autoFocus
          />
          <span className="find-count">{matchTotal > 0 ? `${matchIndex} / ${matchTotal}` : '0 / 0'}</span>
          <button className="nav-btn" onClick={prevMatch} disabled={matchTotal === 0} aria-label="上一处"><IconArrowUp size={15} /></button>
          <button className="nav-btn" onClick={nextMatch} disabled={matchTotal === 0} aria-label="下一处"><IconArrowDown size={15} /></button>
          <button className="close-btn" onClick={closeFind} aria-label="关闭查找">×</button>
        </div>
      )}

      <article className="article-wrap">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button className="article-back" onClick={() => navigate(-1)}>
            <IconArrowLeft size={15} /> <span>返回</span>
          </button>
          <button className="article-back" onClick={() => setFinding((v) => !v)}>
            {finding ? '关闭查找' : (<><IconSearch size={15} /> <span>查找</span></>)}
          </button>
        </div>
        <h1 className="art-title">{data.title}</h1>
        {data.author && (
          <div className="art-meta"><span className="art-author">{data.author}</span></div>
        )}
        {data.summary && <div className="art-summary">{data.summary}</div>}
        <div ref={contentRef} className="article-content" />
      </article>
    </div>
  )
}
