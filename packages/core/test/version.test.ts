/**
 * The version, in the three places that have to agree: the package, the interface's own
 * `VERSION`, and the marker the migration writes into `platform.installation` — which the
 * interface checks at sign-in and refuses a database that holds another. A release that
 * bumps one and forgets the others would publish an interface that cannot sign in to the
 * database it ships with, so this says so at the first `bun test`.
 */
import { describe, expect, test } from 'bun:test'
import { VERSION } from '../src/db.ts'

const read = async (path: string) => JSON.parse(await Bun.file(path).text()) as { version: string }
const migration = await Bun.file(new URL('../migrations/0001_platform.sql', import.meta.url)).text()

describe('the version of the platform', () => {
  test('is the package version', async () => {
    // The repository's own package.json, which the workspace packages are versioned with.
    const root = new URL('../../../package.json', import.meta.url)
    expect(VERSION).toBe((await read(root.pathname)).version)
  })

  test('is the version the migration installs, and the one it will accept', () => {
    // The marker's own constraint, and the row it inserts: both name the version.
    expect(migration).toContain(`CHECK (version = '${VERSION}')`)
    expect(migration).toContain(`INSERT INTO platform.installation VALUES ('${VERSION}'`)
  })
})
