/**
 * The version, in the three places that have to agree: the package, the interface's own
 * `VERSION`, and the marker the installer writes into `platform.installation` — which the
 * interface checks at sign-in and refuses a database that holds another. A release that
 * bumps one and forgets the others would publish an interface that cannot sign in to the
 * database it ships with, so this says so at the first `bun test`.
 */
import { describe, expect, test } from 'bun:test'
import { VERSION } from '../src/db.ts'

const read = async (path: string) => JSON.parse(await Bun.file(path).text()) as { version: string }
/** The installer, which makes the marker. */
const installer = await Bun.file(new URL('../install/platform.sql', import.meta.url)).text()

describe('the version of the platform', () => {
  test('is the package version', async () => {
    // The repository's own package.json, which the workspace packages are versioned with.
    const root = new URL('../../../package.json', import.meta.url)
    expect(VERSION).toBe((await read(root.pathname)).version)
  })

  test('is the version the installer writes, and the one it will accept', () => {
    // The marker's own constraint, which the installer sets to the version it installs: an
    // installation of another version is refused at sign-in.
    expect(installer).toContain(`CHECK (version = '${VERSION}')`)
  })
})
