/**
 * The sign-in page's entry point: it mounts the issuer's page, in the site's own look.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../style.css'
import { SignIn } from './sign-in.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SignIn />
  </StrictMode>
)
