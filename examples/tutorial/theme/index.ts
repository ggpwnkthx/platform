import { defineTheme } from '@platform/ui/theme'
import logo from './logo.svg'

/**
 * The tutorial's look in the interface: platform.json names this module (`theme`). It is
 * the platform's own look, with the name and the mark of a site that teaches: nothing else
 * is laid over it, so that what a learner sees here is what the platform draws.
 */
export default defineTheme({ name: 'Tutorial', logo, favicon: logo })
