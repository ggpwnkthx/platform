import { Alert, Button, Card, Center, Group, Stack, Title } from '@mantine/core'
import { describe } from '@platform/core'
import { useState } from 'react'
import { startInPage } from 'virtual:platform-site'
import { session, signInAs, useWaiting } from '../session/session.ts'
import { ColorSchemeToggle } from '../ui/ColorScheme.tsx'
import { Waiting } from '../ui/Page.tsx'
import { BrandMark } from '../ui/ThemeProvider.tsx'

/**
 * The sign-in. A published site sends the reader to the issuer; the dev mode offers the
 * people PostgreSQL would let sign in (`packages/ui/dev`), and becomes the one chosen.
 */
export function SignIn() {
  const Choose = startInPage?.Choose
  const waiting = useWaiting()
  const [problem, setProblem] = useState<string | null>(null)
  const go = (role: string) =>
    signInAs(role).catch((error: unknown) => setProblem(describe(error).title))
  return (
    <Center mih="100vh" component="main">
      <Card withBorder w={480} padding="xl">
        <Stack>
          <Group justify="space-between" wrap="nowrap">
            <BrandMark size="lg" />
            <ColorSchemeToggle />
          </Group>
          <Title order={1} size="h2">
            Sign in
          </Title>
          {/* While the dev mode's PostgreSQL starts, and while the person chosen is signed
              in, the page says what it is doing, where the people will be. */}
          {waiting ? (
            <Waiting words={waiting} />
          ) : (
            <>
              {(problem ?? session.notice()) && (
                <Alert color={problem ? 'red' : 'gray'} role="status">
                  {problem ?? session.notice()}
                </Alert>
              )}
              {Choose ? (
                <Choose onChoose={(role) => void go(role)} />
              ) : (
                <Button onClick={() => void go('')}>Sign in with your organization</Button>
              )}
            </>
          )}
        </Stack>
      </Card>
    </Center>
  )
}
