(() => {
  // Match the popup's site exception even in cross-origin and srcdoc frames.
  const api = globalThis.browser ?? globalThis.chrome;
  const ancestors = location.ancestorOrigins;
  const outer = ancestors?.[ancestors.length - 1];
  const site = 'off:' + (/^https?:/.test(outer) ? new URL(outer).hostname : location.hostname);
  const dark = 'data-sdw-dark';
  const clear = 'data-sdw-clear';
  const darkQuery = '(prefers-color-scheme: dark)';
  const forced = matchMedia('(forced-colors: active)');
  const darkThreshold = 120;

  function themeClasses(value) {
    return (value || '').split(/\s+/).filter(name => /dark|light|theme|night|day-mode/i.test(name)).join(' ');
  }

  // Scroll engines often update only geometry on a large ancestor each frame.
  // Never strip/repaint descendants for transform or a coordinate variable.
  const previousStyle = document.createElement('span').style;
  function paintStyleChanged(node, oldText) {
    previousStyle.cssText = oldText || '';
    const current = node.style;
    for (const key of new Set([...previousStyle, ...current])) {
      const a = previousStyle.getPropertyValue(key), b = current.getPropertyValue(key);
      if (a === b && previousStyle.getPropertyPriority(key) === current.getPropertyPriority(key)) continue;
      if (key.startsWith('--')) {
        const coordinate = /(?:scroll|translate|offset|pointer|mouse|viewport|progress)/i.test(key);
        const length = /^\s*-?(?:\d+(?:\.\d*)?|\.\d+)(?:px|%|rem|em|vw|vh)?\s*$/;
        if (!coordinate || ![a,b].every(v => !v || length.test(v))) return true;
      } else if (/color|background|border|shadow|opacity|filter|visibility|appearance|animation|transition|^fill$|^stroke$|^all$/i.test(key)) return true;
    }
    return false;
  }

  const observer = new MutationObserver(records => {
    // Ignore unrelated classes such as scroll position and menu state.
    for (const {target, attributeName, oldValue} of records) {
      if (attributeName === 'style' && !paintStyleChanged(target, oldValue)) continue;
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
  const neutralRange = 14;
  const lightSurface = 160;
  const lightText = 150;
  const batchSize = 512;
  const pending = new Set();
  const colors = new Map();
  let converter;
  const surfaces = new WeakMap();
  const backdrops = new WeakMap();
  let frame = 0;
  let recheck = 0;

  // A constructed sheet is local to this document. Adopt the SAME rules in every
  // accessible tree, without inserting DOM nodes, fetching files or altering page CSS.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`@media screen {
  [data-sdw][data-sdw~="base"] { background-color: var(--sdw-base) !important }
  [data-sdw][data-sdw~="panel"] { background-color: var(--sdw-panel) !important }
  [data-sdw][data-sdw~="before"]::before,
  [data-sdw][data-sdw~="after"]::after { background-color: var(--sdw-base) !important }
  [data-sdw][data-sdw~="before-ink"]::before,
  [data-sdw][data-sdw~="after-ink"]::after { color: #ebebed !important }
  [data-sdw][data-sdw~="wash"] { background-color: rgb(255 255 255 / 8%) !important }
  [data-sdw][data-sdw~="ink"] { color: #ebebed !important }
  [data-sdw][data-sdw~="muted"] { color: #b2b4ba !important }
  [data-sdw][data-sdw~="black"] { color: #111 !important }
  [data-sdw][data-sdw~="edge"] { border-color: #48494e !important }
  [data-sdw][data-sdw~="paper"] { background-color: white !important }
  [data-sdw][data-sdw~="field"]::placeholder { color: #a4a6ad !important }
  ${Array.from({length: 24}, (_, i) =>
    `[data-sdw][data-sdw~="h${i}"] { color: hsl(${i*15} 78% 78%) !important }`).join('\n')}
  [data-sdw][data-sdw~="glass"] { background-color: rgb(40 42 48 / 75%) !important }
}`);
  const trees = new Set();
  const treeOptions = {subtree: true, childList: true, attributes: true,
    attributeOldValue: true, attributeFilter: ['style','class','hidden','open','disabled','checked','aria-expanded','aria-selected','aria-pressed','data-state','data-theme']};
  const parentOf = node => node.assignedSlot || node.parentElement || node.getRootNode().host;

  // attachShadow itself doesn't mutate the light DOM. A previously mounted
  // custom element can therefore gain a root without notifying our observers.
  // The page's registry may be in a different content-script world: also check
  // *only those hosts*, at bounded intervals, never poll the whole document.
  const upgrades = new Map();
  const registered = new Set();
  let upgradeTimer = 0;
  const maxUpgradeHosts = 1500;
  function checkUpgrades() {
    upgradeTimer = 0;
    for (const [host, deadline] of upgrades) {
      if (!host.isConnected || performance.now() > deadline) upgrades.delete(host);
      else if (host.shadowRoot) { upgrades.delete(host); schedule(host); }
    }
    if (upgrades.size) upgradeTimer = setTimeout(checkUpgrades, 650);
  }
  function watchUpgrade(host) {
    if (!host.localName.includes('-') || upgrades.has(host) || upgrades.size >= maxUpgradeHosts) return;
    upgrades.set(host, performance.now() + 8000);
    const tag = host.localName;
    // Some browser extension worlds intentionally expose no element registry.
    const registry = globalThis.customElements;
    if (typeof registry?.whenDefined === 'function' && !registered.has(tag) && registered.size < 512) {
      registered.add(tag);
      Promise.resolve().then(() => registry.whenDefined(tag)).then(() => {
        // Only queue this host type; construction callbacks finish first.
        if (!enabled || !trees.has(document)) return;
        for (const [el] of upgrades) if (el.localName === tag && el.shadowRoot) {
          upgrades.delete(el); schedule(el);
        }
      }).catch(() => {});
    }
    if (!upgradeTimer) upgradeTimer = setTimeout(checkUpgrades, 200);
  }

  function attachTree(tree) {
    if (trees.has(tree)) return;
    trees.add(tree);
    tree.adoptedStyleSheets = [...tree.adoptedStyleSheets, sheet];
    if (tree !== document) {
      additions.observe(tree, treeOptions);
      tree.addEventListener('slotchange', slotUpdate);

    }
  }
  function detachTree(tree) {
    tree.removeEventListener('slotchange', slotUpdate);
    tree.adoptedStyleSheets = tree.adoptedStyleSheets.filter(s => s !== sheet);
    for (const node of tree.querySelectorAll('[data-sdw]')) node.removeAttribute(marker);
    trees.delete(tree);
  }
  function slotUpdate(event) {
    if (event.target instanceof HTMLSlotElement) schedule(event.target);
  }
  function schedule(node) {
    if (!node?.isConnected) return;
    pending.add(node);
    if (!frame) frame = requestAnimationFrame(flush);
  }

  function color(value) {
    if (!value || value === 'rgba(0, 0, 0, 0)' || value === 'none') return null;
    if (colors.has(value)) return colors.get(value);
    let channels;
    if (value.startsWith('rgb')) {
      channels = value.match(/[\d.]+/g)?.map(Number);
      if (!channels || channels.length < 3) return null;
    } else {
      // WebKit can keep wide-gamut and OKLCH colors in their native notation.
      if (!CSS.supports('color', value)) return null;
      if (!converter) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        converter = canvas.getContext('2d', {willReadFrequently: true});
        if (!converter) return null;
      }
      converter.clearRect(0, 0, 1, 1);
      converter.fillStyle = value;
      converter.fillRect(0, 0, 1, 1);
      const pixel = converter.getImageData(0, 0, 1, 1).data;
      channels = [pixel[0], pixel[1], pixel[2], pixel[3] / 255];
    }
    const [r, g, b, alpha = 1] = channels;
    if (!alpha) return null;
    const result = {
      r, g, b, alpha, level: .213 * r + .715 * g + .072 * b,
      neutral: Math.max(r, g, b) - Math.min(r, g, b) <= neutralRange,
      blue: b > r && b > g,
      lum: [r, g, b].reduce((sum, c, i) => {
        c /= 255; return sum + [.2126,.7152,.0722][i] * (c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4);
      }, 0)
    };
    colors.set(value, result);
    return result;
  }

  function lightBackground(bg) {
    return bg?.neutral && bg.alpha >= .85 && bg.level >= lightSurface;
  }

  function over(fg, bg) {
    if (!fg || !bg || fg.alpha === 1) return fg || bg;
    const channel = k => Math.round(fg[k] * fg.alpha + bg[k] * (1 - fg.alpha));
    return color(`rgb(${channel('r')}, ${channel('g')}, ${channel('b')})`);
  }

  function ratio(fg, bg) {
    if (!fg || !bg) return Infinity;
    const a = over(fg, bg).lum, b = bg.lum;
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  }

  // Retain the semantic hue, including green success, red errors, violet
  // visited links and syntax colors. Bucket CSS rules, never individual nodes.
  function inkFlag(fg) {
    const {r,g,b} = fg;
    const max = Math.max(r,g,b), delta = max - Math.min(r,g,b);
    if (!delta) return 'ink';
    const hue = max === r ? (g-b)/delta : max === g ? (b-r)/delta + 2 : (r-g)/delta + 4;
    return 'h' + ((Math.round(hue * 4) % 24 + 24) % 24);
  }
  // A positioned control may be drawn over a sibling instead of its DOM
  // parent (e.g. a copy button over a slotted code block). Inspect a bounded
  // number of preceding painted boxes, even when the control is offscreen.
  function siblingBackdrop(node, css) {
    if (css.position !== 'absolute' && css.position !== 'fixed') return null;
    // Frameworks may delegate accessibility attributes from the host to its
    // shadow button. Identify the actual control, not just a CSS attribute match.
    if (!(node.getAttribute('aria-label') !== null || node.getAttribute('role') === 'button' ||
          ['button','a','input','select'].includes(node.localName) || node.shadowRoot?.querySelector('button'))) return null;
    let rect, checked = 0;
    for (let sib = node.previousElementSibling; sib && checked < 8; sib = sib.previousElementSibling) {
      checked++;
      const items = sib instanceof HTMLSlotElement ? sib.assignedElements({flatten:true}).slice(-6).reverse() : [sib];
      for (const item of items) {
        const style = getComputedStyle(item);
        const bg = color(style.backgroundColor);
        if (!bg || bg.alpha < .85 || style.backgroundImage !== 'none' || style.visibility !== 'visible') continue;
        rect ??= node.getBoundingClientRect();
        const r = item.getBoundingClientRect(), x = rect.x + rect.width/2, y = rect.y + rect.height/2;
        if (r.width <= 0 || r.height <= 0 || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
        if (backdrops.has(item)) return backdrops.get(item);
        // A neutral surface may still be queued for darkening. Do not
        // compensate for a light surface that won't exist after this batch.
        if (!lightBackground(bg)) return bg;
      }
    }
    return null;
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
    const lockedBg = node.style?.getPropertyPriority('background-color') === 'important';
    const lockedInk = node.style?.getPropertyPriority('color') === 'important' && fg && fg.lum < .19;
    // A solid, explicitly painted empty chip/cell represents a color, not paper.
    const swatch = !!node.style?.backgroundColor && !node.firstElementChild && !node.textContent.trim() && node.matches('td,th,span,i,li,div') && !node.isContentEditable;
    const ancestor = parentOf(node);
    const baseColor = color(tone === 'graphite' ? 'rgb(32,32,32)' : tone === 'coal' ? 'rgb(16,16,16)' : 'rgb(0,0,0)');
    const panelColor = color(tone === 'graphite' ? 'rgb(48,49,52)' : tone === 'coal' ? 'rgb(36,37,40)' : 'rgb(21,22,25)');
    const behind = !bg && css.backgroundImage === 'none' ? siblingBackdrop(node,css) : null;
    const under = behind || (backdrops.has(ancestor) ? backdrops.get(ancestor) : baseColor);
    if (behind) parent = behind.lum >= .35 ? 'light' : behind.lum <= .04 ? 'dark' : 'original';
    let backdrop = over(bg, under);
    let surface = parent;
    // Transparent overlays and image backgrounds keep their original contrast.
    if (node instanceof SVGSVGElement) {
      const chart = (node.clientWidth >= 80 || node.viewBox.baseVal.width >= 80) && node.querySelector('text');
      if (!bg && css.backgroundImage === 'none' && parent === 'dark' &&
          (chart || node.matches('[class*="qr" i], [aria-label*="qr" i]'))) {
        flags.push('paper');
        backdrop = color('rgb(255,255,255)');
        if (chart) flags.push('black');
      }
      if (!bg && !chart && !flags.length && parent === 'dark' && fg && ratio(fg,under) < 4.5) {
        flags.push(fg.neutral ? 'ink' : inkFlag(fg));
      }
      surfaces.set(node, 'original');
      backdrops.set(node, backdrop);
      return flags.join(' ');
    } else if (css.backgroundImage !== 'none') {
      // Keep image pixels/stops. Uniformly light gradients need dark ink even
      // when the surrounding article has switched from black text to white.
      const stops = css.backgroundImage.match(/rgba?\([^()]*\)/g)?.map(color);
      surface = !css.backgroundImage.includes('url(') && stops?.length >= 2 &&
        stops.every(c => c && c.alpha >= .85 && c.lum > .45) ? 'light' : 'image';
      backdrop = surface === 'light' ? stops.reduce((a,b) => a.lum < b.lum ? a : b) : null;
    } else if (bg && bg.alpha >= .85) {
      if (lightBackground(bg) && !swatch && !lockedBg && !lockedInk) {
        flags.push(node === document.body || bg.level >= 252 ? 'base' : 'panel');
        backdrop = flags.includes('base') ? baseColor : panelColor;
        surface = 'dark';
      } else {
        surface = bg.level >= lightSurface ? 'light' : 'original';
      }
    } else if (bg?.neutral && bg.alpha >= .35 && bg.level >= lightSurface && parent === 'dark') {
      flags.push('glass'); surface = 'dark'; backdrop = over(color('rgba(40,42,48,.75)'),under);
    } else if (bg && bg.alpha < .2 && bg.level < darkThreshold && parent === 'dark') {
      // A faint dark wash separates form controls on a light page.
      flags.push('wash'); backdrop = over(color('rgba(255,255,255,.08)'),under);
    } else if (bg && bg.level < darkThreshold) {
      surface = 'original';
    }
    surfaces.set(node, surface);
    backdrops.set(node, backdrop);

    if (surface === 'light') {
      // Explicitly restore dark ink when a bright banner inherits page text.
      if (fg && (fg.neutral || fg.lum > .25 || parent !== 'light' &&
          ancestor instanceof Element && css.color === getComputedStyle(ancestor).color)) flags.push('black');
    }
    if (surface === 'dark') {
      if (lockedInk && !bg && css.backgroundImage === 'none') {
        flags.push('paper', 'black');
        surface = 'light';
        surfaces.set(node, surface);
        backdrops.set(node, color('rgb(255,255,255)'));
      } else if (fg?.neutral && fg.level < lightText) {
        flags.push(fg.level < 70 && fg.alpha > .75 ? 'ink' : 'muted');
      } else if (fg && !fg.neutral && ratio(fg, backdrop) < 4.5) {
        flags.push(inkFlag(fg));
      }
      if (!(node instanceof SVGElement)) {
        for (const side of ['before', 'after']) {
          const pseudo = getComputedStyle(node, '::' + side);
          if (pseudo.content !== 'none' && pseudo.content !== 'normal' && pseudo.backgroundImage === 'none' &&
              lightBackground(color(pseudo.backgroundColor))) {
            flags.push(side);
            if (color(pseudo.color)?.lum < .28) flags.push(side + '-ink');
          }
        }
        if (node.matches('input, textarea')) flags.push('field');
        if (css.borderTopWidth !== '0px') {
          const edge = color(css.borderTopColor);
          if (edge?.neutral && edge.level > lightSurface) flags.push('edge');
        }
      }
    }
    if (surface === 'original' && backdrop && fg && ratio(fg, backdrop) < 4.5 &&
        !swatch && !node.matches('svg,img,picture,video,audio,canvas,object,embed')) {
      flags.push(backdrop.lum > .18 ? 'black' : fg.neutral ? 'ink' : inkFlag(fg));
    }
    return flags.join(' ');
  }

  // Group style reads before writes. Do not retain detached nodes between batches.
  function paint(nodes) {
    const changes = [];
    for (const node of nodes) {
      if (!(node instanceof HTMLElement || node instanceof SVGElement)) continue;
      if (node.shadowRoot) attachTree(node.shadowRoot);
      else if (node instanceof HTMLElement) watchUpgrade(node);
      const flags = classify(node, surfaces.get(parentOf(node)) || 'dark');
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
    for (let node = event.composedPath()[0]; node instanceof Element && node !== document.body; node = parentOf(node)) {
      if (event.relatedTarget instanceof Node && node.contains(event.relatedTarget)) break;
      if (surfaces.has(node)) nodes.push(node);
    }
    for (const node of nodes) node.removeAttribute(marker);
    paint(nodes.reverse());
    // A parent :hover selector can restyle its descendants without a DOM mutation.
    const branch = nodes.find(n => n.matches('a,button,label,li,article,[role],input,select,textarea,summary')) || event.target;
    if (branch instanceof Element && branch !== document.body && branch !== document.documentElement) schedule(branch);
  }
  document.addEventListener('mouseover', updateHover, true);
  document.addEventListener('mouseout', updateHover, true);

  // Process parents first. Limit style calculations during large live updates.
  function flush() {
    frame = 0;
    const nodes = [];
    for (const node of pending) {
      pending.delete(node);
      if (!node.isConnected || node.ownerSVGElement) continue;
      nodes.push(node);
      // SVG, canvas and replaced media are authored artwork, not page surfaces.
      if (!node.matches('svg,canvas,img,picture,video,audio,object,embed,iframe')) {
        for (const child of node.children) pending.add(child);
        if (node.shadowRoot) for (const child of node.shadowRoot.children) pending.add(child);
        if (node instanceof HTMLSlotElement) for (const child of node.assignedElements({flatten:true})) pending.add(child);
      }
      if (nodes.length >= batchSize) break;
    }
    for (const node of nodes) node.removeAttribute(marker);
    paint(nodes);
    if (pending.size) frame = requestAnimationFrame(flush);
  }

  const additions = new MutationObserver(records => {
    let removed = false;
    for (const record of records) {
      if (record.type === 'attributes') {
        // The outer theme observer handles root/body mode switches. Ignore a
        // body scroll class churn rather than rescanning a whole feed.
        if (record.target !== document.body &&
            (record.attributeName !== 'style' || paintStyleChanged(record.target, record.oldValue))) pending.add(record.target);
        continue;
      }
      if (record.removedNodes.length) removed = true;
      for (const node of record.addedNodes) {
        if (node instanceof HTMLStyleElement || node instanceof HTMLLinkElement && node.rel === 'stylesheet') {
          schedule(document.body);
          continue;
        }
        if (node.nodeType === Node.ELEMENT_NODE && node.isConnected) pending.add(node);
      }
    }
    if (removed) for (const tree of trees) if (tree.host && !tree.host.isConnected) detachTree(tree);
    if (pending.size && !frame) frame = requestAnimationFrame(flush);
  });

  function apply() {
    const root = document.documentElement;
    if (!(root instanceof HTMLElement)) return;
    additions.disconnect();
    clearTimeout(upgradeTimer); upgradeTimer = 0; upgrades.clear();
    cancelAnimationFrame(frame);
    frame = 0;
    pending.clear();
    root.removeAttribute(dark);
    root.removeAttribute(clear);
    for (const tree of trees) detachTree(tree);
    colors.clear();
    if (!enabled || forced.matches) return;

    const css = getComputedStyle(root);
    const base = color(css.backgroundColor);
    const body = document.body;
    const surface = (body && color(getComputedStyle(body).backgroundColor)) || base;
    const nativeScheme = css.colorScheme.split(' ');
    const usesDark = nativeScheme.includes('dark') &&
      (matchMedia(darkQuery).matches || !nativeScheme.includes('light'));
    if (!surface ? usesDark : surface.level < darkThreshold) return;
    // Resolve light-dark(), system colors and author theme variables in their
    // final color-scheme before measuring any component.
    const replaceRoot = !base || (base.neutral && base.level >= lightSurface);
    root.toggleAttribute(clear, replaceRoot);
    root.setAttribute(dark, tone);
    const canvas = color(getComputedStyle(root).backgroundColor);
    backdrops.set(root, canvas);
    surfaces.set(root, replaceRoot ? 'dark' : canvas && canvas.lum >= .35 ? 'light' : 'original');
    attachTree(document);
    if (body) {
      pending.add(body);
      flush();
    }
    if (body) additions.observe(body, treeOptions);
  }

  function configure() {
    // A synchronous configuration supersedes queued stylesheet/body invalidations.
    cancelAnimationFrame(recheck);
    recheck = 0;
    observer.disconnect();
    apply();
    if (!enabled) return;
    // Watch only theme switches on the two outer elements, never the subtree.
    for (const node of [document.documentElement, document.body]) {
      if (node) observer.observe(node, {
        attributeOldValue: true,
        attributeFilter: ['class', 'style', 'data-theme', 'data-color-mode', 'data-bs-theme', 'data-mode', 'data-appearance']
      });
    }
  }

  for (const type of ['focusin', 'focusout', 'change', 'pointerdown', 'pointerup', 'toggle', 'slotchange', 'animationstart', 'animationend', 'animationcancel']) {
    document.addEventListener(type, event => {
      if (!document.documentElement?.hasAttribute(dark)) return;
      const node = event.composedPath()[0];
      if (node instanceof Element) {
        schedule(node);
        if (type === 'focusin' || type === 'focusout') {
          const branch = node.parentElement?.closest('label,form,fieldset,[role=group],[role=listbox]');
          if (branch) schedule(branch);
        }
      }
    }, true);
  }

  // Stylesheets and the body can appear or be replaced independently of DOM ready.
  // Watch the head/root structure, not every element of an inactive native-dark page.
  function invalidate() {
    if (enabled && !recheck) recheck = requestAnimationFrame(() => { recheck = 0; configure(); });
  }
  const structure = new MutationObserver(records => {
    if (records.some(r => [...r.addedNodes, ...r.removedNodes].some(n =>
      n.nodeType === 1 && n.matches('body,head,link[rel~="stylesheet"],style,meta[name="color-scheme"]')) ||
      r.target.nodeName === 'STYLE')) invalidate();
  });
  function watchStructure() {
    structure.disconnect();
    if (document.documentElement) structure.observe(document.documentElement, {childList:true});
    if (document.head) structure.observe(document.head, {childList:true, subtree:true, characterData:true});
  }
  document.addEventListener('load', e => { if (e.target instanceof HTMLLinkElement && e.target.rel === 'stylesheet') invalidate(); }, true);
  document.addEventListener('DOMContentLoaded', watchStructure, {once:true});
  watchStructure();

  async function refresh() {
    const request = ++revision;
    const settings = await api.storage.local.get(['enabled', 'tone', site]);
    if (request !== revision) return;
    tone = ['coal', 'graphite'].includes(settings.tone) ? settings.tone : 'black';
    const next = settings.enabled !== false && !settings[site];
    if (enabled && next && document.documentElement?.hasAttribute(dark) &&
        document.documentElement.getAttribute(dark) !== tone) {
      document.documentElement.setAttribute(dark, tone);
      schedule(document.body);
      return;
    }
    enabled = next;
    configure();
  }

  api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && ('enabled' in changes || 'tone' in changes || site in changes)) refresh();
  });
  document.addEventListener('DOMContentLoaded', configure, {once: true});

  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  matchMedia(darkQuery).addEventListener('change', apply);
  forced.addEventListener('change', apply);
  refresh();
})();
