import React from 'react'
import { createRoot } from 'react-dom/client'
import './styles/theme.css'
import './styles/app.css'
import App from './App'

// Apply persisted theme before first paint to avoid a flash.
const saved = localStorage.getItem('solocloud-theme')
if (saved === 'light' || saved === 'dark') {
  document.documentElement.dataset.theme = saved
} else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
  document.documentElement.dataset.theme = 'dark'
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
