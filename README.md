# BuildSift

A browser extension that blocks requests to selected third-party ad networks. Turn it off everywhere or pause it for one website. Open the popup to see blocked requests and the largest downloads your browser reports.

[Install](#install) · [How it works](#controls) · [Privacy](#privacy) · [Tests](#development)

## Install

- **Firefox desktop 142 or later.** Open the listing in Firefox and select **Add to Firefox**. [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/buildsift-ad-blocker-page-size/)
- **Microsoft Edge desktop.** Open the listing in Edge and select **Get**. [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/lenbjlabfigmcijljnhbidcbnfacailc)

Store installations receive updates through your browser.

### Manual installation from GitHub

Open the [latest GitHub release](https://github.com/RubahAnomali/buildsift/releases/latest) and choose your browser package under **Assets**. GitHub's source archives include development files. The smaller BuildSift packages contain just the extension.

| Desktop browser | Package | Installation |
| --- | --- | --- |
| Chrome, Edge, Brave, Vivaldi or Opera | `BuildSift-chromium-*.zip` | Extract the ZIP to a permanent folder. Open the browser's extensions page, enable **Developer mode**, choose **Load unpacked**, then select the folder containing `manifest.json`. |
| Firefox 142+ | `BuildSift-firefox-*.zip` | Extract the ZIP. Open `about:debugging#/runtime/this-firefox`, select **Load Temporary Add-on**, then pick `manifest.json`. Firefox removes the unsigned preview at restart. |

In Chrome the extensions page is `chrome://extensions`. In Edge it is `edge://extensions`. Pin BuildSift in the extensions menu and reload existing tabs. These GitHub builds require manual updates.

### Check your installation

Open a regular website and select BuildSift. Check that **Ad blocking** and **On this site** both show **On**. Pause the site, reload it and check that the pause is still shown. Open a different hostname and confirm blocking is still on there. Return to the first site, switch blocking back on and reload. A zero or unavailable request count alone does not indicate a broken installation.

### Update a manually installed copy

On Chromium, close the extension popup and replace the files in the same unpacked directory. Open the extensions manager, choose **Reload** on BuildSift, then reload your web pages. Keep the same directory and browser profile. A fresh installation may reset site preferences. For the unsigned Firefox preview, load the new temporary build and recheck your preferences after restarting.

## Controls

- **Ad blocking** controls the extension everywhere. Turning it back on restores your site preferences.
- **On this site** controls the exact hostname shown, including across visits. Reload the page after changing either switch. If a page breaks, pause that site and reload.
- **Check again** rereads the current page without reloading it. The request count can be unavailable in Firefox and other browsers even when filtering is active. One ad can generate several requests.
- **Largest downloads** shows up to five measured files, their source hosts and transfer sizes. **Back** returns to the same measurement.
- **Save size** remembers one measurement. Revisit the same page to compare measured bytes and see which file type changed most. Caching, page content and missing transfer sizes affect comparisons.
- **Use Skip Ad** presses an available YouTube player button when you click it. **Mute tab** silences all audio in the tab, including music, until you unmute it. It is available on web players and tabs with audio.

### Coverage

The [built-in list](extension/rules.json) targets third-party requests and excludes top-level navigation. Same-site ads, embedded sponsorships and ads delivered in a media stream can still play. The playback controls cannot force a skip, unlock subscription features or remove unskippable ads. The [YouTube help page](https://support.google.com/youtube/answer/14129599?hl=en) and [Spotify guidelines](https://www.spotify.com/us/legal/user-guidelines/) describe their restrictions on ad blocking.

## Privacy

[Read the privacy policy](PRIVACY.md) · [Report an issue](https://github.com/RubahAnomali/buildsift/issues)

If you enable the extension in private windows, it disables site preference changes and skips saved comparisons there. The global switch applies to all windows.

The browser applies bundled rules locally. BuildSift has no analytics, account or remote filter server. It uses `activeTab` and `scripting` when you open the popup to inspect the current page and when you request the player action. File names and transfer details stay in the popup. Paused hostnames and the master setting persist as browser rules. Saving a comparison stores a local SHA-256 digest of the page origin and path, plus total bytes and byte counts by file type. The digest excludes queries and fragments. Use **Forget saved size** to delete it.

## Development

Run the unit tests with Node.js 22+ and Python 3.12+ from the repository root.

```sh
node --test
python -m unittest -v
python tools/package_extension.py
```

The packager writes both ZIPs to `dist/` from an explicit file list. The optional tests below use isolated profiles and local fixtures. The Chromium test loads the unpacked extension. The popup test runs the UI with simulated browser APIs in both engines to cover private tabs, keyboard focus, narrow layouts and automated accessibility checks. Neither test signs in to a streaming account.

```sh
npm install --no-save --package-lock=false playwright@1.66.0 axe-core@4.14.1
npx playwright install chromium firefox --no-shell
node tests/browser-smoke.cjs
node tests/popup-smoke.cjs
```

Set `EXTENSION_DIR` to an absolute extracted package directory to test that artifact instead of the source tree. Set `CHROMIUM_BINARY` to a compatible browser executable for the native smoke test. Run these commands with a fresh temporary profile, never your everyday profile.

The Chromium test also checks that a pause stays on the exact hostname and that a listed host can load its own page and scripts. For every bundled domain, it uses the browser's `testMatchOutcome` API to check third-party scripts and images, first-party requests, top-level navigation and lookalike domains. The API evaluates hypothetical requests locally.

The [original Python build size tool](tools/BUILD_SIZE.md) measures unpacked folders and is separate from the extension.
