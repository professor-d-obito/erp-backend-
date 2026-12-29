import React from 'react'
import { createRoot } from 'react-dom/client'
import AdminMobileApp from './AdminMobileApp'
import './index.css'

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AdminMobileApp />
  </React.StrictMode>
)
