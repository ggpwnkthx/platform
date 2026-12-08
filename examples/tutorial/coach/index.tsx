import { registerOverlays } from '@platform/ui/site'
import { Coach } from './Coach.tsx'
import './coach.css'

/**
 * The tutorial: `platform.json` names this module (`extensions`), and the site plugin
 * imports it before the first paint.
 *
 * The coach is the site's own component, given to the interface to draw over its pages:
 * it is inside the interface's theme, and beside its router, so that it is drawn over the
 * sign-in screen and over every page alike, in the site's colours. It is given nothing
 * else: it finds what it points at in the page, as a person would, and learns what the
 * reader has done from the page and the address.
 */
registerOverlays([Coach])
