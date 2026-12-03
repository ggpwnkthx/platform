/**
 * The pages, as the issuer says them: which page to show and what is on it. The issuer
 * draws none of them: the client does, in its own look (`packages/ui/src/sign-in`), and
 * asks the issuer for the state of the page it is to draw.
 */
export type { Choice, Page, PageState } from './types.ts'
