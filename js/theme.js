// Звичайний скрипт, а не модуль: колір має бути відомий до першого малювання екрана.
(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const saved = () => { try { return localStorage.getItem('theme') || 'auto'; } catch { return 'auto'; } };
  const apply = (choice = saved()) => {
    const on = choice === 'dark' || (choice !== 'light' && dark.matches);
    document.documentElement.dataset.theme = on ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]').content = on ? '#0d1a26' : '#eef3f6';
  };
  apply();
  dark.addEventListener('change', () => apply());
  window.appTheme = {
    get: saved,
    set(choice) { try { localStorage.setItem('theme', choice); } catch { /* приватний режим */ } apply(choice); },
  };
})();
