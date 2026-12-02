/// <reference types="vite/client" />
declare module 'virtual:platform-site' {
  /** The dev mode (`packages/ui/dev`), or null: a published build is always null. */
  export const startInPage: import('./session/session.ts').InPage | null
}
declare module 'virtual:platform-theme' {
  /** The site's theme (its platform.json's `theme`), or null: the platform's look alone. */
  const theme: import('./theme.ts').SiteTheme | null
  export default theme
}
declare module 'virtual:platform-theme.css' {}
