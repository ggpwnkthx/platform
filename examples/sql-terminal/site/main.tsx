/**
 * The site's entry point: it mounts the terminal.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { Terminal } from './terminal.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Terminal />
  </StrictMode>
)
