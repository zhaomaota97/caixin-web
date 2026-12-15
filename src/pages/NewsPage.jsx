import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../api.js'

const PAGE_SIZE = 20
const FALLBACK_CHANNELS = [
  '金融', '政经', '经济', '公司', '世界', '观点', '宏观',
  '科技', '地产', '汽车', '消费', '能源', '健康', '环科', '民生', '数字说',
]
const ALL = '全部'

/** publish_date → 今天 / 昨天 / 12月14日 */
function groupLabel(publishDate) {
  if (!publishDate) return '更早'
  const pad = (n) => String(n).padStart(2, '0')
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const now = new Date()
  const y = new Date(now)
  y.setDate(y.getDate() - 1)
  if (publishDate === key(now)) return '今天'
  if (publishDate === key(y)) return '昨天'
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(publishDate)
  if (!m) return publishDate
  return Number(m[1]) === now.getFullYear()
    ? `${Number(m[2])}月${Number(m[3])}日`
    : `${m[1]}年${Number(m[2])}月${Number(m[3])}日`
}

function NewsRow({ item }) {
  const [loaded, setLoaded] = useState(false)
  return (
    <Link to={`/news/${item.id}`} className="news-row">
      <div className="news-row-main">
        <h3 className="news-title">{item.title}</h3>
        {item.summary ? <p className="news-summary">{item.summary}</p> : null}
        <div className="news-meta">
          {item.source ? <span className="news-chip">{item.source}</span> : null}
          {item.author ? <span className="news-author">{item.author}</span> : null}
        </div>
      </div>
      {item.cover_image ? (
        <div className="news-thumb">
          {!loaded && <div className="skeleton-fill" />}
          <img
            src={item.cover_image}
            alt=""
            loading="lazy"
            onLoad={() => setLoaded(true)}
            style={{ opacity: loaded ? 1 : 0, transition: 'opacity .3s' }}
          />
        </div>
      ) : null}
    </Link>
  )
}

export default function NewsPage() {
  const [channels, setChannels] = useState([ALL, ...FALLBACK_CHANNELS])
  const [channel, setChannel] = useState(ALL)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const pageRef = useRef(0)
  const loadingRef = useRef(false)
  const reqIdRef = useRef(0)
  const api = useApi()

  // 频道 tab
  useEffect(() => {
    let cancelled = false
    api('/api/news/channels')
      .then((data) => {
        if (cancelled) return
        const list = (data.items || []).map((x) => x.source).filter(Boolean)
        if (list.length) {
          const rank = (n) => {
            const i = FALLBACK_CHANNELS.indexOf(n)
            return i === -1 ? FALLBACK_CHANNELS.length + 1 : i
          }
          setChannels([ALL, ...[...list].sort((a, b) => rank(a) - rank(b))])
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [api])

  const fetchPage = useCallback(
    async (pageIndex, chan, reqId) => {
      if (loadingRef.current) return
      loadingRef.current = true
      setLoading(true)
      const qs = new URLSearchParams({ page: String(pageIndex), page_size: String(PAGE_SIZE) })
      if (chan !== ALL) qs.set('channel', chan)
      let data = null
      try {
        const res = await api(`/api/news?${qs.toString()}`)
        data = res.items
      } catch {
        data = null
      }
      if (reqId !== reqIdRef.current) {
        loadingRef.current = false
        setLoading(false)
        return
      }
      if (data) {
        setItems((prev) => (pageIndex === 0 ? data : [...prev, ...data]))
        setHasMore(data.length === PAGE_SIZE)
      }
      loadingRef.current = false
      setLoading(false)
    },
    [api],
  )

  useEffect(() => {
    reqIdRef.current++
    const reqId = reqIdRef.current
    loadingRef.current = false
    pageRef.current = 0
    setHasMore(true)
    setItems([])
    window.scrollTo({ top: 0 })
    fetchPage(0, channel, reqId)
  }, [channel, fetchPage])

  const loadMore = () => {
    if (!loadingRef.current && hasMore) {
      pageRef.current += 1
      fetchPage(pageRef.current, channel, reqIdRef.current)
    }
  }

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

  // 日期分组
  const groups = []
  let lastLabel = null
  for (const item of items) {
    const label = groupLabel(item.publish_date)
    if (label !== lastLabel) {
      groups.push({ type: 'header', label, key: `h_${label}` })
      lastLabel = label
    }
    groups.push({ type: 'item', item, key: `n_${item.id}` })
  }

  return (
    <main className="page">
      <div className="year-tabs">
        {channels.map((c) => (
          <button key={c} className={channel === c ? 'active' : ''} onClick={() => setChannel(c)}>
            {c}
          </button>
        ))}
      </div>

      <div className="news-list">
        {groups.map((g) =>
          g.type === 'header' ? (
            <div className="news-date-head" key={g.key}>
              <span>{g.label}</span>
              <i />
            </div>
          ) : (
            <NewsRow key={g.key} item={g.item} />
          ),
        )}
        {!loading && !items.length ? <div className="center-state">暂无新闻数据</div> : null}
      </div>

      <div className="load-more-zone">
        {loading ? (
          <div className="spinner" />
        ) : hasMore ? (
          items.length > 0 && (
            <button className="btn-load" onClick={loadMore}>
              加载更多
            </button>
          )
        ) : (
          items.length > 0 && <span className="no-more">— 已加载全部 —</span>
        )}
      </div>
    </main>
  )
}
