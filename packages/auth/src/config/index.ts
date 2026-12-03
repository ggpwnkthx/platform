/**
 * The configuration of the issuer: what it is called, where its tables live, which
 * applications may sign in to it, and how long its tokens last. It is read from a file
 * (src/config/parse.ts) and has the shape told in src/config/types.ts.
 */
export { loadConfig, parseConfig } from './parse.ts'
export { duration, expandEnv } from './values.ts'
export type {
  Client,
  Config,
  ConnectorConfig,
  StaticPassword,
  StorageConfig,
} from './types.ts'
