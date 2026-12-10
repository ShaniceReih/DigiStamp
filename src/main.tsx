import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './App.css'
import ConfiguredApp from './ConfiguredApp'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfiguredApp />
  </StrictMode>,
)
