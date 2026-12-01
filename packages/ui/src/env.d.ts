/// <reference types="vite/client" />
declare module 'virtual:platform-site' {
  /** The dev mode (`packages/ui/dev`), or null: a published build is always null. */
  export const startInPage: import('./session/session.ts').InPage | null
}
