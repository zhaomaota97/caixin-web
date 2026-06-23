import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { ThemeProvider } from './ThemeContext.jsx'
import { LogtoProvider, logtoConfig } from './logto.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <LogtoProvider config={logtoConfig}>
          <App />
        </LogtoProvider>
      </BrowserRouter>
    </ThemeProvider>
  </React.StrictMode>,
)
