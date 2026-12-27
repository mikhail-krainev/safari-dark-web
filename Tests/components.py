"""WebKit regression cases. Local fixture only; no Safari profile or network."""
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

ext = Path(__file__).resolve().parents[1] / 'Extension'
html = """<!doctype html><style>body{background:white;color:#111}
.card{background:white}.changed{background:#dc2030;color:white}
input:focus{background:#ededed}
</style><article class="card">Card</article><div id="widget"></div>
<svg aria-label="Illustration" width="20" height="20"><rect fill="#111" width="20" height="20"/></svg>
<a style="color:#800030">Read more</a><div id="gradient" style="background:linear-gradient(white,#eee)">Text</div>
<script>widget.attachShadow({mode:"open"}).innerHTML='<p style="background:white;color:black">Shadow</p>'</script>"""
with sync_playwright() as p:
    b = p.webkit.launch()
    page = b.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""window.settings={};window.listeners=[];window.browser={storage:{
    local:{get:async()=>settings},onChanged:{addListener:f=>listeners.push(f)}}};
    window.enable=bool=>{settings.enabled=bool; listeners.forEach(f=>f({enabled:{}},'local'))};""" + (ext/'theme.js').read_text())
    page.route('http://fixture.test/', lambda r: r.fulfill(content_type='text/html',
        body=html.replace('<style>', '<style>'+(ext/'theme.css').read_text(), 1)))
    page.goto('http://fixture.test/')
    def check(expr):
        page.wait_for_function(expr, timeout=3500)
    check("document.documentElement.hasAttribute('data-sdw-dark')")
    page.locator('article').evaluate('e=>e.className="changed"')
    check("getComputedStyle(document.querySelector('article')).backgroundColor==='rgb(220, 32, 48)'")
    check("getComputedStyle(widget.shadowRoot.querySelector('p')).backgroundColor==='rgb(0, 0, 0)'")
    check("getComputedStyle(document.querySelector('rect')).fill==='rgb(17, 17, 17)'")
    check("getComputedStyle(document.querySelector('a')).color!=='rgb(128, 0, 48)'")
    check("getComputedStyle(gradient).color==='rgb(17, 17, 17)'")
    page.evaluate("widget.shadowRoot.querySelector('p').style.backgroundColor='#dc2030'")
    check("getComputedStyle(widget.shadowRoot.querySelector('p')).backgroundColor==='rgb(220, 32, 48)'")
    # These fixtures correspond to state/contrast failures on real component,
    # code and map pages. Network-independent so that upstream redesigns don't
    # turn the release gate into a false positive.
    page.evaluate("""() => {
      const box = document.createElement('section');
      box.innerHTML = `
        <p id="locked" style="background:white!important;color:#333">Locked</p>
        <p id="glass" style="background:rgba(255,255,255,.75);color:#111">Scale</p>
        <div id="swatch" style="background-color:aliceblue"></div>
        <p id="success" style="background:#d1e7dd;color:#0a3622">Success</p>
        <strong id="red" style="color:#aa0000">Error</strong>
        <strong id="green" style="color:#006400">Pass</strong>
        <button id="choice" aria-selected="false">Choose</button>
        <p id="mode">System colors</p>
        <svg id="chart" width="170" height="35"><text y="15" fill="#5b5b5b">Key</text></svg>
        <aside id="rail"></aside><x-sdw-late></x-sdw-late>`;
      document.body.append(box);
      const style = document.createElement('style');
      style.textContent = '#choice{background:white;color:#111}#choice[aria-selected=true]{background:#ffdb05;color:#503500}' +
        '#mode{background:light-dark(#e5fcec,#002a13);color:light-dark(#111,#eee)}';
      document.head.append(style);
      for(let i=0;i<128;i++) { const n=document.createElement('p'); n.textContent='Row'; rail.append(n); }
    }""")
    def style(selector, prop):
        return page.locator(selector).evaluate('(el, key) => getComputedStyle(el)[key]', prop)
    def lum(value):
        channels = [int(n)/255 for n in re.findall(r'\d+', value)[:3]]
        return sum(weight * (v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4)
                   for v, weight in zip(channels, (.2126, .7152, .0722)))
    def contrast(fg, bg):
        a,b = sorted([lum(fg),lum(bg)])
        return (b+.05)/(a+.05)
    check("choice.hasAttribute('data-sdw') || getComputedStyle(choice).backgroundColor==='rgb(0, 0, 0)'")
    check("getComputedStyle(red).color!=='rgb(170, 0, 0)'")
    assert style('#red','color') != style('#green','color'), 'semantic hues collapsed'
    assert style('#swatch','backgroundColor') == 'rgb(240, 248, 255)'
    assert style('#success','backgroundColor') == 'rgb(209, 231, 221)'
    assert style('#chart','backgroundColor') == 'rgb(255, 255, 255)'
    assert style('#chart text','fill') == 'rgb(91, 91, 91)'
    for selector in ('#locked', '#mode', '#success'):
        assert contrast(style(selector,'color'), style(selector,'backgroundColor')) >= 4.5, selector
    page.locator('#choice').evaluate("el=>el.setAttribute('aria-selected','true')")
    check("getComputedStyle(choice).backgroundColor === 'rgb(255, 219, 5)'")
    page.evaluate("""customElements.define('x-sdw-late', class extends HTMLElement {
      connectedCallback(){this.attachShadow({mode:'open'}).innerHTML='<slot></slot><p style="background:white;color:black">Late</p>'}
    })""")
    check("getComputedStyle(document.querySelector('x-sdw-late').shadowRoot.querySelector('p')).backgroundColor==='rgb(0, 0, 0)'")
    page.evaluate("""async () => {
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      window.writes=0;
      const observer=new MutationObserver(records=>window.writes+=records.length);
      observer.observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['data-sdw','data-sdw-dark']});
      for(let i=0;i<12;i++) {
        rail.style.transform='translateY('+i+'px)';
        document.documentElement.style.setProperty('--scroll-px',i+'px');
        await new Promise(requestAnimationFrame);
      }
      observer.disconnect();
    }""")
    assert page.evaluate("writes === 0"), 'coordinate-only animation repainted rows'
    # A floating button can sit on a slotted code block, not on its dark
    # DOM ancestor. This is the structure of Material Web's copy control.
    page.evaluate("""() => {
      const wrap = document.createElement('x-code-fixture');
      wrap.style.cssText='display:block;position:relative';
      wrap.innerHTML='<pre style="margin:0;height:70px;background:#f8ecde">code</pre>';
      wrap.attachShadow({mode:'open'}).innerHTML='<slot></slot><button id="copy" aria-label="Copy" style="position:absolute;right:0;top:0;background:transparent;color:#201b12">Copy</button>';
      document.body.append(wrap);
    }""")
    check("document.querySelector('x-code-fixture').shadowRoot.querySelector('button').hasAttribute('data-sdw')")
    assert contrast(style('x-code-fixture button','color'), style('x-code-fixture pre','backgroundColor')) >= 4.5, 'floating icon on slotted paper'
    page.evaluate("enable(false)")
    check("!document.documentElement.hasAttribute('data-sdw-dark') && !widget.shadowRoot.querySelector('[data-sdw]')")
    check("getComputedStyle(document.querySelector('a')).color==='rgb(128, 0, 48)'")
    assert style('#red','color') == 'rgb(170, 0, 0)'
    assert style('#locked','backgroundColor') == 'rgb(255, 255, 255)'
    assert not errors, errors
    b.close()
    print("WebKit component regressions OK")
