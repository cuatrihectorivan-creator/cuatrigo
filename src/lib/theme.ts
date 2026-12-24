export type Theme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'cuatrigo-theme'

export function getInitialTheme(): Theme {
  if (typeof window === 'undefined') {
    return 'light'
  }

  const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY)
  const theme: Theme = storedTheme === 'dark' ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme
  return theme
}
