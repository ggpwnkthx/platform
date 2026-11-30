import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defaultRuntimeConfig, headersFile } from '../src/config.ts'

/**
 * The words the documents say, and the code they say it of. `docs/` is a designed surface:
 * what it states of the interface must be what the interface does. The two documents that
 * record what a remake replaced are history, and are not held to this.
 */
const root = join(import.meta.dir, '../../..')
const current = [
  'README.md',
  'PRODUCT.md',
  'docs/interface.md',
  'docs/security.md',
  'docs/architecture.md',
  'docs/access.md',
  'docs/columns.md',
  'docs/operations.md',
  'docs/apply.md',
]
const said = (file: string) => readFileSync(join(root, file), 'utf8')
/** A mention of `'unsafe-inline'` is allowed only where a document says there is none. */
const withoutRefusals = (text: string) =>
  text.replaceAll(/no\s+`'unsafe-inline'`/g, '').replaceAll(/no\s+'unsafe-inline'/g, '')

describe('the documents and the code', () => {
  test('the policy the documents state is the policy the site is served with', () => {
    const headers = headersFile({
      ...defaultRuntimeConfig,
      issuer: 'https://idp.example.com',
      relay: 'wss://api.example.com/pg',
    })
    const policy = headers.match(/Content-Security-Policy: (.*)/)![1]!
    expect(policy).toContain("style-src 'self'")
    expect(policy).not.toContain('unsafe-inline')
    for (const file of current) {
      const text = said(file)
      expect(withoutRefusals(text)).not.toContain('unsafe-inline')
      // Every style-src the documents name is the one the code sends.
      for (const found of text.match(/style-src[^,:)]*/g) ?? [])
        expect(found.replaceAll('`', '').trim()).toBe("style-src 'self'")
    }
  })
  test('the documents name no library the interface does not use', () => {
    for (const file of current)
      for (const gone of ['react-admin', 'Material UI', '@mui/', 'react-hook-form', 'emotion'])
        expect(said(file)).not.toContain(gone)
  })
})
