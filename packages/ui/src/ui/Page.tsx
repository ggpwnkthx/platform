import { Alert, Box, Center, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { describe } from '@platform/core'
import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'

/** A page: its name, what it is for, what it is for doing, and what it holds. */
export function Page(props: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  full?: boolean
}) {
  return (
    <Stack gap="md" p="lg" h={props.full ? '100%' : undefined}>
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <Box>
          <Title order={1} size="h2">
            {props.title}
          </Title>
          {props.description && (
            <Text c="dimmed" size="sm">
              {props.description}
            </Text>
          )}
        </Box>
        {props.actions && <Group gap="xs">{props.actions}</Group>}
      </Group>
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

/** What a read gave: a wait, a refusal, or what was read. */
export function Loaded<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>
  children: (data: T) => ReactNode
}) {
  if (query.isPending)
    return (
      <Center p="xl">
        <Loader size="sm" role="status" aria-label="Reading" />
      </Center>
    )
  if (query.isError) return <Refusal error={query.error} />
  return <>{children(query.data)}</>
}

/** An empty place, and why it is empty. */
export const Empty = ({ children }: { children: ReactNode }) => (
  <Text c="dimmed" size="sm" p="md">
    {children}
  </Text>
)
