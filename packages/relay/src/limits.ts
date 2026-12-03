/**
 * The relay's limits.
 *
 * They are apart from one another on purpose: each one bounds a different thing, and two of
 * them happening to be the same size says nothing about the others. The pending limit is the
 * one the whole transport shares; the other two belong to one end of it.
 */

/** Bytes queued towards the browser before the relay stops reading PostgreSQL. */
export const HIGH_WATER = 256 * 1024

/** Bytes queued for either end before the session is closed rather than grown. */
export const MAX_PENDING = 4 * 1024 * 1024

/** The largest a WebSocket message may be: what the browser may send in one frame. */
export const MAX_MESSAGE = 65536

/** The largest a protocol frame may be, whatever it carries: the protocol's own limit. */
export const MAX_FRAME = 65536

/** How long a session may take to log in, in seconds. */
export const AUTH_SECONDS = 10
