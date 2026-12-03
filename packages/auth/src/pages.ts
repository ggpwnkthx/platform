/**
 * The sign-in pages: the issuer says which page to show and what is on it, and the pages
 * are either a site's build (`frontend.dir`) or plain forms (src/pages/plain.ts).
 */
export { Pages } from './pages/render.ts'
export type { Choice, Page, PageState } from './pages/types.ts'
