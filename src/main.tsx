import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { initDefaultStudioPersistence } from './agents/studio-persistence.ts'
import App from './App.tsx'

initDefaultStudioPersistence()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
