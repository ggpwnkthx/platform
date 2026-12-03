/**
 * What is said, and to whom. The issuer's own log: one line of JSON, with the fields the
 * caller gives it, and nothing at all in the tests.
 */
export function log(message: string, fields: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV === 'test') return
  console.log(JSON.stringify({ time: new Date().toISOString(), msg: message, ...fields }))
}
