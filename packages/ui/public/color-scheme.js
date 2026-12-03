// The colour scheme, before the page's own scripts run: the reader's choice, if they have
// made one, and their system's if they have not. The page's theme reads the same key, and
// the stylesheet asks the system while the page has not said otherwise.
//
// The site's policy says `script-src 'self'`, so this is a file of its own and not a
// script written into the document.
try {
  const chosen = window.localStorage.getItem('mantine-color-scheme-value')
  if (chosen === 'light' || chosen === 'dark')
    document.documentElement.setAttribute('data-mantine-color-scheme', chosen)
} catch {
  // A reader who cannot be remembered follows their system.
}
