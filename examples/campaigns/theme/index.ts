import '@fontsource-variable/figtree'
import '@fontsource-variable/roboto'
import type { MantineColorsTuple } from '@mantine/core'
import { defineTheme } from '@platform/ui/theme'
import logo from './logo.svg'

/**
 * Campaigns' look in the interface: platform.json names this module (`theme`). It is the ESQ
 * design tokens (a Tailwind and shadcn stylesheet) said in Mantine's terms:
 *
 * - The four ESQ colours take the place of Mantine's colours of the same names, so what the
 *   interface draws red (a refusal, a delete) is ESQ red. Each is ten shades through the
 *   tokens' 100, 200, 500 and 900 (OKLCH, as hex); shade 0 is a 50 below the 100, and the
 *   shades between are taken in OKLCH between their neighbours. Shade 5 is the brand colour
 *   itself (#f15a2b, #ee2a3d, #6cbe4f, #449fd8).
 * - The accent is ESQ orange. The tokens fill with its 500, but white on it reads at 3.4 to
 *   1; filled buttons take shade 6, the first that reads at 4.5 to 1 (5.0), as ESQ red does
 *   (5.8). The other shades are as the tokens say.
 * - Grey is neutral, as the tokens' muted, border and input colours are (OKLCH, no chroma).
 * - Text is Roboto and headings Figtree (the tokens' stand-in for Gotham), served beside
 *   the site: the site's policy loads fonts from itself alone, not Google Fonts.
 * - The radius is the tokens' 0.625rem scale (sm 6px, md 8px, lg 10px, xl 14px), and a
 *   component is drawn with md, as shadcn's controls are.
 *
 * The tokens' dark theme is not carried over: the interface's dark scheme keeps the
 * same four colours on the dark ground of Mantine's own palette.
 */
const orange: MantineColorsTuple = [
  '#fef4f1',
  '#fdeae4',
  '#fbc5b6',
  '#faa48c',
  '#f78160',
  '#f15a2b',
  '#c24720',
  '#943416',
  '#6a230d',
  '#421305',
]
const red: MantineColorsTuple = [
  '#fbeceb',
  '#fde0dd',
  '#fcbfbb',
  '#fb9691',
  '#f76968',
  '#ee293d',
  '#c42031',
  '#9b1725',
  '#740f1a',
  '#4f070f',
]
const green: MantineColorsTuple = [
  '#effdeb',
  '#defad6',
  '#bff9a8',
  '#a1e587',
  '#83d266',
  '#63bf40',
  '#519b34',
  '#3f7929',
  '#2e581e',
  '#1d3913',
]
const blue: MantineColorsTuple = [
  '#f1f8fd',
  '#e2f1fb',
  '#abd7f7',
  '#8bc4ed',
  '#6ab2e2',
  '#449fd8',
  '#357fae',
  '#276186',
  '#194560',
  '#0c2a3c',
]
const gray: MantineColorsTuple = [
  '#fafafa',
  '#f2f2f2',
  '#e4e4e4',
  '#d7d7d7',
  '#a4a4a4',
  '#747474',
  '#5d5d5d',
  '#484848',
  '#262626',
  '#171717',
]

export default defineTheme({
  name: 'Campaigns',
  logo,
  favicon: logo,
  mantine: {
    colors: { orange, red, green, blue, gray },
    primaryColor: 'orange',
    primaryShade: 6,
    black: '#141414',
    fontFamily: '"Roboto Variable", system-ui, sans-serif',
    headings: { fontFamily: '"Figtree Variable", system-ui, sans-serif', fontWeight: '600' },
    radius: { xs: '0.25rem', sm: '0.375rem', md: '0.5rem', lg: '0.625rem', xl: '0.875rem' },
    defaultRadius: 'md',
  },
})
