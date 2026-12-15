import { useCallback, useEffect, useRef } from 'react'

/**
 * 滚动到底部自动加载（无按钮），用于看财新周刊 / 新闻列表。
 *
 * 做法：
 *  - 列表末尾放一个 1px 的 sentinel，用 IntersectionObserver 监听；
 *  - rootMargin 提前 1200px 触发，用户还没滚到底就开始加载，视觉上"永远有内容"；
 *  - 数据到达后再检查一次 sentinel 是否仍在视口内（首屏没填满时继续加载）；
 *  - 全程 passive 且不监听 scroll 回调，不会和滚动抢主线程，滚动顺滑。
 */
export function useAutoLoad({ hasMore, loading, onLoadMore, deps = [] }) {
  const sentinelRef = useRef(null)
  const stateRef = useRef({ hasMore, loading, onLoadMore })
  stateRef.current = { hasMore, loading, onLoadMore }

  const maybeLoad = useCallback(() => {
    const { hasMore: more, loading: busy, onLoadMore: fn } = stateRef.current
    if (more && !busy) fn()
  }, [])

  useEffect(() => {
    const el = sentinelRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return undefined
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) maybeLoad()
      },
      { root: null, rootMargin: '1200px 0px', threshold: 0 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [maybeLoad])

  // 内容变化后：若 sentinel 仍在（视口内或提前区内），继续加载直到填满
  const checkFill = useCallback(() => {
    const el = sentinelRef.current
    if (!el) return
    const { hasMore: more, loading: busy } = stateRef.current
    if (!more || busy) return
    const rect = el.getBoundingClientRect()
    if (rect.top < window.innerHeight + 1200) maybeLoad()
  }, [maybeLoad])

  useEffect(() => {
    const id = setTimeout(checkFill, 60)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, ...deps])

  return sentinelRef
}
