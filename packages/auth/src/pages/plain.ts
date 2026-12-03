/**
 * The pages without a site's build: plain forms, with the same names and addresses the
 * built pages use, so the issuer on its own signs a person in the same way.
 */
import { html, none, type Safe } from './html.ts'
import type { PageState } from './types.ts'

export function plain(state: PageState, name: string): string {
  const field = (id: string, label: string, type: string, complete: string, value: string) =>
    html`<p><label for="${id}">${label}</label><br><input id="${id}" name="${id}" type="${type}" autocomplete="${complete}" value="${value}" required></p>`
  const problem = (invalid: boolean, text: string) =>
    invalid ? html`<p id="login-error" role="alert">${text}</p>` : none
  const page = (title: string, body: Safe) =>
    html`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${name}</title></head><body><main><h1>${title}</h1>${body}</main></body></html>`
      .text
  switch (state.page) {
    case 'choose':
      return page(
        `Sign in to ${name}`,
        html`<ul>${state.choices.map((c) => html`<li><a href="${c.url}">Continue with ${c.name}</a></li>`)}</ul>`
      )
    case 'password':
      return page(
        `Sign in to ${name}`,
        html`<form method="post" action="${state.action}">${field('login', 'Email address', 'text', 'username', state.username || state.extra.admin || '')}${field('password', 'Password', 'password', 'current-password', '')}${problem(state.invalid, 'That email address and password do not match an account.')}<button id="submit-login" type="submit">Sign in</button></form>${state.back ? html`<p><a href="${state.back}">Use another way to sign in</a></p>` : none}`
      )
    case 'device':
      return page(
        'Connect a terminal',
        html`<form method="post" action="${state.action}">${field('user_code', 'Code', 'text', 'off', state.userCode)}${problem(state.invalid, 'That code is wrong or has expired.')}<button id="submit-login" type="submit">Continue</button></form>`
      )
    case 'device-done':
      return page(
        `${state.client} is signed in`,
        html`<p>Go back to your terminal. You can close this page.</p>`
      )
    case 'error':
      return page(
        'The sign-in did not go through',
        html`<p>${state.message}</p><p>${state.status} ${state.title}</p>`
      )
  }
}
