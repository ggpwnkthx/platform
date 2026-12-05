import { Alert, Button, Center, Stack, Text } from '@mantine/core'
import { describe } from '@platform/core'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { Component, type ErrorInfo, type ReactNode } from 'react'

/** What is drawn when a page could not be drawn at all: the reason, and a way to begin again. */
function Failed({ error }: { error: unknown }) {
  return (
    <Center component="main" p="xl">
      <Stack maw={520} gap="md">
        <Alert color="red" title="This page could not be drawn" role="alert">
          <Text size="sm">{describe(error).title}</Text>
        </Alert>
        <Button onClick={() => location.reload()}>Load the page again</Button>
      </Stack>
    </Center>
  )
}

/** The router's answer to a route that could not be drawn. */
export const RouteFailed = ({ error }: ErrorComponentProps) => <Failed error={error} />

/**
 * The whole interface, when something below it could not be drawn. Without it one value the
 * interface did not expect takes every page away, and the reader is left with a blank window
 * and no word of why.
 */
export class Boundary extends Component<{ children: ReactNode }, { error?: Error }> {
  override state: { error?: Error } = {}

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }

  override render() {
    return this.state.error ? <Failed error={this.state.error} /> : this.props.children
  }
}

/** What the router shows for an address that is not one of its pages. */
export function NotFound() {
  return (
    <Center component="main" p="xl">
      <Stack maw={520} gap="md">
        <Alert color="gray" title="There is no page at this address" role="alert">
          <Text size="sm">Choose a table, a page or the SQL console from the menu.</Text>
        </Alert>
        <Button component="a" href="#/">
          Go to the tables
        </Button>
      </Stack>
    </Center>
  )
}
