import type { ReactNode } from 'react'

/**
 * What a site says on its sign-in pages, beside what its theme gives them (the name, the logo,
 * the icon and the look). Its platform.json names a module (`signIn`) whose default export is
 * `defineSignIn({...})`; everything is optional, and what is left out is not shown.
 */
export interface SignInWords {
  /** Under the heading of the sign-in: what the site is for. */
  tagline?: ReactNode
  /** Under the sign-in: how a person gets an account. */
  note?: ReactNode
  /** At the foot of every page: a notice, where to get help. */
  footer?: ReactNode
}

/** A site's sign-in words, as its module exports them: `export default defineSignIn({...})`. */
export const defineSignIn = (words: SignInWords): SignInWords => words
