// Runs in the database container's private network namespace. Substitute a local
// trust-authenticated transport for the issuer and relay while exercising the UI pool unchanged.
import { connect, type Socket } from 'node:net'
export const bridge = Bun.serve<{ socket: Socket }>({
  hostname: '127.0.0.1',
  port: 0,
  fetch(req, server) {
    if (!server.upgrade(req, { data: { socket: connect(5432, '127.0.0.1') } }))
      return new Response(null, { status: 400 })
  },
  websocket: {
    open(ws) {
      ws.data.socket.on('data', (chunk) => ws.sendBinary(Buffer.from(chunk)))
      ws.data.socket.on('error', () => ws.close())
      ws.data.socket.on('close', () => ws.close())
    },
    message(ws, data) {
      ws.data.socket.write(data)
    },
    close(ws) {
      ws.data.socket.destroy()
    },
  },
})
