/**
 * The pages, as the issuer says them: what page it is and what is on it.
 *
 * The issuer draws none of them: it says which page is to be shown and what is on it, and
 * the client draws it in its own look (`packages/ui/src/sign-in`). Every address a page
 * carries is the issuer's own, in full, because the page is drawn at the client's address
 * and not at the issuer's.
 */

/** A way to sign in, as the choice offers it. */
export interface Choice {
  id: string
  name: string
  type: string
  /** Where choosing it leads. */
  url: string
}

/** A page, and what is on it. */
export type Page =
  /** The choice of how to sign in, when there is more than one way. */
  | { page: 'choose'; choices: Choice[] }
  /**
   * An account with a password: a form that sends `login` and `password` to `action`.
   * `username` is what was typed before, `invalid` says it did not match, and `back` leads
   * to the other ways to sign in, when there are any.
   */
  | { page: 'password'; action: string; back: string; username: string; invalid: boolean }
  /** Where a person types a device's code: a form that sends `user_code` to `action`. */
  | { page: 'device'; action: string; userCode: string; invalid: boolean }
  /** A device is signed in: `client` is the application's name. */
  | { page: 'device-done'; client: string }
  /** A sign-in that cannot go on: the HTTP status, its name, and the reason. */
  | { page: 'error'; status: number; title: string; message: string }

/**
 * What a page is given: the page, and the configuration's `frontend.extra`, values the
 * deployment hands the pages (the platform's stacks set `site`, the site's address, and
 * `admin`, the address the password form opens with).
 */
export type PageState = Page & { extra: Record<string, string> }
