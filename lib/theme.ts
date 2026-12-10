const themeKey = 'notes-theme';

export function restoreTheme() {
  try {
    applyTheme(localStorage.getItem(themeKey) === 'dark');
  } catch {
    // Keep the default theme if browser storage is unavailable.
  }
}

export function chooseTheme(dark: boolean) {
  applyTheme(dark);
  try {
    localStorage.setItem(themeKey, dark ? 'dark' : 'light');
  } catch {
    // The chosen theme still applies for the open page.
  }
}

function applyTheme(dark: boolean) {
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  const background = getComputedStyle(root)
    .getPropertyValue('--background')
    .trim();
  if (background)
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', background);
}
