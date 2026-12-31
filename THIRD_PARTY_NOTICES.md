# Third-party software

The infinite canvas is original DOM/CSS/JavaScript code created for this application. No tldraw, Milanote code, paid canvas license, remote font or paid preview service is used. The original application code is available for the user's personal use and modification.

Installed runtime package licenses were checked directly in their package manifests and license files on 2026-11-04:

| Package | Installed version | License |
| --- | --- | --- |
| @ngrok/ngrok | 1.7.0 | MIT or Apache-2.0 |
| busboy | 1.6.0 | MIT (LICENSE file) |
| express | 5.3.0 | MIT |
| electron | 45.2.2 | MIT; bundled Chromium and FFmpeg retain their own notices |
| htmlparser2 | 12.0.0 | MIT |
| ipaddr.js | 2.5.0 | MIT |
| sanitize-html | 2.18.1 | MIT |
| yauzl | 3.4.0 | MIT |
| yazl | 3.3.1 | MIT |

These licenses permit personal use. Keep the original license notices in `node_modules` if redistributing the application. Transitive package licenses are retained in their respective installed folders; exact versions are recorded in package-lock.json. Node.js and its bundled SQLite component are provided by the installed Node.js runtime under their own notices. Playwright is a development-only browser testing dependency under Apache-2.0.

The ngrok SDK license does not remove the ngrok service's account requirements, usage limits, pricing or terms. Read the service links in README.md before enabling internet sharing. Deterministic tests use locally generated media. Optional live tests stream public YouTube examples, an MDN CC0 sample and public social posts; these are not bundled as application assets. Electron’s license and bundled component notices are retained in node_modules/electron/dist/LICENSE and LICENSES.chromium.html. External content and source-owned embeds remain subject to their providers’ terms.

The Windows installer also bundles Node.js 24.15.0 with its complete matching license notices in resources/runtime/LICENSE-node.txt. electron-builder 26.18.0 (MIT) and NSIS are build/installation tooling; their notices remain in the build dependencies. The installer is not code-signed. No board data or ngrok credentials are packaged.

Version 1.4 uses the existing dependencies for its new features. Annotation, connectors, the clipper and OOXML export are original application code. PNG/PDF rendering uses the already-bundled Electron/Chromium runtime. No external clipping, export, collaboration or annotation service is required. The isolated Playwright browser download is development-only and is excluded from the installer.

## Geist

The interface typeface, public/fonts/Geist.woff2, is Copyright 2024 The Geist Project Authors and licensed under the SIL Open Font License 1.1. The license is included as public/fonts/Geist-OFL.txt.
