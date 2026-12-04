/**
 * The issuer's sign-in page, drawn by the site at its own address.
 *
 * The issuer draws no page of its own: it says which page is to be shown and what is on it,
 * and the site draws it. The handle of the interaction is in the address's fragment, so that
 * no server's log has it. The issuer's client (@platform/auth/client) asks for the state of
 * the page and sends the answer back.
 */
import { answer, page } from '@platform/auth/client'
import type { PageState } from '@platform/auth/pages'
import { loadConfig, type RuntimeConfig } from '@platform/core/config'
import { useEffect, useState, type FormEvent } from 'react'

/** The handle of the interaction: the issuer put it in the address's fragment. */
const handle = () => new URLSearchParams(location.hash.replace(/^#/, '')).get('i')

export function SignIn() {
  const [config, setConfig] = useState<RuntimeConfig | null>(null)
  const [state, setState] = useState<PageState | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // The state of the page: what the issuer says is on it.
  useEffect(() => {
    let ended = false
    const ask = async () => {
      try {
        const config = await loadConfig()
        const id = handle()
        if (!id) throw new Error('This sign-in has no interaction to show.')
        const shown = await page(config, id)
        if (!shown) throw new Error('This sign-in has expired. Start again.')
        if (ended) return
        setConfig(config)
        setState(shown)
        if (shown.page === 'password' && shown.invalid)
          setMessage('The email or password did not match.')
      } catch (error) {
        if (!ended) setMessage(error instanceof Error ? error.message : String(error))
      }
    }
    void ask()
    return () => {
      ended = true
    }
  }, [])

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const id = handle()
    if (!config || !id || state?.page !== 'password') return
    const fields = new FormData(event.currentTarget as HTMLFormElement)
    setBusy(true)
    try {
      const reply = await answer(config, id, {
        login: `${fields.get('login') ?? ''}`,
        password: `${fields.get('password') ?? ''}`,
      })
      if (reply.ok && reply.redirect) {
        location.assign(reply.redirect)
        return
      }
      // What was typed did not match. The issuer says so in the state of the page.
      setMessage('The email or password did not match.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main>
      <h1>Sign in</h1>
      {message ? <p role="alert">{message}</p> : null}
      {!state ? null : state.page !== 'password' ? (
        <p>{state.page === 'error' ? state.message : `No ${state.page} page is drawn here.`}</p>
      ) : (
        <form onSubmit={onSubmit}>
          <label htmlFor="login">Email</label>
          <input id="login" name="login" type="email" defaultValue={state.username} required />
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" required />
          <button id="submit-login" type="submit" disabled={busy}>
            Sign in
          </button>
        </form>
      )}
    </main>
  )
}
