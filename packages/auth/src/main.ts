#!/usr/bin/env bun
/**
 * platform-auth serve <config>      (or platform-auth <config>)
 *
 * `bun packages/auth/src/main.ts serve <config>` from the repository; deploy/images/Dockerfile's
 * `auth` image runs it with its configuration at /etc/auth/config.ts.
 *
 * The configuration is YAML or JSON, or a TypeScript/JavaScript module whose default export
 * is the configuration or a function that returns it. SIGINT and SIGTERM stop it.
 */
import { loadConfig } from './config/parse.ts'
import { log } from './log.ts'
import { createApp } from './server/app.ts'
import { Storage } from './storage/store.ts'

const args = Bun.argv.slice(2).filter((arg) => arg !== 'serve')
if (args.length !== 1 || args[0]!.startsWith('-')) {
  console.error('Usage: platform-auth serve <config.yaml | config.json | config.ts>')
  process.exit(2)
}

try {
  const config = await loadConfig(args[0]!)
  const storage = await Storage.open(config.storage)
  const app = await createApp(config, storage)
  const server = Bun.serve({
    hostname: config.http.hostname,
    port: config.http.port,
    maxRequestBodySize: 1 << 20,
    fetch: app.fetch,
  })
  log('listening', {
    issuer: config.issuer,
    address: `${server.hostname}:${server.port}`,
    storage: config.storage.type,
  })
  const stop = async () => {
    await server.stop()
    app.close()
    await storage.close()
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
} catch (error) {
  console.error(`auth: ${(error as Error).message}`)
  process.exit(1)
}
