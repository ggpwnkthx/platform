/**
 * What a run is: the addresses of one example, its database, and the services it is run
 * with. `scripts/dev.ts` reads this and starts the stack.
 *
 * Every example has one, in its own folder (`examples/<name>/run.ts`), and it is the only
 * thing the engine needs to know about that example. The engine reads the file, and the
 * example says what it is: the campaigns example is the platform's own site, served by a
 * dev server against the platform's stack; the SQL terminal is a site of its own, built
 * into files and served as a CDN serves them, with an issuer and a database of its own.
 */

/** A file of the repository, or a statement of its own. */
export type Sql = { readonly file: string } | { readonly text: string }

/** The ports of a run, on the host. */
export interface Ports {
  /** PostgreSQL's port: the one the relay reaches it at. */
  readonly postgres: number
  /** The issuer's port: the one the browser reaches it at. */
  readonly issuer: number
  /** The relay's port: the one the browser opens its session at. */
  readonly relay: number
  /** The site's port: the one the browser reaches the site at. */
  readonly site: number
}

export interface Run {
  /** The example's folder: where its site, its SQL and its files are. */
  readonly dir: string
  /** The name of the run: the containers and the socket are named after it. */
  readonly name: string
  /** The database a session may open. */
  readonly database: string
  /** The ports of the run, on the host. */
  readonly ports: Ports
  /** The site's origin: https, exact; the one the relay admits. */
  readonly origin: string
  /** The issuer: http, exactly as its tokens carry it, and as PostgreSQL is told it. */
  readonly issuer: string
  /** The name the site is registered under at the issuer. */
  readonly clientId?: string
  /**
   * PostgreSQL: how the container is run, and where it listens.
   *
   * `publish` publishes the port on the host's loopback, and the issuer, which shares
   * PostgreSQL's network namespace, is published beside it: PostgreSQL and the browser
   * reach the issuer at the same address. `host` gives the container the host's own
   * network, for an issuer that is a service of the host's, and PostgreSQL listens on the
   * host's loopback alone.
   */
  readonly postgres: {
    readonly network: 'publish' | 'host'
    /** The port PostgreSQL listens on, in the container. */
    readonly port: number
  }
  /** The SQL that makes the database, in order, in one transaction. */
  readonly sql: readonly Sql[]
  /** The variables the SQL is given, as psql's own (`-v name=value`). */
  readonly variables?: Readonly<Record<string, string>>
  /**
   * The administrator: the role the platform's SQL is given, and the one who may make
   * roles. The engine sets it as `deployment.admin` before the SQL runs.
   */
  readonly admin?: string
  /**
   * The issuer: the image the Compose stack builds, with the deployment's configuration,
   * or a service of the example's own, with a configuration of its own.
   */
  readonly issuerService:
    | {
        readonly kind: 'image'
        /** The path of the sign-in page on the site's address: the issuer sends the browser there. */
        readonly pages: string
      }
    | {
        readonly kind: 'process'
        /** The issuer's configuration, a file of the repository. */
        readonly config: string
      }
  /** The site: the dev server, or the files a CDN serves. */
  readonly site: { readonly kind: 'dev' } | { readonly kind: 'files' }
  /** Who signs in, and where: the dev server prints it in place of its own addresses. */
  readonly signIn?: { readonly url: string; readonly who: string }
  /** What is said when the run is ready. */
  readonly notes?: string
}
