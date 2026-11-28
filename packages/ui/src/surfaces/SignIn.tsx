import { useEffect, useState } from 'react'
import { startInPage } from 'virtual:platform-site'
import { Button } from '../kit/controls.tsx'
import { Inline } from '../kit/inline.tsx'
import { Page } from '../kit/Page.tsx'
import { Note, Stack } from '../kit/text.tsx'
import { session, signInAs } from '../session/session.ts'

/**
 * The sign-in: one PostgreSQL login, in the reader's own name. In the dev mode the page
 * offers the people of the example; elsewhere the issuer does, and the token comes back
 * with the page.
 */
export function SignIn() {
  const [said, setSaid] = useState<string | null>(null)
  const [people, setPeople] = useState<{ role: string }[]>([])
  useEffect(() => {
    if (!startInPage) return
    void startInPage.people().then((found) => setPeople(found))
  }, [])
  return (
    <Page title="Platform Studio">
      <Stack>
        {session.notice() ? <Note>{session.notice()}</Note> : null}
        {people.length ? (
          <Inline>
            {people.map((person) => (
              <Button
                key={person.role}
                onClick={() =>
                  signInAs(person.role).catch((error: Error) => setSaid(error.message))
                }
              >
                {person.role}
              </Button>
            ))}
          </Inline>
        ) : (
          <Button onClick={() => signInAs('').catch((error: Error) => setSaid(error.message))}>
            Sign in
          </Button>
        )}
        {said ? <Note>{said}</Note> : null}
      </Stack>
    </Page>
  )
}
