import { Group, MantineProvider, Text } from '@mantine/core'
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
    <MantineProvider theme={mantine} withCssVariables={false} withGlobalClasses={false}>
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
