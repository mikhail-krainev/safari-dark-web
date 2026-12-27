# Rendering and compatibility checks

The aim is readable content without changing the meaning of colors. The tests below use specific pages or fixtures, not a claim that every website or interaction works.

| Original failure | Representative reproduction | What the regression check looks for |
| --- | --- | --- |
| A component stays white or a nested editor has dark syntax text on a dark page. | [Material Web buttons](https://material-web.dev/components/button/) and [MDN iframe reference](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe) | Readable text inside nested open shadow roots; newly upgraded components acquire their theme. |
| Recycling a row, opening an accordion from the keyboard, or focusing a field leaves the closed-state colors. | [Bootstrap accordion](https://getbootstrap.com/docs/5.3/components/accordion/) and [Notion Help](https://www.notion.com/help) | Focus/selection, expanded or disabled states and replaced content are re-evaluated without a reload. |
| Dark or saturated text disappears on a transformed panel. | [GOV.UK radios](https://design-system.service.gov.uk/components/radios/), [Prism](https://prismjs.com/), [Leaflet Quick Start](https://leafletjs.com/examples/quick-start/) | Link and syntax text keep sufficient foreground/background contrast; red and green remain distinguishable. |
| A success alert loses its green surface, or an actual color sample is darkened as if it were a panel. | [Bootstrap alerts](https://getbootstrap.com/docs/5.3/components/alerts/) and [MDN named colors](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/named-color) | Preserve the status background and explicitly painted swatch cells. |
| A map scale's text becomes nearly invisible on translucent white, or recoloring SVG paths destroys a chart. | [OpenStreetMap](https://www.openstreetmap.org/#map=13/51.5072/-0.1276) and [Our World in Data: life expectancy](https://ourworldindata.org/grapher/life-expectancy?tab=map) | Check text contrast and sampled tile/legend pixels; preserve data fills and strokes. |
| A frame or a shadow tree remains themed after switching the extension off. | Local fixtures with same-origin, cross-origin, blank/srcdoc and nested documents, plus a later custom element upgrade | Check top-level exceptions, tone changes and restoration where injection is allowed. No attempt to bypass browser frame permissions. |
| Scrolling or resizing a virtualized list repeatedly repaints all its descendants. | Local insertion and transform/custom-coordinate fixtures | New content is processed; unrelated geometry changes do not churn theme markers once rendering settles. |

## Selected before-and-after measurements

The following ratios compare the old extension (1.0.3 enabled) with the 1.0.4 release candidate. “After” is a sample from the same named element, not a site-wide accessibility rating.

| Element | 1.0.3 | 1.0.4 candidate |
| --- | ---: | ---: |
| Bootstrap `.alert-success` text on its green status background | 1.35:1 | 10.35:1 |
| GOV.UK radios page, Open Government Licence link | 2.98:1 | 10.22:1 |
| [WAI mixed-state checkbox](https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/examples/checkbox-mixed/), “Read This First” | 2.40:1 | 15.63:1 |
| [MDN color-mix()](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/color-mix), warning text on its local background | 1.88:1 | 10.06:1 |
| Prism `.token.number` | 2.14:1 | 8.89:1 |
| Leaflet Quick Start inline code token | 2.45:1 | 11.59:1 |
| OpenStreetMap scale on a translucent white surface | 1.45:1 | 12.87:1 |

In the anonymous Chromium sample, 26 of MDN’s 165 named-color swatches changed under 1.0.3. All 165 kept their original backgrounds with the candidate. The sampled OpenStreetMap tile matched in all 65,536 pixels, the OWID legend in all 7,504 pixels, and all 203 compared map shapes retained their fill and stroke. Tests also compared the inner regions of loaded photographic assets on [Apple](https://www.apple.com/iphone/) and [Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Featured_pictures) and verified that a [GitHub page in native dark mode](https://github.com/Leaflet/Leaflet) had no extension theme markers.

A floating control can have a different backdrop than its parent. On Material Web, the 24×24 copy glyph sits over a slotted code sample. An intermediate candidate rendered the glyph at 1.02:1. In the final check the glyph was #111 on the same #f8ecde surface (16.23:1), including after scrolling. Checking only the outer host’s computed color would miss this case.

## Public-page matrix

36 distinct public URLs were revisited in four groups. Each group tested specific elements or interactions. These were not 36 full-site or Safari.app UI audits.

- **Color and media; unpacked Chromium (10):** [Wikipedia](https://en.wikipedia.org/wiki/Web_colors), [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/named-color), [Bootstrap](https://getbootstrap.com/docs/5.3/components/alerts/), [GitHub](https://github.com/Leaflet/Leaflet), [Our World in Data](https://ourworldindata.org/grapher/life-expectancy?tab=map), [OpenStreetMap](https://www.openstreetmap.org/#map=13/51.5072/-0.1276), [Apple](https://www.apple.com/iphone/), [Leaflet](https://leafletjs.com/examples/quick-start/), [Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Featured_pictures), [Prism](https://prismjs.com/).
- **Keyboard, state and navigation; unpacked Chromium (12):** [MUI](https://mui.com/material-ui/react-accordion/), [Notion Help](https://www.notion.com/help), [GitHub](https://github.com/microsoft/vscode/issues), [Radix UI](https://www.radix-ui.com/primitives/docs/components/dialog), [Bootstrap](https://getbootstrap.com/docs/5.3/components/accordion/), [Vue](https://vuejs.org/guide/introduction.html), [GOV.UK details](https://design-system.service.gov.uk/components/details/default/), [React](https://react.dev/learn), [WAI](https://www.w3.org/WAI/ARIA/apg/patterns/accordion/examples/accordion/), [Storybook](https://storybook.js.org/docs), [Docusaurus](https://docusaurus.io/docs), [jQuery UI](https://jqueryui.com/resources/demos/accordion/default.html).
- **Frames and web components; unpacked Chromium and Playwright WebKit (8):** [W3Schools iframe](https://www.w3schools.com/html/tryit.asp?filename=tryhtml_iframe), [MDN slots](https://mdn.github.io/web-components-examples/slotted-pseudo-element/), [Shoelace](https://shoelace.style/components/button), [Material Web](https://material-web.dev/components/button/), [OpenStreetMap embed](https://www.openstreetmap.org/export/embed.html?bbox=-0.13%2C51.50%2C-0.11%2C51.51&layer=mapnik), [Ionic](https://ionicframework.com/docs/api/button), [MDN iframe](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe), [Web Awesome](https://webawesome.com/docs/components/button/).
- **Forms and CSS colors; Playwright WebKit (6):** [GOV.UK radios](https://design-system.service.gov.uk/components/radios/), [USWDS select](https://designsystem.digital.gov/components/select/), [WAI](https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/examples/checkbox-mixed/), [Can I use](https://caniuse.com/css-color-mix), [web.dev](https://web.dev/learn/css/color), [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/color-mix).

## How to interpret the tests

- The [WebKit rendering suite](../Tests/webkit.py) checks computed styles and screenshots. [Component regressions](../Tests/components.py) keep historically failing examples local and deterministic. These use simulated extension storage, not Safari's toolbar.
- The [Chromium smoke test](../Tests/chromium_extension.py) loads the actual manifest and content scripts in an empty temporary profile. The [native macOS smoke test](../Tests/native_webextension.py) exercises the built ZIP in Apple's WKWebExtension controller, including a popup and real storage. Neither requires the user's Safari profile. In the native WKWebExtension host, same-origin and cross-origin HTTP frames with permission received their scripts, while a srcdoc document did not. In the native Chromium run, eligible srcdoc/blank frames also received the extension. These are different injection policies, not proof that all frames in Safari behave identically. A hidden native test view suspended animation frames for both ordinary inserted elements and a late shadow root; the real popup’s off/on refresh rediscovered that root. Active WebKit rendering and native Chromium tests covered automatic late upgrades. A Chromium freeze/resume check also restored the themed state after nine seconds. There is no permanent background scan for components created much later without observable page changes.
- Public pages are snapshots, not permanent guarantees. Interactions were sampled without signing in. Print, turning the extension off, native dark pages, and media preservation have dedicated checks. Closed shadow trees, protected documents, opaque sandbox frames and inherently ambiguous multi-color/image backgrounds have intentional limits.
