/** The names and addresses of the example. The servers read them all, the page what it needs. */
export const sitePort = 5443
export const relayPort = 5444
export const postgresPort = 55432

/** The page's origin. The issuer is under a path of it, so the page asks it without CORS. */
export const origin = `https://localhost:${sitePort}`
/** The issuer, exactly as its tokens name it and as PostgreSQL is told it. */
export const issuer = `${origin}/oidc`
/** The relay's listener. The page opens wss://<relay>/pg, and https://<relay>/health says ok. */
export const relay = `localhost:${relayPort}`

/** The name the page is registered under at the issuer. */
export const clientId = 'sql-terminal'
export const database = 'terminal'
/** The one person: their account at the issuer, and the PostgreSQL role of the same name. */
export const role = 'terminal@example.test'
