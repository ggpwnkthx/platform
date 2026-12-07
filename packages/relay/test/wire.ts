/** PostgreSQL's frames, as the tests write them by hand. */

export function word(n: number): Buffer {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}

export function packet(body: Buffer): Buffer {
  return Buffer.concat([word(body.length + 4), body])
}

export function message(type: string, body: Buffer): Buffer {
  return Buffer.concat([Buffer.from(type), packet(body)])
}

/** A startup packet, as the browser would send it. */
export const start = packet(
  Buffer.concat([word(196608), Buffer.from('user\0reader\0database\0app\0\0')])
)

export function auth(n: number, data = ''): Buffer {
  return message('R', Buffer.concat([word(n), Buffer.from(data)]))
}

/** The challenge PostgreSQL opens with: the OAuth mechanism, and nothing else. */
export const challenge = auth(10, 'OAUTHBEARER\0\0')

/** The browser's answer to the OAUTHBEARER challenge, carrying the token it signs in with. */
export function answer(token = 't'): Buffer {
  return message(
    'p',
    Buffer.concat([
      Buffer.from('OAUTHBEARER\0'),
      word(18 + token.length),
      Buffer.from(`n,,\x01auth=Bearer ${token}\x01\x01`),
    ])
  )
}

/** The backend key the stand-in gives every session, as its message carries it. */
export const backendKey = Buffer.from('12345678')

/** The request for a password in the clear, as a managed PostgreSQL opens with. */
export const cleartext = auth(3)

/** An MD5 password request, with the four bytes of salt it carries. */
export const md5 = auth(5, 'salt')

/** The browser's answer to a password request, carrying the token as the password. */
export function password(token = 't'): Buffer {
  return message('p', Buffer.from(`${token}\0`))
}

/** A token whose payload says when it ends, as a signed token of three parts. */
export function tokenExpiringAt(seconds: number): string {
  const part = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '')
  return `${part({ alg: 'none' })}.${part({ exp: seconds })}.signature`
}
