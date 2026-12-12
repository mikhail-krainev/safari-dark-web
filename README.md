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
- The extension adjusts light neutral surfaces and text in batches. It checks for a native dark theme and processes newly inserted elements without polling or a background worker.
- Photos, gradients and saturated backgrounds keep their colors. Some custom controls, embedded frames or styles that change after loading may still have low contrast. Turn off **On this site** if needed. Safari restricts extensions on internal pages.

<details>
<summary><strong>Build and test on macOS</strong></summary>

The [macOS developer archive](https://github.com/mikhail-krainev/safari-dark-web/releases/latest/download/Safari-Dark-Web-macOS.zip) contains a universal app for Intel and Apple silicon, targeting macOS 14 or later. The ad hoc signature is for local development. Gatekeeper or Safari may reject it. Use the extension ZIP for temporary installation.

With Xcode Command Line Tools and Python 3 installed, run the following from the repository root.

```bash
./build.sh
```

The build produces both release ZIPs. Set `SIGN_IDENTITY` to use a local signing identity. Distribution also requires appropriate Apple signing and provisioning.

For the WebKit checks, install Playwright, its WebKit browser and Pillow in a Python environment.

```bash
python3 -m pip install playwright pillow
python3 -m playwright install webkit
python3 Tests/webkit.py
```

Tests use simulated Safari storage and tab APIs. They check rendered colors, switching, exceptions, print styles and repeated DOM changes. Add `--screenshots` to regenerate the previews.

</details>

## License

Free to use, modify and distribute under the [MIT License](LICENSE). Keep the copyright and permission notice in copies or substantial portions of the software.

© 2026 [Mikhail Krainev](https://github.com/mikhail-krainev)
