import {
  Alert,
  Box,
  Center,
  Group,
  Loader,
  Stack,
  Text,
  Title,
  VisuallyHidden,
} from '@mantine/core'
import { describe } from '@platform/core'
import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'

/**
 * A page: its name, what it is for, what it is for doing, and what it holds. A page whose
 * name is already shown beside it — the rows of the table the pane has open, the pages of
 * the administration, which the pane lists — is drawn `quiet`: its heading is kept for
 * those who read a page by its headings, and takes no room. What it is for is said by the
 * pane, and is left out; what may be done on it is drawn beside what the list it shows is
 * (`KindTable`'s `beside`), or is part of that list.
 */
export function Page(props: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  full?: boolean
  quiet?: boolean
}) {
  const heading = (
    <Title order={1} size="h2">
      {props.title}
    </Title>
  )
  return (
    <Stack gap="md" p="lg" h={props.full ? '100%' : undefined}>
      {props.quiet ? (
        <VisuallyHidden>{heading}</VisuallyHidden>
      ) : (
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Box>
            {heading}
            {props.description && (
              <Text c="dimmed" size="sm">
                {props.description}
              </Text>
            )}
          </Box>
          {props.actions && <Group gap="xs">{props.actions}</Group>}
        </Group>
      )}
      {props.children}
    </Stack>
  )
}

/** PostgreSQL's refusal, in its own words and with its SQLSTATE. */
export function Refusal({ error, title }: { error: unknown; title?: string }) {
  const said = describe(error)
  return (
    <Alert color="red" title={title ?? said.title} role="alert">
      {title && <Text size="sm">{said.title}</Text>}
      {said.detail && <Text size="sm">{said.detail}</Text>}
    </Alert>
  )
}

/** A wait: what is being read, said for those who do not see it spin. */
export const Loading = () => (
  <Center p="xl">
    <Loader size="sm" role="status" aria-label="Reading" />
  </Center>
)

/**
 * A wait that says what it is waiting for: the words are drawn beside the spin, and are
 * what a screen reader tells. A wait that has nothing to be said of it is `Loading`.
 */
export const Waiting = ({ words }: { words: string }) => (
  <Group gap="sm" role="status">
    <Loader size="sm" />
    <Text size="sm" c="dimmed">
      {words}
    </Text>
  </Group>
)

/** What a read gave: a wait, a refusal, or what was read. */
export function Loaded<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>
  children: (data: T) => ReactNode
}) {
  if (query.isPending) return <Loading />
  if (query.isError) return <Refusal error={query.error} />
  return <>{children(query.data)}</>
}

/** An empty place, and why it is empty. */
export const Empty = ({ children }: { children: ReactNode }) => (
  <Text c="dimmed" size="sm" p="md">
    {children}
  </Text>
)
