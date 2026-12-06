/* Apply saved theme (dark default) and language before first paint to avoid FOUC. */
(function () {
  'use strict';

  var root = document.documentElement;
  var savedTheme = null;
  var savedLang = null;

  try {
    savedTheme = localStorage.getItem('rjoct.theme');
  } catch (e) {
    /* private mode / blocked storage */
  }

  var theme = savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'dark';
  root.setAttribute('data-theme', theme);

  var colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute('content', theme);
  }

  var themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', theme === 'light' ? '#f5f4f0' : '#0a0b0d');
  }

  try {
    savedLang = localStorage.getItem('rjoct.lang');
  } catch (e) {
    /* ignore */
  }

  root.lang = savedLang === 'en' ? 'en' : 'zh-CN';

  var reduceMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduceMotion) {
    root.classList.add('m-enter');
    window.setTimeout(function () {
      root.classList.add('m-enter-done');
      root.classList.remove('m-enter');
    }, 700);
  }
})();
