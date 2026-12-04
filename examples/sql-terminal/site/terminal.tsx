/**
 * The terminal: a statement, and the answer PostgreSQL gave.
 *
 * The two packages are used through their clients: `@platform/auth/client` is the client of
 * the issuer, and `@platform/relay/client` is the client of the relay. What is left here is
 * the site: the sign-in it keeps, and the statement it runs.
 */
import { open, type Session } from '@platform/relay/client'
import { loadConfig, type RuntimeConfig } from '@platform/core/config'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { forget, signedInHere, type SignIn } from './sign-in.ts'

/** What the page shows: the sign-in is being made, it has failed, or the person is in. */
type View =
  | { status: 'starting' }
  | { status: 'failed'; message: string }
  | { status: 'signed in'; config: RuntimeConfig; signIn: SignIn }

export function Terminal() {
  const [view, setView] = useState<View>({ status: 'starting' })
  const [statement, setStatement] = useState('SELECT current_user, current_database()')
  const [answer, setAnswer] = useState('')
  const [running, setRunning] = useState(false)
  /** The session, while it is open. The relay ends it after a while, and the next Run opens another. */
  const session = useRef<Session | undefined>(undefined)

  // The sign-in happens once: the page may leave for the issuer, and then it is gone.
  const begun = useRef(false)
  useEffect(() => {
    if (begun.current) return
    begun.current = true
    const begin = async () => {
      try {
        const config = await loadConfig()
        const signIn = await signedInHere(config)
        setView({ status: 'signed in', config, signIn })
      } catch (error) {
        setView({
          status: 'failed',
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
    void begin()
  }, [])

  const onRun = async (event: FormEvent) => {
    event.preventDefault()
    if (view.status !== 'signed in') return
    setRunning(true)
    try {
      // One session through the relay, as the role the token names.
      if (!session.current) {
        const client = await open({
          relay: view.config.relay,
          database: view.config.database,
          role: view.signIn.role,
          token: view.signIn.token,
          statementTimeoutMs: view.config.statementTimeoutMs,
        })
        // A session the relay ends is not an error the reader has to read: the next Run
        // opens another, with the same token.
        client.on('error', () => {
          session.current = undefined
        })
        session.current = client
      }
      // A script of several statements is answered once for each.
      const answers = [await session.current.query(statement)].flat()
      setAnswer(answers.map((result) => JSON.stringify(result.rows, null, 2)).join('\n'))
    } catch (error) {
      setAnswer(`ERROR: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setRunning(false)
    }
  }

  return (
    <main>
      <h1>SQL terminal</h1>
      {view.status === 'starting' ? <p>Signing in…</p> : null}
      {view.status === 'failed' ? <p role="alert">{view.message}</p> : null}
      {view.status === 'signed in' ? (
        <>
          <p>
            Signed in as <strong>{view.signIn.role}</strong>.
          </p>
          <form onSubmit={onRun}>
            <label htmlFor="statement">Statement</label>
            <textarea
              id="statement"
              name="statement"
              rows={8}
              value={statement}
              spellCheck={false}
              onChange={(event) => setStatement(event.target.value)}
            />
            <button type="submit" disabled={running}>
              Run
            </button>
          </form>
          <pre>{answer}</pre>
          <button
            type="button"
            onClick={() => {
              forget()
              location.assign('/')
            }}
          >
            Sign in again
          </button>
        </>
      ) : null}
    </main>
  )
}
