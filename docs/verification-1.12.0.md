# Version 1.12.0 verification summary

Openboard 1.12.0 was built on Windows and verified using disposable local libraries, not a personal board library.

- 52 Node API, persistence, permission, geometry and startup checks passed.
- 118 source browser/native behavior checks passed.
- 60 checks against the packaged application passed, covering media editing, history/search, layouts, typography, presentation, protected viewing, exports, onboarding and relaunch.
- Installer archive integrity and 68 matching shipped source/assets were verified.
- Packaged installer: Openboard-Setup-1.12.0.exe (148,913,494 bytes).
- Installer SHA-256: b001f74108adfcd2e095bc97154151a685f8ab80e328b305a238b239c6417df3.
- Local protected viewer playback was tested; no new public ngrok tunnel was opened for this release.

Build/test output and local QA evidence are intentionally excluded from source control.
