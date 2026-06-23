import React, { useEffect, useState } from 'react'
import { useParams, useNavigate, Link, useLocation } from 'react-router-dom'
import { supabase } from '../supabase.js'

export default function IssuePage() {
  const { cwNum } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [sections, setSections] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [coverLoaded, setCoverLoaded] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setCoverLoaded(false)
    window.scrollTo({ top: 0 })

    // 缓存秒开
    try {
      const cached = localStorage.getItem(`issue_data_${cwNum}`)
      if (cached) {
        const { cachedIssue, cachedSections } = JSON.parse(cached)
        setMeta(cachedIssue)
        setSections(cachedSections)
        setLoading(false)
      }
    } catch {}

    async function run() {
      const [issueRes, articlesRes] = await Promise.all([
        supabase.from('issues').select('cover_image, publish_date, issue_num, title').eq('cw_num', cwNum).single(),
        supabase
          .from('articles')
          .select('article_id, title, summary, section_name, section_order, article_order')
          .eq('cw_num', cwNum)
          .neq('status', 'no_link')
          .order('section_order', { ascending: true })
          .order('article_order', { ascending: true }),
      ])
      if (cancelled) return
      let newMeta = meta
      let newSections = sections
      if (issueRes.data) { newMeta = issueRes.data; setMeta(newMeta) }
      if (articlesRes.data) {
        const grouped = articlesRes.data.reduce((acc, cur) => {
          const sec = cur.section_name || '其他'
          ;(acc[sec] = acc[sec] || []).push(cur)
          return acc
        }, {})
        newSections = Object.keys(grouped).map((k) => ({ title: k, data: grouped[k] }))
        setSections(newSections)
      }
      if (newSections.length > 0) {
        try {
          localStorage.setItem(`issue_data_${cwNum}`, JSON.stringify({ cachedIssue: newMeta, cachedSections: newSections }))
        } catch {}
      }
      setLoading(false)
    }
    run()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cwNum])

  if (loading && sections.length === 0) {
    return <main className="page"><div className="spinner" /></main>
  }

  const headerTitle = location.state?.title || meta?.title

  return (
    <main className="page">
      <button className="back-link" onClick={() => navigate(-1)}>← 返回</button>
      <div className="issue-detail">
        <aside className="issue-cover-col">
          {meta?.cover_image && (
            <div className="big-cover">
              {!coverLoaded && <div className="skeleton-fill" style={{ position: 'absolute', inset: 0 }} />}
              <img
                src={meta.cover_image}
                alt={headerTitle || '封面'}
                onLoad={() => setCoverLoaded(true)}
                style={{ opacity: coverLoaded ? 1 : 0, transition: 'opacity 0.4s' }}
              />
            </div>
          )}
          {meta && <div className="meta-issue">第 {meta.issue_num} 期</div>}
          {meta && <div className="meta-date">{meta.publish_date}</div>}
        </aside>

        <section>
          {headerTitle && <h2 style={{ marginTop: 0, fontSize: 24, fontWeight: 800 }}>{headerTitle}</h2>}
          {sections.map((sec) => (
            <div key={sec.title} className="toc-section">
              <div className="toc-head">
                <h3>{sec.title}</h3>
                <span className="count">{sec.data.length} 篇</span>
              </div>
              {sec.data.map((a) => (
                <Link key={a.article_id} to={`/article/${a.article_id}`} className="toc-item">
                  <div className="t-title">{a.title}</div>
                  {a.summary && <div className="t-summary">{a.summary}</div>}
                </Link>
              ))}
            </div>
          ))}
        </section>
      </div>
    </main>
  )
}
