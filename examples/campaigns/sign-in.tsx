import { Anchor, Text } from '@mantine/core'
import { defineSignIn } from '@platform/ui/sign-in'

/**
 * Campaigns' words on the issuer's sign-in pages: platform.json names this module
 * (`signIn`). The pages are drawn in the site's theme (theme/index.ts), as the interface is.
 */
export default defineSignIn({
  tagline: 'Plan, buy and measure campaigns for every tenant.',
  note: 'Use the address your agency gave you. An administrator adds people on the Roles page.',
  footer: (
    <>
      <Text size="sm">Campaigns is an example site of the platform.</Text>
      <Anchor href="mailto:help@example.com" size="sm">
        Ask for help
      </Anchor>
    </>
  ),
})
