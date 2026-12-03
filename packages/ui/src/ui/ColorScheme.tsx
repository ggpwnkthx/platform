import { ActionIcon, type ActionIconProps } from '@mantine/core'
import { Moon, Sun } from 'lucide-react'
import { useColorScheme } from './ThemeProvider.tsx'

/**
 * The button that turns the page from light to dark and back. It says what it will do,
 * in words, for the picture alone says it to those who see it.
 */
export function ColorSchemeToggle(props: ActionIconProps) {
  const { scheme, toggle } = useColorScheme()
  const to = scheme === 'light' ? 'dark' : 'light'
  return (
    <ActionIcon
      {...props}
      variant={props.variant ?? 'subtle'}
      size={props.size ?? 'sm'}
      onClick={toggle}
      aria-label={`${to === 'dark' ? 'Dark' : 'Light'} mode`}
      title={`${to === 'dark' ? 'Dark' : 'Light'} mode`}
    >
      {scheme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
    </ActionIcon>
  )
}
