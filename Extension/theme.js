(() => {
  const site = 'off:' + location.hostname;
  const dark = 'data-sdw-dark';
  const clear = 'data-sdw-clear';
  const darkQuery = '(prefers-color-scheme: dark)';
  const darkThreshold = 120;
  function themeClasses(value) {
    return (value || '').split(/\s+/).filter(name => /dark|light|theme|night|day-mode/i.test(name)).join(' ');
  }

  const observer = new MutationObserver(records => {
    // Ignore unrelated classes such as scroll position and menu state.
    for (const {target, attributeName, oldValue} of records) {
      if (attributeName !== 'class' ||
          themeClasses(oldValue) !== themeClasses(target.className)) {
        apply();
        break;
      }
    }
  });
  let enabled = false;
  let tone = 'black';
  let revision = 0;

  function background(node) {
    if (!node) return null;
    const value = getComputedStyle(node).backgroundColor;
    if (!value.startsWith('rgb')) return null;
    const [r, g, b, alpha = 1] = value.match(/[\d.]+/g).map(Number);
    return alpha < 0.5 ? null : .213 * r + .715 * g + .072 * b;
  }

  function apply() {
    const root = document.documentElement;
    if (!root || !(root instanceof HTMLElement)) return;
    root.removeAttribute(dark);
    root.removeAttribute(clear);
    if (!enabled) return;

    const base = background(root);
    const body = document.body;
    const surface = background(body) ?? base;
    const nativeScheme = getComputedStyle(root).colorScheme.split(' ');
    const usesDark = nativeScheme.includes('dark') &&
      (matchMedia(darkQuery).matches || !nativeScheme.includes('light'));
    if (surface === null ? usesDark : surface < darkThreshold) return;
    root.toggleAttribute(clear, base === null);
    root.setAttribute(dark, tone);
  }

  function configure() {
    observer.disconnect();
    apply();
    if (!enabled) return;
    // Watch only theme switches on the two outer elements, never the subtree.
    for (const node of [document.documentElement, document.body]) {
      if (node) observer.observe(node, {
        attributeOldValue: true,
        attributeFilter: ['class', 'data-theme', 'data-color-mode', 'data-bs-theme']
      });
    }
  }

  async function refresh() {
    const request = ++revision;
    const settings = await browser.storage.local.get(['enabled', 'tone', site]);
    if (request !== revision) return;
    tone = ['coal', 'graphite'].includes(settings.tone) ? settings.tone : 'black';
    enabled = settings.enabled !== false && !settings[site];
    configure();
  }

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && ('enabled' in changes || 'tone' in changes || site in changes)) refresh();
  });
  document.addEventListener('DOMContentLoaded', configure, {once: true});
  window.addEventListener('load', apply, {once: true});
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  matchMedia(darkQuery).addEventListener('change', apply);
  refresh();
})();
