import { join } from 'node:path'
import { type Addresses, type Answers, ENV_FILE, ROOT } from './settings.ts'

/**
 * What the operator is told when the stack is up: where each of its parts answers, how to
 * trust it, and how to sign in. The names that do not resolve on this machine are named
 * too, because a browser that cannot reach them says nothing useful.
 */
export async function report(at: Addresses, a: Answers, passwordDb: boolean): Promise<void> {
  const unknown = (
    await Promise.all(
      [at.issuer, at.relay, at.site]
        .map((address) => new URL(address).hostname)
        .map((host) =>
          Bun.dns.lookup(host).then(
            () => null,
            () => host
          )
        )
    )
  ).filter(Boolean) as string[]
  console.log(
    [
      '',
      'The stack is running.',
      ...(at.siteFolder
        ? [`  Site        ${at.site}`]
        : [`  No site is deployed: name its folder as PLATFORM_SITE in ${ENV_FILE}.`]),
      `  Issuer      ${at.issuer}`,
      `  Relay       ${at.relay}`,
      `  PostgreSQL  ${at.database}:${a.POSTGRES_PORT}`,
      '',
      `The stack holds TLS, with a certificate it made for itself: trust the authority in ${join(ROOT, 'certs', 'ca.crt')}, or the browser will refuse the address.`,
      passwordDb
        ? `Sign in as ${a.PLATFORM_ADMIN}, the break-glass administrator; the password is PLATFORM_ADMIN_PASSWORD in ${ENV_FILE}.`
        : `Sign in as ${a.PLATFORM_ADMIN} through a connector: add an identity provider in deploy/dex/config.yaml.tmpl.`,
      'PostgreSQL has no password: psql signs in through the issuer, and `deploy local psql` opens one beside the server.',
      ...(unknown.length
        ? [
            `These names do not resolve on this machine; add them to your hosts file:\n127.0.0.1 ${unknown.join(' ')}`,
          ]
        : []),
    ].join('\n')
  )
}
