import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import '@mantine/core/styles.css'
// The theme's variables, written by the build from the platform's theme and the site's.
import 'virtual:platform-theme.css'
import '../theme.css'
import { answer, page } from '@platform/auth/client'
import type { PageState } from '@platform/auth/pages'
import { StrictMode, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import words from 'virtual:platform-sign-in'
import siteTheme from 'virtual:platform-theme'
import { loadConfig, type RuntimeConfig } from '@platform/core/config'
import { ThemeProvider } from '../ui/ThemeProvider.tsx'
import { SignInPages } from './Pages.tsx'

/**
 * The issuer's sign-in page, as the site serves it: a document of its own, at the site's
 * address, with nothing of the interface's on it but what it draws with.
 *
 * The issuer says which page is to be shown and what is on it (`PageState`,
 * packages/auth/src/pages/index.ts), and this draws it. The handle of the interaction is in
 * the address's fragment, so that no server's log has it; the state is asked of the issuer
 * for (`@platform/auth/client`), and the answer is sent back to it.
 */
/** The handle of the interaction: the issuer put it in the address's fragment. */
const handle = () => new URLSearchParams(location.hash.replace(/^#/, '')).get('i')

function SignIn() {
  const [config, setConfig] = useState<RuntimeConfig | null>(null)
  const [state, setState] = useState<PageState | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  // The state of the page: what the issuer says is on it.
  const load = useCallback(async () => {
    if (!config) return
    const id = handle()
    if (!id) {
      setState(null)
      return
    }
    setMessage(null)
    let shown: PageState | null
    try {
      shown = await page(config, id)
    } catch (error) {
      // The issuer could not be reached: the page says so, in the interface's look.
      setState({
        page: 'error',
        status: 502,
        title: 'Bad Gateway',
        message: error instanceof Error ? error.message : 'The issuer could not be reached.',
        extra: {},
      })
      return
    }
    if (!shown) {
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
    setState(shown)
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
  const onAnswer = useCallback(
    async (fields: Record<string, string>) => {
      const id = handle()
      if (!config || !id) return
      let result: Awaited<ReturnType<typeof answer>>
      try {
        result = await answer(config, id, fields)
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
    [load, config]
  )

  return (
    <StrictMode>
      <ThemeProvider theme={siteTheme}>
        <SignInPages state={state} words={words ?? {}} answer={onAnswer} message={message} />
      </ThemeProvider>
    </StrictMode>
  )
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<SignIn />)
