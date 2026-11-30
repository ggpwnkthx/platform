import { Alert, Button, Card, Center, Stack, Text, Title } from '@mantine/core'
import { describe } from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { startInPage } from 'virtual:platform-site'
import { session, signInAs } from '../session/session.ts'

/**
 * The sign-in. A published site sends the reader to the issuer; the dev mode offers the
 * people PostgreSQL would let sign in, and becomes the one chosen.
 */
export function SignIn() {
  const [problem, setProblem] = useState<string | null>(null)
  const people = useQuery({
    queryKey: ['people'],
    queryFn: () => startInPage?.people() ?? Promise.resolve([]),
  })
  const go = (role: string) =>
    signInAs(role).catch((error: unknown) => setProblem(describe(error).title))
  return (
    <Center mih="100vh" component="main">
      <Card withBorder w={480} padding="xl">
        <Stack>
          <Title order={1} size="h2">
            Sign in
          </Title>
          {(problem ?? session.notice()) && (
            <Alert color={problem ? 'red' : 'gray'} role="status">
              {problem ?? session.notice()}
            </Alert>
          )}
          {startInPage ? (
            (people.data ?? []).map((person) => (
              <Button
                key={person.role}
                variant="default"
                justify="space-between"
                onClick={() => void go(person.role)}
                rightSection={
                  <Text size="xs" c="dimmed">
                    {person.note}
                  </Text>
                }
              >
                {person.role}
              </Button>
            ))
          ) : (
            <Button onClick={() => void go('')}>Sign in with your organization</Button>
          )}
        </Stack>
      </Card>
    </Center>
  )
}
