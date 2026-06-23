import React from 'react'
import { Routes, Route } from 'react-router-dom'
import Header from './components/Header.jsx'
import HomePage from './pages/HomePage.jsx'
import SearchPage from './pages/SearchPage.jsx'
import IssuePage from './pages/IssuePage.jsx'
import ArticlePage from './pages/ArticlePage.jsx'
import { SignInCallback } from './logto.jsx'

export default function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/issue/:cwNum" element={<IssuePage />} />
        <Route path="/article/:articleId" element={<ArticlePage />} />
        <Route path="/callback" element={<SignInCallback />} />
      </Routes>
      <footer className="footer">
        财新周刊网页版 · 共 815 期 · 约 28,000 篇深度报道<br />
        数据来源于公开抓取，仅供学习研究 · 复刻自 caixin-app 移动端
      </footer>
    </>
  )
}
