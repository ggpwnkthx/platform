import { mock } from 'bun:test'

/**
 * The site plugin of `@platform/ui/vite` writes `virtual:platform-site`: the dev mode's
 * in-page PostgreSQL, or nothing in a published build. The tests are not a site, so the
 * module is the published one — and the interface's own code may be reached, which is
 * what the tests of a site are for.
 */
mock.module('virtual:platform-site', () => ({ startInPage: null }))
