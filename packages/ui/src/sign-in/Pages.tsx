import {
  Alert,
  Anchor,
  Box,
  Button,
  Card,
  Center,
  Group,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import type { Page, PageState } from '@platform/auth/pages'
import { KeyRound, Mail } from 'lucide-react'
import { type FormEvent, type ReactNode, useState } from 'react'
import { ColorSchemeToggle } from '../ui/ColorScheme.tsx'
import { BrandMark, useBrand } from '../ui/ThemeProvider.tsx'
import type { SignInWords } from './words.ts'

/**
 * The issuer's sign-in pages (packages/auth): the issuer says which page and what is on it
 * (`PageState`, src/pages/index.ts there), and these draw it in the interface's look, with the
 * site's words. The fields' names, and the ids e2e/compose.ts signs in by, are the contract:
 * the answers go to the issuer, which is the only one that reads them.
 */
export function SignInPages({
  state,
  words,
  answer,
  message,
}: {
  state: PageState | null
  words: SignInWords
  /** The answer to the page: what the person typed, sent to the issuer. */
  answer?: (fields: Record<string, string>) => Promise<void>
  /** What the issuer said about the last answer, when it refused it. */
  message?: string | null
}) {
  const { name } = useBrand()
  const page: Page = state ?? {
    page: 'error',
    status: 500,
    title: 'Internal Server Error',
    message: 'The issuer gave this page nothing to show.',
  }
  const extra = state?.extra ?? {}
  return (
    <Center mih="100vh" component="main" p="md">
      <Stack w="100%" maw={440}>
        <Card withBorder padding="xl">
          <Stack>
            <Group justify="space-between" wrap="nowrap">
              {extra.site ? (
                <Anchor href={extra.site} underline="never" c="inherit">
                  <BrandMark size="lg" />
                </Anchor>
              ) : (
                <BrandMark size="lg" />
              )}
              <ColorSchemeToggle />
            </Group>
            <Body
              page={page}
              extra={extra}
              name={name}
              tagline={words.tagline}
              answer={answer}
              message={message}
            />
          </Stack>
        </Card>
        {(page.page === 'choose' || page.page === 'password') && words.note && (
          <Text size="sm" c="dimmed" ta="center">
            {words.note}
          </Text>
        )}
        {words.footer && (
          <Box component="footer" ta="center" fz="sm" c="dimmed">
            {words.footer}
          </Box>
        )}
      </Stack>
    </Center>
  )
}

function Body({
  page,
  extra,
  name,
  tagline,
  answer,
  message,
}: {
  page: Page
  extra: Record<string, string>
  name: string
  tagline: ReactNode
  answer?: (fields: Record<string, string>) => Promise<void>
  message?: string | null
}) {
  const heading = (title: string, under?: ReactNode) => (
    <Stack gap={4}>
      <Title order={1} size="h2">
        {title}
      </Title>
      {under && <Text c="dimmed">{under}</Text>}
    </Stack>
  )
  switch (page.page) {
    case 'choose':
      return (
        <>
          {heading(`Sign in to ${name}`, tagline)}
          {page.choices.map((choice) => (
            <Button
              key={choice.id}
              component="a"
              href={choice.url}
              variant="default"
              fullWidth
              leftSection={choice.type === 'local' ? <Mail size={16} /> : <KeyRound size={16} />}
            >
              Continue with {choice.name}
            </Button>
          ))}
        </>
      )
    case 'password':
      return (
        <>
          {heading(`Sign in to ${name}`, tagline)}
          <Password page={page} admin={extra.admin ?? ''} answer={answer} message={message} />
        </>
      )
    case 'device':
      return (
        <>
          {heading('Connect a terminal', 'Enter the code your terminal printed, then sign in.')}
          <Device page={page} answer={answer} message={message} />
        </>
      )
    case 'device-done':
      return heading(
        `${page.client} is signed in`,
        'Go back to your terminal: it connects as you. You can close this page.'
      )
    case 'error':
      return (
        <>
          {heading('The sign-in did not go through')}
          <Alert color="red" role="alert">
            {page.message}
          </Alert>
          <Text size="sm" c="dimmed">
            Go back to {extra.site ? <Anchor href={extra.site}>{name}</Anchor> : name} and sign in
            again. If it happens again, tell whoever helps you, and quote: {page.status}{' '}
            {page.title}
          </Text>
        </>
      )
  }
}

/** A form that shows it is sent, and is sent once at a time; back on the page, it may be sent again. */
function useSending(page: Page) {
  const [sent, setSent] = useState<Page | null>(null)
  return {
    // The page that is answered is the one that waits: another page is a form to send again.
    sending: sent === page,
    /** The work of sending an answer, once: the form waits for it. */
    send: async (work: () => Promise<void>) => {
      setSent(page)
      try {
        await work()
      } catch {
        setSent(null)
      }
    },
  }
}

/** The fields of a form, by the names the issuer reads them by. */
const fieldsOf = (event: FormEvent<HTMLFormElement>) => {
  const data = new FormData(event.currentTarget)
  return Object.fromEntries([...data.entries()].map(([name, value]) => [name, String(value ?? '')]))
}

function Password({
  page,
  admin,
  answer,
  message,
}: {
  page: Extract<Page, { page: 'password' }>
  admin: string
  answer?: (fields: Record<string, string>) => Promise<void>
  message?: string | null
}) {
  const { sending, send } = useSending(page)
  // The stack's break-glass administrator: the form opens with the address, awaiting the password.
  const username = page.username || admin
  return (
    <Stack>
      <Box
        component="form"
        method="post"
        action={page.action}
        onSubmit={async (event) => {
          // Without the script the form posts to the issuer, which sends the browser on.
          if (!answer) return
          event.preventDefault()
          await send(() => answer(fieldsOf(event)))
        }}
      >
        <Stack>
          <TextInput
            id="login"
            name="login"
            label="Email address"
            inputMode="email"
            autoComplete="username"
            required
            defaultValue={username}
            autoFocus={!username}
          />
          <PasswordInput
            id="password"
            name="password"
            label="Password"
            autoComplete="current-password"
            required
            autoFocus={!!username}
            visibilityToggleButtonProps={{ 'aria-label': 'Show the password' }}
          />
          {page.invalid && (
            <Alert id="login-error" color="red" role="alert">
              That email address and password do not match an account.
            </Alert>
          )}
          {message && (
            <Alert color="red" role="alert">
              {message}
            </Alert>
          )}
          <Button id="submit-login" type="submit" loading={sending}>
            Sign in
          </Button>
        </Stack>
      </Box>
      {page.back && (
        <Anchor href={page.back} size="sm">
          Use another way to sign in
        </Anchor>
      )}
    </Stack>
  )
}

function Device({
  page,
  answer,
  message,
}: {
  page: Extract<Page, { page: 'device' }>
  answer?: (fields: Record<string, string>) => Promise<void>
  message?: string | null
}) {
  const { sending, send } = useSending(page)
  return (
    <Box
      component="form"
      method="post"
      action={page.action}
      onSubmit={async (event) => {
        // Without the script the form posts to the issuer, which sends the browser on.
        if (!answer) return
        event.preventDefault()
        await send(() => answer(fieldsOf(event)))
      }}
    >
      <Stack>
        <TextInput
          id="user_code"
          name="user_code"
          label="Code"
          placeholder="XXXX-XXXX"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          required
          defaultValue={page.userCode}
          autoFocus={!page.userCode}
        />
        {page.invalid && (
          <Alert id="login-error" color="red" role="alert">
            That code is wrong or has expired. Ask the terminal for a new one.
          </Alert>
        )}
        {message && (
          <Alert color="red" role="alert">
            {message}
          </Alert>
        )}
        <Button id="submit-login" type="submit" loading={sending}>
          Continue
        </Button>
      </Stack>
    </Box>
  )
}
