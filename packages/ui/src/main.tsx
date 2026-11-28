import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import { router } from './app.tsx'
import { mount } from './kit/mount.tsx'
import { start } from './session/session.ts'
import './kit/kit.css'
import './tokens/tokens.css'

/**
 * The interface: a static site whose pages speak to PostgreSQL on the reader's own login.
 * Nothing is kept outside memory, and the address is a hash, so the one document serves
 * every page.
 */
const root = document.getElementById('root')!
await start()
mount(root, router)
