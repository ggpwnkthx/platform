import react from '@vitejs/plugin-react'
import { join } from 'node:path'
import { headersFile, runtimeConfigFrom } from '@platform/core/config'
import { defineConfig, type Plugin } from 'vite'

/**
 * The site, built: two documents and a bundle, written into `.dist`, with the deployment's
 * answer beside them (`config.json`) and the headers a CDN is to serve them with
 * (`_headers`). Nothing here needs a server of its own: the site is files.
 *
 * The site's own sources are in `site/`, and what this machine runs beside them is in
 * `run/`. Only the first is published.
 */
export default defineConfig({
  root: join(import.meta.dirname, 'site'),
  plugins: [react(), deployment()],
  build: {
    outDir: join(import.meta.dirname, '.dist'),
    emptyOutDir: true,
    // The two documents: the terminal, and the page the issuer sends the browser to.
    rollupOptions: {
      input: {
        terminal: join(import.meta.dirname, 'site/index.html'),
        signIn: join(import.meta.dirname, 'site/sign-in/index.html'),
      },
    },
  },
})

/**
 * The deployment's answer, written beside the site: where the issuer is, where the relay
 * is, and which database a session may open. The page reads it as it loads, so the same
 * files are served for every deployment.
 */
function deployment(): Plugin {
  const config = runtimeConfigFrom(process.env)
  const source = JSON.stringify(config, null, 2)
  return {
    name: 'platform-deployment',
    configureServer(server) {
      // The development server serves it too, so the page finds it there as well.
      server.middlewares.use('/config.json', (_request, response) => {
        response.setHeader('content-type', 'application/json')
        response.end(source)
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'config.json', source })
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(config) })
    },
  }
}
