import React, { useEffect, useState, useRef, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase.js'
import Highlight from '../components/Highlight.jsx'

const SEARCH_PAGE = 20

function loadHistory() {
  try { return JSON.parse(localStorage.getItem('search_history') || '[]') } catch { return [] }
}

export default function SearchPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const query = (params.get('q') || '').trim()

  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [history, setHistory] = useState(loadHistory)
  const offsetRef = useRef(0)
  const loadingRef = useRef(false)
  const cacheRef = useRef(new Map())
  const reqIdRef = useRef(0)

  const doSearch = useCallback(async (q, offset, reqId) => {
    if (!q) return
    if (loadingRef.current) return
    if (offset === 0) {
      const cached = cacheRef.current.get(q.toLowerCase())
      if (cached) {
        setResults(cached.results)
        setHasMore(cached.hasMore)
        offsetRef.current = cached.nextOffset
        return
      }
    }
    loadingRef.current = true
    setSearching(true)
    try {
      const filter = `title.ilike.%${q}%,subtitle.ilike.%${q}%,summary.ilike.%${q}%,author.ilike.%${q}%`
      const { data, error } = await supabase
        .from('articles')
        .select('article_id, title, subtitle, summary, author, cw_num')
        .or(filter)
        .in('status', ['ok', 'pending'])
        .order('cw_num', { ascending: false })
        .range(offset, offset + SEARCH_PAGE - 1)
      if (reqId !== reqIdRef.current) return
      if (error) { console.error('[Search]', error.message); return }
      if (data) {
        setResults((prev) => {
          const merged = offset === 0 ? data : [...prev, ...data]
          const seen = new Set()
          return merged.filter((it) => (seen.has(it.article_id) ? false : (seen.add(it.article_id), true)))
        })
        const more = data.length === SEARCH_PAGE
        const nextOffset = offset + data.length
        setHasMore(more)
        offsetRef.current = nextOffset
        if (offset === 0) {
          cacheRef.current.set(q.toLowerCase(), { results: data, hasMore: more, nextOffset })
          if (cacheRef.current.size > 30) cacheRef.current.delete(cacheRef.current.keys().next().value)
          setHistory((prev) => {
            const next = [q, ...prev.filter((h) => h !== q)].slice(0, 20)
            try { localStorage.setItem('search_history', JSON.stringify(next)) } catch {}
            return next
          })
        }
      }
    } finally {
      loadingRef.current = false
      setSearching(false)
    }
  }, [])

  // query 变化 → 重新搜索
  useEffect(() => {
    reqIdRef.current++
    loadingRef.current = false
    offsetRef.current = 0
    if (!query) { setResults([]); setHasMore(false); return }
    setResults([])
    doSearch(query, 0, reqIdRef.current)
  }, [query, doSearch])

  // 滚动加载更多
  useEffect(() => {
    const onScroll = () => {
      if (loadingRef.current || !hasMore || !query) return
      if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 500) {
        doSearch(query, offsetRef.current, reqIdRef.current)
      }
    }
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  })

  const clearHistory = () => {
    setHistory([])
    try { localStorage.removeItem('search_history') } catch {}
  }

  return (
    <div className="search-overlay" style={{ position: 'static', minHeight: 'calc(100vh - 64px)' }}>
      <div className="search-overlay-inner">
        {!query ? (
          history.length > 0 ? (
            <>
              <div className="search-history-title">
                <span>最近搜索</span>
                <button onClick={clearHistory}>清空</button>
              </div>
              <div className="history-chip-row">
                {history.map((h) => (
                  <button key={h} className="history-chip" onClick={() => navigate(`/search?q=${encodeURIComponent(h)}`)}>
                    {h}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="center-state">输入关键词，检索 28,000 篇财新报道</div>
          )
        ) : (
          <>
            <div className="search-meta">
              {results.length > 0 ? (hasMore ? `已加载 ${results.length} 条` : `共 ${results.length} 条结果`) : ''}
            </div>
            {results.map((item) => (
              <div
                key={item.article_id}
                className="search-row"
                onClick={() => navigate(`/article/${item.article_id}`)}
              >
                <div className="s-title"><Highlight text={item.title} keyword={query} clamp={2} /></div>
                {item.subtitle && item.subtitle.toLowerCase().includes(query.toLowerCase()) && (
                  <div className="s-sub"><Highlight text={item.subtitle} keyword={query} clamp={1} /></div>
                )}
                {item.author && <div className="s-author">{item.author}</div>}
                {item.summary && <div className="s-summary"><Highlight text={item.summary} keyword={query} clamp={2} /></div>}
              </div>
            ))}
            {searching && <div className="spinner" />}
            {!searching && results.length === 0 && <div className="center-state">暂无结果</div>}
            {!searching && !hasMore && results.length > 0 && <div className="center-state no-more">— 已加载全部 —</div>}
          </>
        )}
      </div>
    </div>
  )
}
