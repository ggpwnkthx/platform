import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import '@mantine/core/styles.css'
import '@mantine/notifications/styles.css'
import '@mantine/spotlight/styles.css'
import 'react-data-grid/lib/styles.css'
import '@xyflow/react/dist/style.css'
// The theme's variables, written by the build from the platform's theme and the site's.
import 'virtual:platform-theme.css'
import './theme.css'
import { Notifications } from '@mantine/notifications'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { queries } from './app/read.ts'
import { router } from './app/router.tsx'
import { start } from './session/session.ts'
import { Boundary } from './ui/Boundary.tsx'
import { ThemeProvider } from './ui/ThemeProvider.tsx'
import siteTheme from 'virtual:platform-theme'

/**
 * The interface: a static site whose pages speak PostgreSQL's protocol on the reader's own
 * login. Nothing is kept outside memory; the address is a hash, so one document serves
 * every page.
 */
await start()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* The theme's variables and Mantine's global classes are files: no <style> is written. */}
    <ThemeProvider theme={siteTheme}>
      <Boundary>
        <Notifications />
        <QueryClientProvider client={queries}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </Boundary>
    </ThemeProvider>
  </StrictMode>
)
