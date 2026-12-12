"""Run from the project root using Playwright WebKit and Pillow."""
from io import BytesIO
import sys
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

extension = Path('Extension')
update_screenshots = '--screenshots' in sys.argv
mock = """
window.state = {};
window.reads = 0;
const listeners = [];
window.browser = {
  tabs: {query: async () => [{url:'https://example.com/article'}]},
  storage: {
    onChanged: {addListener: fn => listeners.push(fn)},
    local: {
      get: async () => { reads++; return {...state}; },
      set: async obj => { Object.assign(state,obj); listeners.forEach(fn=>fn(obj,'local')); },
      remove: async key => { delete state[key]; listeners.forEach(fn=>fn({[key]:{}},'local')); }
    }
  }
};
"""
with sync_playwright() as pw:
    browser = pw.webkit.launch()
    print('WebKit', browser.version)
    page = browser.new_page(viewport={'width': 360, 'height': 180})
    page.add_init_script(mock + (extension / 'theme.js').read_text())
    def load(css=''):
        html = f"""<meta charset="utf-8"><style>{(extension / 'theme.css').read_text()}
        body {{font: 20px system-ui; margin:20px}} {css}</style>
        <h3>Example article</h3><canvas width="50" height="50"></canvas>
        <script>const ctx=document.querySelector('canvas').getContext('2d');
        ctx.fillStyle='#ff0000';ctx.fillRect(0,0,50,50)</script>"""
        page.route('https://example.com/', lambda route: route.fulfill(content_type='text/html', body=html))
        page.goto('https://example.com/')
    def active():
        return page.evaluate("document.documentElement.hasAttribute('data-sdw-dark')")
    def screenshot(name):
        return Image.open(BytesIO(page.screenshot(path='/tmp/sdw-'+name+'.png')))
    for css in ['', 'body{background:white}', 'html{background:white}']:
        load(css)
        assert active()
        im = screenshot('light')
        print(css, im.getpixel((1,1)), im.getpixel((30,90)))
        assert im.getpixel((1,1))[:3] == (0, 0, 0)
        assert im.getpixel((30,90))[0] > 190
    page.emulate_media(media='print')
    assert page.evaluate('getComputedStyle(document.documentElement).filter') == 'none'
    page.emulate_media(media='screen')
    page.evaluate("browser.storage.local.set({'off:example.com':true})")
    assert not active()
    page.evaluate("browser.storage.local.remove('off:example.com')")
    assert active()
    page.evaluate("browser.storage.local.set({enabled:false})")
    assert not active()
    page.evaluate("browser.storage.local.set({enabled:true})")
    assert active()
    page.evaluate("""() => {
      window.count = 0;
      new MutationObserver(records=>count+=records.length).observe(document.documentElement,
        {attributeFilter:['data-sdw-dark','data-sdw-clear']});
      for(let i=0;i<10000;i++) document.body.append(document.createElement('span'));
      for(let i=0;i<1000;i++) document.body.classList.toggle('scrolled');
    }""")
    page.wait_for_timeout(1000)
    print('10k inserts + 1k class changes + 1s idle', page.evaluate('({count,reads})'))
    assert page.evaluate('count===0 && reads===5')
    for tone, level in [('coal', 16), ('graphite', 32), ('black', 0), ('unknown', 0)]:
        page.evaluate("tone => browser.storage.local.set({tone})", tone)
        rgb = screenshot('tone').getpixel((1,1))[:3]
        print(tone, rgb)
        assert rgb == (level,) * 3
    load('body{background:#161720;color:white}')
    assert not active()
    load('body.dark{background:#121212;color:white}')
    page.evaluate("document.body.classList.add('dark')")
    assert not active()
    page.evaluate("document.body.classList.remove('dark')")
    assert active()
    page.emulate_media(color_scheme='dark')
    load('html{color-scheme:light dark}')
    assert not active()
    popup = browser.new_page(viewport={'width':340,'height':440}, device_scale_factor=2)
    popup.add_init_script(mock)
    popup.goto((extension/'popup.html').resolve().as_uri())
    assert popup.locator('[value=black]').is_checked()
    assert popup.evaluate('document.body.scrollWidth <= innerWidth')
    if update_screenshots:
        popup.locator('body').screenshot(path='docs/pure-black.png')
    popup.locator('[value=coal]').click()
    assert popup.evaluate("state.tone === 'coal'")
    if update_screenshots:
        popup.locator('body').screenshot(path='docs/charcoal.png')
    popup.locator('[value=graphite]').click()
    assert popup.evaluate("state.tone === 'graphite'")
    popup.locator('#site').click()
    assert popup.evaluate("state['off:example.com']")
    if update_screenshots:
        popup.locator('body').screenshot(path='docs/graphite.png')
    popup.locator('#global').click()
    assert popup.locator('[value=graphite]').is_disabled()
    assert popup.locator('#site').is_disabled()
    popup.locator('#global').click()
    assert not popup.locator('#site').is_checked()
    popup.locator('#site').click()
    assert popup.evaluate("!('off:example.com' in state)")
    if update_screenshots:
        page.emulate_media(color_scheme='light')
        page.set_viewport_size({'width': 900, 'height': 480})
        load('body { margin: 0 }')
        page.evaluate("""() => {
          document.body.innerHTML = `
            <article style="margin:60px 75px;font:26px/1.5 Georgia">
              <div style="font:600 16px system-ui;letter-spacing:3px">FIELD NOTES &nbsp; / &nbsp; ASTRONOMY</div>
              <h1 style="font:normal 68px Georgia;margin:38px 0 16px">The quiet side of night</h1>
              <p>At dusk, the brightest stars appear one by one. Stay outside a little longer and the dark spaces between them fill with light.</p>
              <hr style="border:0;border-top:1px solid #ccc;margin:40px 0 24px">
              <div style="font:20px system-ui">Chapter 01 &nbsp; · &nbsp; Watching the sky</div>
            </article>`;
        }""")
        for tone in ['black', 'coal', 'graphite']:
            page.evaluate("tone => browser.storage.local.set({tone})", tone)
            page.screenshot(path=f'docs/article-{tone}.png')
    browser.close()
    print('OK')
