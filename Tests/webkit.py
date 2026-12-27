"""Run from the project root using Playwright WebKit and Pillow."""
from io import BytesIO
import json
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
    for css in ['', 'body{background:white}', 'html{background:white}', 'body{background:oklch(100% 0 0)}']:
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
    page.evaluate('''() => {
      const last = document.createElement("article");
      last.style.background = "white";
      document.body.append(last);
    }''')
    page.wait_for_function("getComputedStyle(document.querySelector('article')).backgroundColor === 'rgb(0, 0, 0)'", timeout=5000)
    page.wait_for_timeout(1000)
    print('10k inserts + 1k class changes + 1s idle', page.evaluate('({count,reads})'))
    assert page.evaluate('count===0 && reads===5')
    for tone, level in [('coal', 16), ('graphite', 32), ('black', 0), ('unknown', 0)]:
        page.evaluate("tone => browser.storage.local.set({tone})", tone)
        rgb = screenshot('tone').getpixel((1,1))[:3]
        print(tone, rgb)
        assert rgb == (level,) * 3
    load("""
      aside { position:relative; margin-left:24px; padding-left:16px; background:white }
      aside::before, aside::after { content:''; position:absolute; width:16px; height:16px; transform:rotate(45deg) }
      aside::before { left:-8px; background:white }
      aside::after { right:0; background:#e31837 }
      nav a { display:block; color:#007abc }
      nav a:hover { background:#f8f8f8; color:#e60076 }
    """)
    page.evaluate("""document.body.innerHTML = '<aside>Profile</aside><nav><a><span>Course</span></a></nav>'""")
    page.wait_for_selector('aside[data-sdw]', state='attached')
    page.locator('span').hover()
    def menu_colors():
        return page.evaluate("""() => {
          const card = document.querySelector('aside');
          return [getComputedStyle(card, '::before'), getComputedStyle(card, '::after'),
                  getComputedStyle(document.querySelector('a'))].map(css => css.backgroundColor);
        }""")
    screenshot('menu')
    print('Menu', menu_colors())
    assert menu_colors() == ['rgb(0, 0, 0)', 'rgb(227, 24, 55)', 'rgb(21, 22, 25)']
    page.mouse.move(1, 1)
    page.wait_for_function("getComputedStyle(document.querySelector('a')).backgroundColor === 'rgba(0, 0, 0, 0)'", timeout=2000)
    page.add_style_tag(content='nav a { transition:background-color 100ms }')
    page.locator('span').hover()
    page.locator('a').evaluate('el => Promise.all(el.getAnimations().map(animation => animation.finished))')
    assert menu_colors()[2] == 'rgb(21, 22, 25)'
    page.evaluate("browser.storage.local.set({enabled:false})")
    page.locator('a').evaluate('el => Promise.all(el.getAnimations().map(animation => animation.finished))')
    assert menu_colors() == ['rgb(255, 255, 255)', 'rgb(227, 24, 55)', 'rgb(248, 248, 248)']
    # Compare rendered pixels, since computed colors alone miss document filters.
    load('body{margin:0;background:#f5f6fa;color:#111}')
    page.evaluate("""() => {
      document.body.innerHTML = `
        <header style="height:34px;background:#e31837;color:white">Test takers</header>
        <section style="height:34px;background:linear-gradient(#293142,#293142);color:white">Photo overlay</section>
        <div style="height:34px;background:#b9e718"><span>Course</span></div>
        <button style="background:#42e557;color:black;width:120px;height:34px;border:0">Calculate</button>
        <svg width="60" height="30"><rect width="30" height="30" fill="#3264ff"/>
          <rect x="30" width="30" height="30" fill="#111"/></svg>
        <aside style="background:white">Details <b style="color:#3264ff">Link</b></aside>`;
    }""")
    page.wait_for_timeout(100)
    im = screenshot('brands')
    samples = [im.getpixel((300,y))[:3] for y in (10,45,80)]
    print('Brand colors', samples)
    assert samples == [(227,24,55), (41,49,66), (185,231,24)]
    assert im.getpixel((5,120))[:3] == (66,229,87)
    assert im.getpixel((140,120))[:3] == (50,100,255)
    assert im.getpixel((170,120))[:3] == (17,17,17)  # SVG artwork retains its authored fill.
    assert max(im.getpixel((300,155))[:3]) < 45
    assert page.locator('span').evaluate('el => getComputedStyle(el).color') in ('rgb(17, 17, 17)', 'rgb(0, 0, 0)')
    page.evaluate("""() => {
      document.body.insertAdjacentHTML('beforeend',
        '<label style="background:rgba(51,85,104,.05)"><input style="color:black;background:transparent"><i style="color:rgba(0,0,0,.6)">From</i></label>')
    }""")
    page.wait_for_function("getComputedStyle(document.querySelector('i')).color === 'rgb(178, 180, 186)'", timeout=2000)
    assert page.locator('input').evaluate('el => getComputedStyle(el).color') == 'rgb(235, 235, 237)'
    page.evaluate("browser.storage.local.set({enabled:false})")
    assert page.locator('[data-sdw]').count() == 0
    assert screenshot('original').getpixel((170,120))[:3] == (17,17,17)
    assert page.locator('aside').evaluate('el => getComputedStyle(el).backgroundColor') == 'rgb(255, 255, 255)'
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
    # Simulate manifest injection in an embedded lesson and a nested mail panel.
    script = json.loads((extension / 'manifest.json').read_text())['content_scripts'][0]
    embedded = browser.new_page(viewport={'width': 360, 'height': 180})
    embedded.add_init_script(mock + """
      if (window === top || (ALL && (location.protocol !== 'about:' || BLANK))) {
        THEME
      }
    """.replace('ALL', json.dumps(script.get('all_frames', False)))
       .replace('BLANK', json.dumps(script.get('match_about_blank', False)))
       .replace('THEME', (extension / 'theme.js').read_text()))
    style = '<style>' + (extension / 'theme.css').read_text() + """
        body { margin:0; background:white; color:#333; font:18px system-ui }
        iframe { display:block; width:100%; border:0 }
        header { background:#b9e718; color:black }
        </style>"""
    embedded.route('https://example.com/', lambda r: r.fulfill(content_type='text/html',
        body=style + '<header>Course</header><iframe src="https://lesson.test/"></iframe>'))
    embedded.route('https://lesson.test/', lambda r: r.fulfill(content_type='text/html',
        body=style + '<p>Lesson</p><iframe></iframe>'))
    embedded.goto('https://example.com/')
    lesson, panel = embedded.frames[1:]
    panel.evaluate("css => document.body.innerHTML = css + '<article>Inbox</article>'", style)
    for child in (lesson, panel):
        child.wait_for_function("getComputedStyle(document.body).backgroundColor === 'rgb(0, 0, 0)'", timeout=2000)
        assert child.evaluate("getComputedStyle(document.body).color") == 'rgb(235, 235, 237)'
    im = Image.open(BytesIO(embedded.screenshot(path='/tmp/sdw-frames.png')))
    assert im.getpixel((300, 10))[:3] == (185, 231, 24)
    assert all(im.getpixel((300, y))[:3] == (0, 0, 0) for y in (35, 75))
    for child in embedded.frames:
        child.evaluate("browser.storage.local.set({'off:example.com':true})")
        assert child.evaluate("getComputedStyle(document.body).backgroundColor") == 'rgb(255, 255, 255)'
    embedded.close()
    popup = browser.new_page(viewport={'width':340,'height':440}, device_scale_factor=2)
    popup.add_init_script(mock)
    popup.goto((extension/'popup.html').resolve().as_uri())
    assert popup.locator('header img').evaluate('img => img.complete && img.naturalWidth > 0')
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
