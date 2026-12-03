/**
 * Why a session ended, and the close code the browser is told. The code says what kind of
 * ending it was: a refusal, a protocol fault, an upstream fault, or pressure. The reason says
 * no more than that, and never names a role, a token or an address.
 */
export const OUTCOME = {
  ok: { code: 1000, reason: 'closed' },
  client_closed: { code: 1000, reason: 'closed' },
  expired: { code: 1000, reason: 'expired' },
  auth_refused: { code: 1008, reason: 'not permitted' },
  auth_timeout: { code: 1008, reason: 'authentication timed out' },
  protocol_error: { code: 1008, reason: 'protocol error' },
  role_refused: { code: 1008, reason: 'not permitted' },
  upstream_failure: { code: 1011, reason: 'upstream failure' },
  overload: { code: 1013, reason: 'too much data' },
} as const

/** How a session ended. */
export type Outcome = keyof typeof OUTCOME

/**
 * The verdict on a session's admission: it may have the session, or it may not, and why it
 * may not. The reasons are the outcomes a refusal ends the session with.
 */
export type Admission =
  | { ok: true }
  | { ok: false; outcome: 'auth_refused' | 'role_refused' | 'protocol_error' }
