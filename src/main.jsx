// src/main.jsx (or entry file)
import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'

// global safety: show clearer stack and convert stray wss->https warnings
if (typeof window !== 'undefined') {
  window.addEventListener('error', (ev) => {
    try {
      console.warn('GLOBAL ERROR captured:', ev.error?.message || ev.message, ev.error?.stack || '')
    } catch (e) {}
  })
  window.addEventListener('unhandledrejection', (ev) => {
    try {
      console.warn('GLOBAL UNHANDLED REJECTION:', ev.reason?.message || ev.reason, ev.reason?.stack || '')
    } catch (e) {}
  })
}

// mount app
const root = createRoot(document.getElementById('root'))
root.render(<App />)
