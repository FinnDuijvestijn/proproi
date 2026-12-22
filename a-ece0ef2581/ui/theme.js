// Runs before the page is drawn, so a dark screen never flashes white.
try {
  const saved = localStorage.getItem('proproi-theme');
  document.documentElement.dataset.theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
} catch { document.documentElement.dataset.theme = 'light'; }
// The phone's status bar takes the colour of the page.
window.barColour = () => {
  const dark = document.documentElement.dataset.theme === 'dark';
  document.querySelector('meta[name=theme-color]').content = dark ? '#0F1916' : '#E7ECEA';
};
window.barColour();
