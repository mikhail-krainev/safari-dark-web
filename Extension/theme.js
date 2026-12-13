(() => {
  // Match the popup's site exception even in cross-origin and srcdoc frames.
  const ancestors = location.ancestorOrigins;
  const outer = ancestors?.[ancestors.length - 1];
  const site = 'off:' + (/^https?:/.test(outer) ? new URL(outer).hostname : location.hostname);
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

  const marker = 'data-sdw';
  const neutralRange = 30;
  const lightSurface = 160;
  const lightText = 150;
  const batchSize = 512;
  const pending = new Set();
  const colors = new Map();
  let converter;
  const surfaces = new WeakMap();
  let frame = 0;

  function color(value) {
    if (value === 'rgba(0, 0, 0, 0)' || value === 'none') return null;
    if (colors.has(value)) return colors.get(value);
    let channels;
    if (value.startsWith('rgb')) {
      channels = value.match(/[\d.]+/g).map(Number);
    } else {
      // WebKit can keep wide-gamut and OKLCH colors in their native notation.
      if (!CSS.supports('color', value)) return null;
      converter ??= new OffscreenCanvas(1, 1).getContext('2d', {willReadFrequently: true});
      converter.clearRect(0, 0, 1, 1);
      converter.fillStyle = value;
      converter.fillRect(0, 0, 1, 1);
      const pixel = converter.getImageData(0, 0, 1, 1).data;
      channels = [pixel[0], pixel[1], pixel[2], pixel[3] / 255];
    }
    const [r, g, b, alpha = 1] = channels;
    if (!alpha) return null;
    const result = {
      alpha, level: .213 * r + .715 * g + .072 * b,
      neutral: Math.max(r, g, b) - Math.min(r, g, b) <= neutralRange,
      blue: b > r && b > g
    };
    colors.set(value, result);
    return result;
  }

  function lightBackground(bg) {
    return bg?.neutral && bg.alpha >= .85 && bg.level >= lightSurface;
  }

  function classify(node, parent) {
    const css = getComputedStyle(node);
    // During hover transitions the computed color can still be transparent.
    let background = css.backgroundColor;
    if (surfaces.has(node) && css.transitionDuration !== '0s') {
      const transition = node.getAnimations().find(animation =>
        animation.transitionProperty === 'background-color' && !animation.effect?.pseudoElement);
      background = transition?.effect?.getKeyframes().at(-1)?.backgroundColor ?? background;
    }
    const bg = color(background);
    const fg = color(css.color);
    const flags = [];
    let surface = parent;
    // Transparent overlays and image backgrounds keep their original contrast.
    if (node instanceof SVGSVGElement && node.matches('[class*="qr" i], [aria-label*="qr" i]')) {
      flags.push('paper');
      surface = 'original';
    } else if (css.backgroundImage !== 'none') {
      surface = 'image';
    } else if (bg && bg.alpha >= .85) {
      if (lightBackground(bg)) {
        flags.push(node === document.body || bg.level >= 252 ? 'base' : 'panel');
        surface = 'dark';
      } else {
        surface = bg.level >= lightSurface ? 'light' : 'original';
      }
    } else if (bg && bg.alpha < .2 && bg.level < darkThreshold && parent === 'dark') {
      // A faint dark wash separates form controls on a light page.
      flags.push('wash');
    } else if (bg && bg.level < darkThreshold) {
      surface = 'original';
    }
    surfaces.set(node, surface);

    if (surface === 'light') {
      // Explicitly restore dark ink when a bright banner inherits page text.
      if (fg?.neutral && (fg.level < lightText || parent === 'dark')) flags.push('black');
    }
    if (surface === 'dark') {
      if (fg?.neutral && fg.level < lightText) {
        flags.push(fg.level < 70 && fg.alpha > .75 ? 'ink' : 'muted');
      } else if (fg?.blue && fg.level < 85) {
        flags.push('link');
      }
      if (node instanceof SVGElement) {
        for (const prop of ['fill', 'stroke']) {
          const paint = color(css[prop]);
          if (paint?.neutral && paint.level < darkThreshold) flags.push(prop);
        }
      } else {
        for (const side of ['before', 'after']) {
          const pseudo = getComputedStyle(node, '::' + side);
          if (pseudo.content === '""' && pseudo.backgroundImage === 'none' &&
              lightBackground(color(pseudo.backgroundColor))) flags.push(side);
        }
        if (node.matches('input, textarea')) flags.push('field');
        if (node.matches('img:is([class*="logo" i],[alt*="logo" i],[src*="logo" i])')) flags.push('logo');
        if (css.borderTopWidth !== '0px') {
          const edge = color(css.borderTopColor);
          if (edge?.neutral && edge.level > lightSurface) flags.push('edge');
        }
      }
    }
    return flags.join(' ');
  }

  // Group style reads before writes. Do not retain detached nodes between batches.
  function paint(nodes) {
    const changes = [];
    for (const node of nodes) {
      if (!(node instanceof HTMLElement || node instanceof SVGElement)) continue;
      const flags = classify(node, surfaces.get(node.parentElement) || 'dark');
      if (flags) changes.push([node, flags]);
    }
    colors.clear();
    for (const [node, flags] of changes) node.setAttribute(marker, flags);
  }

  // CSS hover changes do not trigger MutationObserver. Recheck only the
  // elements entering or leaving the hover chain, without scanning descendants.
  function updateHover(event) {
    if (!document.documentElement?.hasAttribute(dark)) return;
    const nodes = [];
    for (let node = event.target; node && node !== document.body; node = node.parentElement) {
      if (event.relatedTarget instanceof Node && node.contains(event.relatedTarget)) break;
      if (surfaces.has(node)) nodes.push(node);
    }
    for (const node of nodes) node.removeAttribute(marker);
    paint(nodes.reverse());
  }
  document.addEventListener('mouseover', updateHover, true);
  document.addEventListener('mouseout', updateHover, true);

  // Process parents first. Limit style calculations during large live updates.
  function flush() {
    frame = 0;
    const nodes = [];
    for (const node of pending) {
      pending.delete(node);
      if (!node.isConnected) continue;
      if (pending.has(node.parentElement)) continue;
      nodes.push(node);
      for (const child of node.children) pending.add(child);
      if (nodes.length >= batchSize) break;
    }
    for (const node of nodes) node.removeAttribute(marker);
    paint(nodes);
    if (pending.size) frame = requestAnimationFrame(flush);
  }

  const additions = new MutationObserver(records => {
    if (document.hidden) {
      additions.disconnect();
      pending.clear();
      document.addEventListener('visibilitychange', configure, {once: true});
      return;
    }
    for (const record of records) {
      for (const node of record.addedNodes) {
        // Blank frames can receive their first body styles after DOMContentLoaded.
        if (node instanceof HTMLStyleElement && location.protocol === 'about:') {
          apply();
          return;
        }
        if (node.nodeType === Node.ELEMENT_NODE && node.isConnected) pending.add(node);
      }
    }
    if (pending.size && !frame) frame = requestAnimationFrame(flush);
  });

  function apply() {
    const root = document.documentElement;
    if (!(root instanceof HTMLElement)) return;
    additions.disconnect();
    cancelAnimationFrame(frame);
    frame = 0;
    pending.clear();
    root.removeAttribute(dark);
    root.removeAttribute(clear);
    if (surfaces.has(document.body)) {
      for (const node of document.querySelectorAll('[data-sdw]')) node.removeAttribute(marker);
      surfaces.delete(document.body);
    }
    colors.clear();
    if (!enabled) return;

    const css = getComputedStyle(root);
    const base = color(css.backgroundColor);
    const body = document.body;
    const surface = (body && color(getComputedStyle(body).backgroundColor)) || base;
    const nativeScheme = css.colorScheme.split(' ');
    const usesDark = nativeScheme.includes('dark') &&
      (matchMedia(darkQuery).matches || !nativeScheme.includes('light'));
    if (!surface ? usesDark : surface.level < darkThreshold) return;
    if (body) {
      pending.add(body);
      flush();
    }
    root.toggleAttribute(clear, !base || (base.neutral && base.level >= lightSurface));
    root.setAttribute(dark, tone);
    if (body) additions.observe(body, {childList: true, subtree: true});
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
    const next = settings.enabled !== false && !settings[site];
    if (enabled && next && document.documentElement?.hasAttribute(dark) &&
        document.documentElement.getAttribute(dark) !== tone) {
      document.documentElement.setAttribute(dark, tone);
      return;
    }
    enabled = next;
    configure();
  }

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && ('enabled' in changes || 'tone' in changes || site in changes)) refresh();
  });
  document.addEventListener('DOMContentLoaded', configure, {once: true});

  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  matchMedia(darkQuery).addEventListener('change', apply);
  refresh();
})();
