import React, { useEffect, useState, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../api.js'

const PAGE_SIZE = 18
const YEARS = ['全部', '2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018', '2017', '2016', '2015', '2014']

function IssueCard({ item, isNewest }) {
  const [loaded, setLoaded] = useState(false)
  return (
    <Link to={`/issue/${item.cw_num}`} className="issue-card" state={{ title: item.title }}>
      <div className="issue-cover-wrap">
        {!loaded && <div className="skeleton-fill" />}
        <img
          src={item.cover_image}
          alt={item.title || `第${item.issue_num}期`}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          style={{ opacity: loaded ? 1 : 0, transition: 'opacity 0.4s' }}
        />
        {isNewest && <span className="new-badge">最新</span>}
      </div>
      <div className="issue-date">{item.publish_date}　第{item.issue_num}期</div>
    </Link>
  )
}

export default function HomePage() {
  const [issues, setIssues] = useState([])
  const [loading, setLoading] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [year, setYear] = useState('全部')
  const pageRef = useRef(0)
  const loadingRef = useRef(false)
  const reqIdRef = useRef(0)
  const api = useApi()

  const fetchIssues = useCallback(async (pageIndex, yr, reqId) => {
    if (loadingRef.current) return
    loadingRef.current = true
    setLoading(true)
    const qs = new URLSearchParams({ page: String(pageIndex), page_size: String(PAGE_SIZE) })
    if (yr !== '全部') qs.set('year', yr)
    let data = null
    try {
      const res = await api(`/api/issues?${qs.toString()}`)
      data = res.items
    } catch {
      data = null
    }
    // 年份切换后到达的旧请求结果直接丢弃
    if (reqId !== reqIdRef.current) { loadingRef.current = false; setLoading(false); return }
    if (data) {
      setIssues((prev) => (pageIndex === 0 ? data : [...prev, ...data]))
      setHasMore(data.length === PAGE_SIZE)
      if (pageIndex === 0) {
        try { localStorage.setItem(`issues_${yr}`, JSON.stringify(data)) } catch {}
      }
    }
    loadingRef.current = false
    setLoading(false)
  }, [api])

  useEffect(() => {
    reqIdRef.current++
    const reqId = reqIdRef.current
    loadingRef.current = false
    pageRef.current = 0
    setHasMore(true)
    window.scrollTo({ top: 0 })
    // 先用缓存秒开
    try {
      const cached = localStorage.getItem(`issues_${year}`)
      if (cached) setIssues(JSON.parse(cached))
      else setIssues([])
    } catch { setIssues([]) }
    fetchIssues(0, year, reqId)
  }, [year, fetchIssues])

  const loadMore = () => {
    if (!loadingRef.current && hasMore) {
      pageRef.current += 1
      fetchIssues(pageRef.current, year, reqIdRef.current)
    }
  }

  // 滚动到底部自动加载（加节流 + 必须真的能滚动，避免内容不足一屏时疯狂请求）
  useEffect(() => {
    let lastRun = 0
    const onScroll = () => {
      if (loadingRef.current || !hasMore) return
      if (document.body.offsetHeight <= window.innerHeight + 200) return
      const now = Date.now()
      if (now - lastRun < 600) return
      if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 400) {
        lastRun = now
        loadMore()
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  })

  return (
    <main className="page">
      <div className="year-tabs">
        {YEARS.map((y) => (
          <button key={y} className={year === y ? 'active' : ''} onClick={() => setYear(y)}>{y}</button>
        ))}
      </div>

      <div className="issue-grid">
        {issues.map((item, i) => (
          <IssueCard key={item.cw_num} item={item} isNewest={i === 0 && year === '全部'} />
        ))}
      </div>

      <div className="load-more-zone">
        {loading ? (
          <div className="spinner" />
        ) : hasMore ? (
          issues.length > 0 && <button className="btn-load" onClick={loadMore}>加载更多</button>
        ) : (
          issues.length > 0 && <span className="no-more">— 已加载全部 —</span>
        )}
      </div>
    </main>
  )
}
