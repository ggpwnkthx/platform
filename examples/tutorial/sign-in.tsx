import { Text } from '@mantine/core'
import { defineSignIn } from '@platform/ui/sign-in'

/**
 * The tutorial's words on the issuer's sign-in pages: platform.json names this module
 * (`signIn`). The pages are drawn in the site's theme (theme/index.ts), as the interface is.
 * They are shown by a deployment (`bun run dev tutorial`); the site published to GitHub
 * Pages runs PostgreSQL in the page and asks who to be itself.
 */
export default defineSignIn({
  tagline: 'Learn the interface, one step at a time.',
  note: 'Use the address your administrator gave you. An administrator adds people on the Roles page.',
  footer: <Text size="sm">Tutorial is an example site of the platform.</Text>,
})
