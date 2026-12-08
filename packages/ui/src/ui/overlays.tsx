import type { ComponentType } from 'react'

/**
 * What a site draws over the interface: a component of its own, inside the interface's own
 * providers — the theme, the router, the reads and the sign-in — and beside the page, so
 * that it is drawn over the sign-in screen and over every page alike.
 *
 * The interface is a site and not a library: a site that teaches the interface, or that
 * watches what is done in it, gives a component here and the interface draws it. What the
 * component is given is the interface as a person sees it — nothing of the session, of the
 * reads or of the pages' own state is handed to it.
 */
export type Overlay = ComponentType

let registered: Overlay[] = []

/**
 * A site's own components, drawn over the interface in the order they are given. Called for
 * its side effect, as the site's extensions module is imported — which is before the first
 * paint, so an overlay is there from the first page.
 */
export const registerOverlays = (overlays: readonly Overlay[]) => {
  registered = [...registered, ...overlays]
}

/** Every overlay a site has registered. A site that registers none adds nothing to the page. */
export const SiteOverlays = () => (
  <>
    {registered.map((One, at) => (
      <One key={at} />
    ))}
  </>
)
