import {
  Group,
  MantineProvider,
  Text,
  useComputedColorScheme,
  useMantineContext,
} from '@mantine/core'
import { createContext, type ReactNode, useContext, useEffect, useMemo } from 'react'
import { mantineThemeOf, platformName, type SiteTheme } from '../theme.ts'

/** The name and the logo the interface goes by: the site's, or the platform's. */
export interface Brand {
  name: string
  logo?: string
}
const BrandContext = createContext<Brand>({ name: platformName })

/** The brand of the site the page is in. */
export const useBrand = (): Brand => useContext(BrandContext)

/** The scheme a page is drawn in: the reader's, or their system's. */
export type Scheme = 'light' | 'dark'

/** The colour scheme of the page: the ground it is drawn on, and how to change it. */
export interface ColorScheme {
  /** The scheme in force now: light or dark. */
  scheme: Scheme
  /** The reader's choice: light, dark, or their system's (auto). */
  choice: Scheme | 'auto'
  /** The reader's choice, and then the scheme in force. */
  choose: (choice: Scheme | 'auto') => void
  /** The other scheme: what the button in the header turns the page to. */
  toggle: () => void
}

/**
 * The page's colour scheme. The reader's choice is remembered (Mantine's own key, so the
 * page's script and the interface agree on it), and until they choose one the page
 * follows their system.
 */
export const useColorScheme = (): ColorScheme => {
  const { colorScheme, setColorScheme } = useMantineContext()
  const scheme = useComputedColorScheme('light')
  return {
    scheme,
    choice: colorScheme,
    choose: setColorScheme,
    toggle: () => setColorScheme(scheme === 'light' ? 'dark' : 'light'),
  }
}

/**
 * The interface's look: Mantine, in the platform's theme with the site's laid over it, and
 * the site's name, logo and icon. The CSS variables of the same theme are a file the build
 * writes (`themeCss`), so MantineProvider writes no `<style>`, nor its global classes.
 */
export function ThemeProvider({
  theme,
  children,
}: {
  theme?: SiteTheme | null
  children: ReactNode
}) {
  const mantine = useMemo(() => mantineThemeOf(theme), [theme])
  const brand = useMemo(
    () => ({ name: theme?.name ?? platformName, logo: theme?.logo }),
    [theme?.name, theme?.logo]
  )
  useEffect(() => {
    document.title = brand.name
  }, [brand.name])
  useEffect(() => {
    if (!theme?.favicon) return
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!icon) return
    const was = { href: icon.href, type: icon.type }
    icon.href = theme.favicon
    icon.removeAttribute('type')
    return () => {
      icon.href = was.href
      icon.type = was.type
    }
  }, [theme?.favicon])
  return (
    <MantineProvider
      theme={mantine}
      withCssVariables={false}
      withGlobalClasses={false}
      // Until the reader chooses, the page follows their system.
      defaultColorScheme="auto"
    >
      <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>
    </MantineProvider>
  )
}

/** The site's logo and name, as the header and the sign-in show them. */
export function BrandMark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const { name, logo } = useBrand()
  return (
    <Group gap="xs" wrap="nowrap">
      {logo && <img src={logo} alt="" className={`brand-logo ${size}`} />}
      <Text fw={700} size={size}>
        {name}
      </Text>
    </Group>
  )
}
