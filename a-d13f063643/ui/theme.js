// Runs before the page is drawn, so a dark screen never flashes white. No choice saved: follow the device.
(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)'), root = document.documentElement;
  const saved = () => { try { return localStorage.getItem('proproi-theme'); } catch { return null; } };
  window.themeNow = () => saved() || 'auto';
  window.applyTheme = () => {
    root.dataset.theme = saved() || (dark.matches ? 'dark' : 'light');
    document.querySelector('meta[name=theme-color]').content = root.dataset.theme === 'dark' ? '#000000' : '#FFFFFF';
  };
  window.applyTheme();
  dark.addEventListener('change', window.applyTheme);
})();
