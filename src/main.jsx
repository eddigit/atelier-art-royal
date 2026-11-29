import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { installErrorReporter } from '@/lib/errorReporter'

installErrorReporter()

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)
