import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import '@mantine/core/styles.css'
// The theme's variables, written by the build from the platform's theme and the site's.
import 'virtual:platform-theme.css'
import '../theme.css'
import type { PageState } from '@platform/auth/pages'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import words from 'virtual:platform-sign-in'
import siteTheme from 'virtual:platform-theme'
import { ThemeProvider } from '../ui/ThemeProvider.tsx'
import { SignInPages } from './Pages.tsx'

/**
 * The issuer's sign-in pages, built by the site beside the interface (`buildSignIn` in
 * vite.ts) and served by the issuer, which writes the page's state into the document.
 */
const state = document.getElementById('sign-in-state')?.textContent
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider theme={siteTheme}>
      <SignInPages state={state ? (JSON.parse(state) as PageState) : null} words={words ?? {}} />
    </ThemeProvider>
  </StrictMode>
)
