/**
 * HTML written by hand: every value escaped but what is itself HTML, so a value that came
 * from a person can never close an element or open a script.
 */
import type { PageState } from './types.ts'

export const escapeHTML = (value: unknown) =>
  `${value ?? ''}`.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&#34;', "'": '&#39;' })[c]!
  )
export const attribute = escapeHTML

/** HTML already written. */
export class Safe {
  constructor(readonly text: string) {}
  toString() {
    return this.text
  }
}
/** HTML with every value escaped but what is itself HTML, or a list of it. */
export const html = (strings: TemplateStringsArray, ...values: unknown[]): Safe =>
  new Safe(
    strings.reduce((out, text, at) => {
      const value = values[at - 1]
      const write = (v: unknown) => (v instanceof Safe ? v.text : escapeHTML(v))
      return out + (Array.isArray(value) ? value.map(write).join('') : write(value)) + text
    })
  )
export const none = new Safe('')

/** The state as JSON a <script> holds: nothing in it can close the element. */
export const stateJSON = (state: PageState) =>
  JSON.stringify(state).replace(
    /[<>&\u2028\u2029]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
  )
