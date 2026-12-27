const master = document.querySelector('#global');
const local = document.querySelector('#site');
const statusText = document.querySelector('footer');
const palette = document.querySelector('fieldset');
const tones = [...palette.querySelectorAll('input')];
const api = globalThis.browser ?? globalThis.chrome;
const storage = api.storage.local;

async function init() {
  const [tab] = await api.tabs.query({active: true, currentWindow: true});
  const host = /^https?:\/\//.test(tab?.url) ? new URL(tab.url).hostname : '';
  const key = 'off:' + host;
  const state = await storage.get(['enabled', 'tone', key]);
  document.querySelector('#host').textContent = host || 'Open a website';
  master.checked = state.enabled !== false;
  local.checked = !!host && !state[key];

  let selected = tones.find(input => input.value === state.tone) || tones[0];

  function render() {
    selected.checked = true;
    master.disabled = false;
    palette.disabled = !master.checked;
    local.disabled = !host || !master.checked;
    statusText.textContent = !master.checked ? 'Dark mode is off on all sites.' :
      host && !local.checked ? 'This site uses its own theme.' :
      'Already dark pages keep their colors.';
  }

  async function save({target}) {
    master.disabled = local.disabled = palette.disabled = true;
    try {
      if (target === master) await storage.set({enabled: master.checked});
      else if (tones.includes(target)) {
        await storage.set({tone: target.value});
        selected = target;
      } else if (local.checked) await storage.remove(key);
      else await storage.set({[key]: true});
      render();
    } catch {
      target.checked = !target.checked;
      render();
      statusText.textContent = 'Could not save your changes.';
    }
  }

  master.onchange = local.onchange = palette.onchange = save;
  render();
}

init().catch(() => { statusText.textContent = 'Could not load settings.'; });
