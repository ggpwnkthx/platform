import { createTheme, Drawer, Modal, Notification } from '@mantine/core'

/**
 * The one look of the interface: Mantine's components, in one theme. Nothing is styled at
 * the point of use; a page is made of components and their props.
 *
 * The theme's CSS variables are a file (`theme.css`), not a `<style>` Mantine writes at run
 * time, so the site's policy can say `style-src 'self'`. The two name the same primary
 * colour and fonts; a test holds them together.
 */
export const primaryColor = 'indigo'
export const theme = createTheme({
  primaryColor,
  primaryShade: 7,
  fontFamily: 'Inter Variable, system-ui, sans-serif',
  fontFamilyMonospace: 'JetBrains Mono, ui-monospace, monospace',
  defaultRadius: 'sm',
  headings: { fontFamily: 'Inter Variable, system-ui, sans-serif', fontWeight: '600' },
  components: {
    // A scroll lock writes a <style> into the document: a dialog leaves the page's scroll alone.
    Modal: Modal.extend({
      defaultProps: { lockScroll: false, closeButtonProps: { 'aria-label': 'Close' } },
    }),
    Notification: Notification.extend({
      defaultProps: { closeButtonProps: { 'aria-label': 'Close' } },
    }),
    Drawer: Drawer.extend({
      defaultProps: { lockScroll: false, closeButtonProps: { 'aria-label': 'Close' } },
    }),
  },
})
