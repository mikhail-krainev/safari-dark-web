<div align="center">
  <img src="Extension/icon128.png" width="88" alt="">
  <h1>Safari Dark Web</h1>
  <p>Three shades of black for Safari on macOS.<br>Choose a shade once, then switch off dark mode on any site you prefer in its original colors.</p>
  <p>
    <a href="https://github.com/mikhail-krainev/safari-dark-web/releases/latest/download/Safari-Dark-Web.zip"><img src="docs/download.svg" alt="Download the latest Safari extension ZIP"></a>
    <a href="https://github.com/mikhail-krainev/safari-dark-web/releases/latest/download/Safari-Dark-Web-macOS.zip"><img src="docs/macos.svg" alt="Download the latest macOS developer build"></a>
  </p>
  <p><a href="#install-in-safari">Installation</a> · <a href="https://github.com/mikhail-krainev/safari-dark-web/releases/latest">Release notes</a> · <a href="LICENSE">MIT license</a></p>
</div>

> **Start with the extension ZIP.** Safari supports temporary installation on macOS. The companion app is a developer build without Apple distribution signing or notarization.

## What changed in 1.0.4

The theme now follows expanded, focused and selected controls, including content inside open web components. This release fixes hard-to-read links and translucent map labels, preserves named-color samples and chart geometry, and avoids repainting virtualized lists for scroll-only style changes. [See reproductions and checks](docs/compatibility.md).

## Find your shade

| Pure Black · `#000000` | Charcoal · `#101010` | Graphite · `#202020` |
| :---: | :---: | :---: |
| ![Pure Black selected](docs/pure-black.png) | ![Charcoal selected](docs/charcoal.png) | ![Graphite with a site exception](docs/graphite.png) |
| ![Article in Pure Black](docs/article-black.png) | ![Article in Charcoal](docs/article-coal.png) | ![Article in Graphite](docs/article-graphite.png) |

**Pure Black** is the default. Choose **Charcoal** for a softer contrast or **Graphite** for the lightest background. The previews show the same white test page rendered in WebKit. Other background colors produce different shades.

## Install in Safari

1. [Download Safari-Dark-Web.zip](https://github.com/mikhail-krainev/safari-dark-web/releases/latest/download/Safari-Dark-Web.zip). If Safari extracts it, keep the folder containing `manifest.json`.
2. Open **Safari → Settings → Advanced** and enable **Show features for web developers**.
3. In **Settings → Developer**, choose **Add Temporary Extension…** and authenticate if prompted.
4. Select the ZIP or the extracted extension folder. In **Extensions**, enable **Safari Dark Web** and allow access to the websites you want to darken.
5. Reload open pages and click the moon in the toolbar. **Dark mode** controls all sites. **On this site** remembers an exception for the current hostname, including its subdomain.

Safari removes temporary extensions after **24 hours or when you quit Safari**, whichever comes first. Repeat steps 3–5 to load it again. See [Apple’s installation guide](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension).

## Privacy and performance

- Settings and excluded hostnames stay in local extension storage. No analytics, accounts or network requests.
- Light neutral surfaces are darkened in batches. Text is checked against its local background; low-contrast accent text is lightened within its hue family. Native dark pages and the system's forced-colors mode are left alone.
- Photos, video, canvas artwork and SVG data geometry are not inverted or recolored. Color swatches and gradients retain their paint. Light-backed SVG charts can keep light paper behind their labels.
- Dynamic controls are rechecked on changes such as focus, selection and class/style updates. Open shadow trees use the same rules as the main document. Frame documents run separately where the browser grants injection; the top-level site switch applies to eligible embedded documents.
- **Limits:** Closed shadow roots and browser-protected pages are not accessible. Injection into blank/srcdoc documents varies by WebKit host and permission context; a sandboxed frame with an opaque origin may stay unthemed. Background photos and mixed gradients do not reveal a single reliable text background. If an important detail is unclear, use **On this site** to restore the original.

See [what was tested](docs/compatibility.md) for the regression cases, representative pages and test boundaries.

<details>
<summary><strong>Build and test on macOS</strong></summary>

The [macOS developer archive](https://github.com/mikhail-krainev/safari-dark-web/releases/latest/download/Safari-Dark-Web-macOS.zip) contains a universal app for Intel and Apple silicon, targeting macOS 14 or later. The ad hoc signature is for local development. Gatekeeper or Safari may reject it. Use the extension ZIP for temporary installation.

With Xcode Command Line Tools and Python 3 installed, run the following from the repository root.

```bash
./build.sh
```

The build produces both release ZIPs and the companion app from a clean staging directory. Existing outputs are moved into a uniquely named folder under `.previous/` only after the new build verifies. Pass an output directory as the first argument to keep the repository root untouched. Set `SIGN_IDENTITY` to use a local signing identity. Distribution also requires appropriate Apple signing and provisioning.

For the WebKit checks, install Playwright, its WebKit browser and Pillow in a Python environment.

```bash
python3 -m pip install playwright pillow
python3 -m playwright install webkit
python3 Tests/webkit.py
python3 Tests/components.py
```

The WebKit rendering tests simulate extension storage. They check rendered colors, switching, print styles, frames, components and repeated DOM changes. Add `--screenshots` to `Tests/webkit.py` to regenerate the previews.

To exercise the **built ZIP** on macOS 15.4 or later, with Command Line Tools and Python 3 but no Playwright, run:

```bash
python3 Tests/native_webextension.py Safari-Dark-Web.zip
```

This opens the ZIP in Apple's nonpersistent WKWebExtension host, serves a localhost fixture, then exercises the popup and real storage changes. It neither installs an extension in Safari nor changes its settings. To check an unpacked extension in a disposable Chromium profile:

```bash
python3 -m playwright install chromium
python3 Tests/chromium_extension.py
```

</details>

## License

Free to use, modify and distribute under the [MIT License](LICENSE). Keep the copyright and permission notice in copies or substantial portions of the software.

© 2026 [Mikhail Krainev](https://github.com/mikhail-krainev)
