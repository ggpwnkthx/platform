/// <reference types="vite/client" />
declare module 'virtual:platform-site' {
  export const startInPage: import('./session/inpage.ts').InPage | null
}
