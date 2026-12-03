import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import '@mantine/core/styles.css'
// The theme's variables, written by the build from the platform's theme and the site's.
import 'virtual:platform-theme.css'
import '../theme.css'
import type { PageState } from '@platform/auth/pages'
import { StrictMode, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import words from 'virtual:platform-sign-in'
import siteTheme from 'virtual:platform-theme'
import { loadConfig, type RuntimeConfig } from '../config.ts'
import { ThemeProvider } from '../ui/ThemeProvider.tsx'
import { SignInPages } from './Pages.tsx'

/**
 * The issuer's sign-in page, as the site serves it: a document of its own, at the site's
 * address, with nothing of the interface's on it but what it draws with.
 *
 * The issuer says which page is to be shown and what is on it (`PageState`,
 * packages/auth/src/pages/index.ts), and this draws it. The handle of the interaction is in
 * the address's fragment, so that no server's log has it; the state is asked of the issuer
 * for, and the answer is sent back to it.
 */
function SignIn() {
  const [config, setConfig] = useState<RuntimeConfig | null>(null)
  const [state, setState] = useState<PageState | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  // The state of the page: what the issuer says is on it.
  const load = useCallback(async () => {
    if (!config) return
    const handle = new URLSearchParams(location.hash.replace(/^#/, '')).get('i')
    if (!handle) {
      setState(null)
      return
    }
    const response = await fetch(`${config.issuer}/interaction/${handle}`, { cache: 'no-store' })
    setMessage(null)
    if (!response.ok) {
      // The sign-in is gone: the page says so, in the interface's look.
      setState({
        page: 'error',
        status: 404,
        title: 'Not Found',
        message: 'This sign-in has expired. Start again.',
        extra: {},
      })
      return
    }
    setState((await response.json()) as PageState)
  }, [config])

  useEffect(() => {
    void loadConfig().then(setConfig)
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    // The issuer sends the browser from one page to another with the fragment alone, which
    // is the same document: the page is asked of the issuer again.
    const changed = () => void load()
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [load])

  /** The answer to the page: what the person typed, sent to the issuer. */
  const answer = useCallback(
    async (fields: Record<string, string>) => {
      const action = state && 'action' in state ? state.action : ''
      if (!action) return
      let result: { ok: boolean; redirect?: string; message?: string }
      try {
        const response = await fetch(action, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(fields),
        })
        result = (await response.json()) as typeof result
      } catch {
        setMessage('The issuer could not be reached. Try again.')
        return
      }
      if (result.ok && result.redirect) {
        location.assign(result.redirect)
        return
      }
      // What was typed did not match: the page is asked of the issuer again, and it says so.
      await load()
      setMessage(result.message ?? null)
    },
    [load, state]
  )

  return (
    <StrictMode>
      <ThemeProvider theme={siteTheme}>
        <SignInPages state={state} words={words ?? {}} answer={answer} message={message} />
      </ThemeProvider>
    </StrictMode>
  )
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<SignIn />)
