# Security & System Testing Report — TikZ Viewer

**Branch:** `electron-portable`  
**Date:** 2026-11-26  
**Scope:** Full application — React/Vite/TypeScript frontend (`src/`), TikZJax renderer (`public/v1/`), Electron portable `.exe` (`electron/main.cjs`, `release/TikZ-Viewer-0.0.0-portable.exe`), dependencies (`package.json`), Docker (`Dockerfile`, `dockerignore`), and GitHub Actions CI (`.github/workflows/docker.yml`).

---

## Executive Summary

| Category | Status | Key Highlights |
| --- | --- | --- |
| **Security Audit** | ⚠️ **Findings Identified** | 1 High (unsanitized TikZJax SVG / raw DVI special injection surface), 1 Medium-High (missing CSP), 3 Medium (Electron hardening gaps, misnamed `dockerignore`, unbounded upload/undo memory), 1 Low-Medium (`npm audit` devDependency), 1 Low/Info |
| **Dependency Scan (`npm audit`)** | ⚠️ **6 Moderate (Dev Only)** | **0** production vulnerabilities (`18` prod packages clean); 6 moderate advisories all trace to 1 build-time transitive devDependency (`minimatch` inside `electron-builder`) |
| **Build & Lint** | ✅ **Pass** | `npm run lint`, `npm run build`, and `npm run package:win` all pass cleanly |
| **Unit Tests (`vitest`)** | ❌ **Fail (Pre-existing)** | `src/model/MyPlot.test.ts` fails (`ENOENT` on `samples/my-plot.tex`) and contains no assertions; tests are commented out in CI |
| **E2E Portable `.exe` Tests** | ✅ **Pass** | Cold launch, `app://localhost/` asset serving, sample uploads (`my_plot-1`, `my_plot-2`, `broken_my_plot-1`, `fake_my_plot`), live TikZJax rendering, parameter controls, undo, clipboard, block navigation, and standalone relocation all passed with 0 console/page errors |
| **Performance & Stress Tests** | ✅ **Pass (with UX caveat)** | No ReDoS found across pathological/1 MB inputs (`Parse.ts` scales linearly); rapid slider stress test settled cleanly in 1.27 s; unbounded file upload/undo stack remains a DoS/memory risk |

---

## Part 1: Security Testing Findings

### SEC-01 — High: Unsanitized SVG Rendering & TikZJax Raw DVI Special Injection Surface
* **Locations:** `public/v1/tikzjax.js`, `src/model/TikZRenderer.tsx:166-171`, `src/view/TikZPreview.tsx:42`
* **Finding:**
  * `public/v1/tikzjax.js` explicitly parses TeX `\special{dvisvgm:raw ...}` and `\special{html ...}` directives and injects the resulting markup directly into the live DOM via `n.innerHTML = a`.
  * `TikZRenderer.tsx` copies `svg.outerHTML` and `TikZPreview.tsx:42` renders it using `dangerouslySetInnerHTML={{ __html: svg }}` with no SVG/HTML sanitizer.
  * While `samples/fake_my_plot.tex` passed safely during testing (plain `<script>` and `<img onerror=...>` inside `\node{...}` are typeset as TeX font glyphs rather than raw HTML), a malicious `.tex` file using `\special{dvisvgm:raw ...}` or `\special{html ...}` bypasses glyph rendering and can inject raw SVG/HTML elements (including inline event handlers) into the DOM.
* **Impact & Existing Mitigation:**
  * In Electron, `nodeIntegration: false`, `contextIsolation: true`, and `sandbox: true` block direct OS/Node.js execution, containing impact to renderer-context JavaScript (reading the open `.tex` document, spoofing UI, triggering downloads/clipboard writes, or submitting forms).
  * In the web/Docker deployment, any script execution runs in the site's origin.
* **Recommendation:**
  1. Enforce a strict Content Security Policy (see SEC-02) to block inline event handlers and inline scripts.
  2. Sanitize SVG output with an SVG-aware sanitizer (e.g., `DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true } })`) before passing to `dangerouslySetInnerHTML`.
  3. Reject or strip `\special{dvisvgm:raw ...}` and `\special{html ...}` directives from untrusted `.tex` input prior to passing it to TikZJax (since `tikzjax.js` writes `n.innerHTML = a` to `document.body` before `TikZRenderer.tsx` extracts the SVG).

---

### SEC-02 — Medium-High: Missing Content Security Policy (CSP) & HTTP Security Headers
* **Locations:** `index.html`, `electron/main.cjs`, `Dockerfile` (nginx production stage)
* **Verification:** Runtime check against `app://localhost/` confirmed `cspMetaPresent: false` and `cspHeader: null`.
* **Finding:** Neither the web entry point, the Electron session, nor the production Nginx container sets a `Content-Security-Policy` header or defensive browser headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`).
* **Recommendation:**
  * In `electron/main.cjs`, attach a `session.defaultSession.webRequest.onHeadersReceived` hook injecting a strict CSP compatible with TikZJax WASM, e.g.:
    `default-src 'self' app://localhost; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action https://www.overleaf.com;`
  * Add a custom `nginx.conf` in `Dockerfile` setting the equivalent CSP and security headers for web deployments.

---

### SEC-03 — Medium: Electron Desktop Hardening Gaps
* **Location:** `electron/main.cjs`
* **Verified Passing Controls:**
  * `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` (confirmed `typeof window.require === 'undefined' && typeof window.process === 'undefined'`).
  * `app://localhost/` runs as a secure context (`window.isSecureContext === true`).
  * Directory traversal checks blocked both raw (`app://localhost/../../package.json`) and URL-encoded (`app://localhost/%2e%2e/%2e%2e/package.json`) escape attempts.
* **Gaps Identified:**
  1. **No `will-navigate` restriction:** Dragging and dropping a local file or link onto the Electron window can navigate the main window away from `app://localhost/`.
  2. **No permission request handler:** `session.defaultSession.setPermissionRequestHandler` is not configured, leaving Chromium's default permission behavior active for media, geolocation, notifications, etc.
  3. **Overly broad `setWindowOpenHandler`:** Currently permits *any* `http://` or `https://` URL carrying a `postBody` to spawn a new Electron window, and permits plaintext `http://` URLs in `shell.openExternal()`.
  4. **Unhandled 404 in `registerAppProtocol`:** Requests for missing paths under `app://localhost/` pass through `net.fetch(file://...)` and fail with a network error instead of returning a clean `404` `Response`.
* **Recommendation:**
  * Add `mainWindow.webContents.on('will-navigate', ...)` to block navigation outside `app://localhost/` (and `VITE_DEV_SERVER_URL` in dev).
  * Deny all unnecessary permissions via `session.defaultSession.setPermissionRequestHandler((_, __, cb) => cb(false))`.
  * Restrict `postBody` child windows strictly to `https://www.overleaf.com/docs` and restrict `shell.openExternal` to `https://` URLs only.
  * Check file existence before `net.fetch` (or catch errors) to return `new Response('Not Found', { status: 404 })`.

---

### SEC-04 — Medium: Misnamed `dockerignore` File & Docker/CI Configuration Issues
* **Locations:** `dockerignore`, `Dockerfile`, `.github/workflows/docker.yml`
* **Findings:**
  1. **`dockerignore` missing leading dot:** The file in the repository root is named `dockerignore` rather than `.dockerignore`. Docker ignores it completely, causing `docker build` to upload the entire workspace—including `.git/` (full commit history), `node_modules/`, `release/` (115 MB `.exe`), `.idea/`, and test files—into the build context and copy them into the `dev` and `build` image stages via `COPY . .`.
  2. **Unpinned base images & root user (`Dockerfile`):** Uses mutable tags (`node:22-alpine`, `nginx:alpine`) rather than pinned digests, and runs the `dev` stage as `root`.
  3. **CI token permissions & disabled tests (`.github/workflows/docker.yml`):** Workflow does not set least-privilege `permissions: { contents: read }`, and the `npm test` step is commented out (lines 39–40), allowing the failing unit test (`MyPlot.test.ts`) to go undetected in CI.
* **Recommendation:** Rename `dockerignore` to `.dockerignore` (and add `release` and `docs` to it), add `permissions: contents: read` to `.github/workflows/docker.yml`, fix and re-enable `npm test` in CI, and consider pinning base image digests.

---

### SEC-05 — Medium: Unbounded File Upload Size, Unbounded Undo Stack & Blob URL Leak
* **Locations:** `src/model/TexDocument.ts:18-36`, `src/model/UndoHistory.tsx:11-35`, `src/model/DownloadFile.tsx:20`
* **Findings:**
  1. **No upload size limit:** `readTexFile()` only validates the `.tex` filename extension (`endsWith(".tex")`) and calls `file.text()` with no size guard. A multi-megabyte `.tex` file can generate hundreds of thousands of parsed parameters (e.g., 1 MB generated 180,000 parameters in stress testing), freezing the UI when rendered as unvirtualized React inputs.
  2. **Unbounded undo memory:** `EditHistory` stores full document snapshots in `this.stack` with no cap on history depth; long editing sessions with large documents grow memory indefinitely.
  3. **Unreleased Blob URL:** `DownloadFile.tsx:20` calls `URL.createObjectURL(file)` without a matching `URL.revokeObjectURL(...)`.
* **Recommendation:** Enforce a reasonable upload size cap (e.g., 1–2 MB), cap `EditHistory` (e.g., 100 snapshots), and revoke object URLs after triggering download.

---

### SEC-06 — Low-Medium: Dependency Vulnerabilities (`npm audit`) & Unused Production Packages
* **Locations:** `package.json`, `package-lock.json`
* **Scan Result (`npm audit --json`, 488 total packages):**
  * **Critical:** 0 | **High:** 0 | **Moderate:** 6 | **Low:** 0
  * **Production dependencies (`18` packages):** **0 vulnerabilities.**
  * **Dev dependencies (`471` packages):** All 6 moderate entries originate from a single transitive build-time dependency: `minimatch` (`7.0.0–11.0.0`, [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) / CWE-405: potential denial of service via globparts amplification) pulled in by `electron-builder` (`app-builder-lib`, `@electron/universal`, `dmg-builder`, `electron-builder-squirrel-windows`). Because this package only runs during local packaging (not in the shipped renderer), runtime exposure is minimal.
* **Unused Dependencies:** `@codemirror/lang-javascript`, `@codemirror/state`, and `@codemirror/view` are listed under `dependencies` in `package.json` but are never imported anywhere in `src/`. They add unnecessary supply-chain surface and increase `app.asar` size (currently 24.75 MB).
* **Recommendation:** Remove unused `@codemirror/*` packages from `package.json`, and update `electron-builder` once an upstream release upgrades `minimatch` to `>=11.0.1` (note: `npm audit fix --force` would downgrade `electron-builder` to `25.1.0`, which is not recommended).

---

### SEC-07 — Low / Informational: Dev Test File Bundled in `public/`, Unsigned Binary, External Export Notice
* **Locations:** `public/test.html`, `package.json`, `src/model/ExportTikZ.tsx:21`
* **Findings:**
  1. `public/test.html`, `public/README.md`, and `public/LICENSE.md` are automatically copied into `dist/`, `app.asar`, and the Nginx production image.
  2. `TikZ-Viewer-0.0.0-portable.exe` is unsigned (`signAndEditExecutable: false`), which will trigger Windows SmartScreen warnings on other users' machines (standard for academic/non-commercial builds).
  3. Clicking **Export TikZ** immediately sends the full `.tex` document via `POST` to third-party `https://www.overleaf.com/docs` without a confirmation prompt or indication that content leaves the local machine.
* **Recommendation:** Remove or move `public/test.html` out of `public/`, label the export button clearly (e.g., "Export to Overleaf"), and plan for code signing only if distributing publicly.

---

## Part 2: System, Functional & Stress Testing Findings

### 1. Build, Static Analysis & Unit Test Results

| Test | Command | Result | Notes |
| --- | --- | --- | --- |
| ESLint | `npm run lint` | ✅ **PASS** | 0 errors, 0 warnings |
| TypeScript + Vite Build | `npm run build` | ✅ **PASS** | Compiled cleanly in 203 ms |
| Windows Portable Packaging | `npm run package:win` | ✅ **PASS** | Generated `release/TikZ-Viewer-0.0.0-portable.exe` (115.25 MB) |
| Vitest Unit Suite | `npm test -- --run` | ❌ **FAIL** | **SYS-01:** `src/model/MyPlot.test.ts:6` throws `ENOENT` for `samples/my-plot.tex` |

### 2. End-to-End Tests Against `release/TikZ-Viewer-0.0.0-portable.exe`

| Test ID | Scenario | Result | Observed Metrics / Details |
| --- | --- | --- | --- |
| **E2E-01** | Cold launch & Electron security context | ✅ **PASS** | Launched in `20,897 ms` (includes first NSIS self-extraction); loaded `app://localhost/`, `isSecureContext: true`, `nodeIntegrationDisabled: true`, 0 console/page errors |
| **E2E-02** | Empty-editor Download & Export guards | ✅ **PASS** | Triggered expected alerts: `"Please enter or upload code before downloading."` and `"Please enter or upload code before exporting."` |
| **E2E-03** | Invalid file upload (`notes.txt`) | ✅ **PASS** | Rejected non-`.tex` file and displayed alert `"Please choose a .tex file."` |
| **E2E-04** | Upload & render `samples/my_plot-1.tex` | ✅ **PASS** | Detected `1` block, `15` controls; first TikZJax WASM+core render completed in `1,438 ms`; rendered 1,619-byte `<svg>` (`Up to date`) |
| **E2E-05** | Parameter toggle, numeric edit, Undo, Copy | ✅ **PASS** | Checkbox toggled sliders `15 → 14 → 15`; edit updated TeX source; Undo button enabled and restored exact prior source; `navigator.clipboard.writeText` succeeded |
| **E2E-06** | Multi-block navigation (`samples/my_plot-2.tex`) | ✅ **PASS** | Detected `TikZ Picture 1 / 3` (15 sliders, rendered in `607 ms`); clicking **Next** navigated to `TikZ Picture 2 / 3` (15 sliders, rendered cleanly) |
| **E2E-07** | Broken syntax handling (`samples/broken_my_plot-1.tex`) | ✅ **PASS** | Handled gracefully without crash; status changed to `Error` with diagnostic `! Package tikz Error: Giving up on this path. Did you forget a semicolon?.` in `611 ms` |
| **E2E-08** | Security sample (`samples/fake_my_plot.tex`) | ✅ **PASS** | Parsed `5` controls and rendered 9,104-byte `<svg>` in `608 ms`; `0` alerts fired, `0` console/page errors |
| **E2E-09** | Standalone relocation (path with spaces) | ✅ **PASS** | Copied standalone `.exe` only to a separate temp folder (`Portable Test Dir`); booted `app://localhost/`, mounted `TikZ Viewer`, and loaded TikZJax with no repo files present |
| **E2E-10** | Offline readiness | ✅ **PASS** | All UI bundles, `/v1/tikzjax.js`, `/v1/fonts.css`, BaKoMa `.ttf` fonts, `.wasm` (612,530 bytes), and `.bin` stream load exclusively from local `app://localhost/` inside `app.asar` |

### 3. Performance & Stress Test Results

| Test Case | Input Profile | Result | Timing / Output |
| --- | --- | --- | --- |
| **STRESS-01** | Rapid parameter edits in portable `.exe` (20 updates over ~600 ms) | ✅ **PASS** | Debounce + latest-wins render queue settled on final value (`50`) with `Up to date` SVG in `1,267 ms` total; 0 errors |
| **STRESS-02** | Long option without `=` (10 KB) | ✅ **PASS** | `0.63 ms` (2 params) — no ReDoS |
| **STRESS-03** | 5,000 repeated commas in options | ✅ **PASS** | `0.11 ms` (3 params) — no ReDoS |
| **STRESS-04** | 1,000 repeated color mixes (`red!50,`) | ✅ **PASS** | `0.80 ms` (1,002 params) — no ReDoS |
| **STRESS-05** | 200 `tikzpicture` blocks (17.9 KB) | ✅ **PASS** | `2.89 ms` (1,000 params) — linear scaling |
| **STRESS-06** | Unclosed `\begin{tikzpicture}` (1 MB) | ✅ **PASS** | `1.19 ms` (0 blocks) — no ReDoS |
| **STRESS-07** | Single 1 MB block (45,000 `\draw` statements) | ⚠️ **PASS (Parser) / Risk (UI)** | Parser completed in `203.88 ms`, but produced `180,000` parameters (unbounded DOM rendering risk — see SEC-05) |

---

## Part 3: System & Functional Defects Summary

### SYS-01 — High: Broken Unit Test & Missing Test Assertions
* **Location:** `src/model/MyPlot.test.ts:5-12`
* **Issue:** Reads `samples/my-plot.tex`, which does not exist (actual sample files are `samples/my_plot-1.tex` and `samples/my_plot-2.tex`), causing `npm test` to fail immediately. Furthermore, the test only calls `console.table(...)` without any `expect(...)` assertions.
* **Recommendation:** Update the sample path, add real assertions covering `parseTikzBlocks`, `controlFor`, `applyParameter`, `EditHistory`, and `remapOffset`, and uncomment `npm test` in `.github/workflows/docker.yml`.

### SYS-02 — Medium: Hardcoded Slider Ranges Clamp Out-of-Range TeX Values
* **Location:** `src/model/Controls.ts:21-58`
* **Issue:** `controlFor()` uses fixed ranges (`coordinate: -50..50`, `length: 0..50`, `angle: 0..360`, `default: -100..100`) regardless of the parsed value. Testing confirmed that valid TeX parameters such as `rotate=-45`, `line width=80pt`, `(150, -120)`, `circle (75)`, and `1e2` fall outside their slider's `[min, max]`, causing the HTML range input thumb to clamp while the number box displays the true value. Additionally, lines 21–33 define an unused `_spec` helper discarded with `void _spec;`.
* **Recommendation:** Dynamically expand `min`/`max` when `p.value` lies outside the default range, and remove dead code (`_spec`).

### SYS-03 — Low: Missing Semicolon Merges Next Statement Into Previous Scope
* **Location:** `src/model/Parse.ts:126-134`
* **Issue:** Observed on `samples/broken_my_plot-1.tex`: when `\filldraw` omits its trailing `;`, `statementEnd()` scans through the next `\fill` command, attributing `blue mix %` and `(2.5,0)` to `filldraw 1` instead of `fill 1`. Expected for invalid TeX, but worth noting.

### SYS-04 — Low: Silent Non-Latin-1 Character Replacement & Escaped Backslash Comment Edge Case
* **Locations:** `src/model/TikZRenderer.tsx:97`, `src/model/Parse.ts:98`
* **Issues:**
  1. `TikZRenderer.tsx:97` silently replaces any character outside `\u0000-\u00FF` (e.g., Greek letters `α`, arrows `→`, Unicode minus `−`) with `?` without notifying the user.
  2. `Parse.ts:98` `stripComments()` uses `/(^|[^\\])%.*$/gm`, which fails to treat `%` as a comment when immediately preceded by a LaTeX newline `\\` (e.g., `\\% comment`).

### SYS-05 — Low / Informational: Portable `.exe` Cold-Start Extraction Latency
* **Location:** `release/TikZ-Viewer-0.0.0-portable.exe` (115.25 MB)
* **Observation:** Cold launch took ~20.9 s on first run due to NSIS self-extraction of the Electron runtime and `app.asar` to `%TEMP%`. Subsequent rendering inside the app is fast (~0.6–1.4 s). This is an inherent tradeoff of single-file portable Electron bundles compared to an unpacked folder or Tauri.

---

## Prioritized Remediation Checklist
1. **[High] ✅ Completed** — Added strict Content Security Policy (`electron/main.cjs`, Vite production build plugin in `vite.config.ts`, and `nginx.conf` in `Dockerfile`), stripped `\special{dvisvgm:raw ...}` / `\special{html ...}` in `src/model/TikZRenderer.tsx`, and added `DOMPurify` SVG sanitization in `src/view/TikZPreview.tsx` (`SEC-01`, `SEC-02`).
2. **[High] ✅ Completed** — Fixed `src/model/MyPlot.test.ts` with 6 real assertions (parser, parameter edits, special-directive stripping, upload extension/size validation, undo cap) and re-enabled `npm test -- --run` in `.github/workflows/docker.yml` (`SYS-01`).
3. **[Medium] ✅ Completed** — Replaced `dockerignore` with `.dockerignore` and excluded `release` and `docs` (`SEC-04`).
4. **[Medium] ✅ Completed** — Hardened `electron/main.cjs`: added `will-navigate` guard, least-privilege permission handlers (allowing only `clipboard-sanitized-write` for `app://localhost/`), restricted `postBody` windows strictly to `https://www.overleaf.com/docs`, restricted `shell.openExternal` to `https://`, and returned clean `404` responses on missing paths (`SEC-03`).
5. **[Medium] ✅ Partially Completed (per request)** — Added 2 MB upload cap in `src/model/TexDocument.ts`, capped `EditHistory` at 100 steps in `src/model/UndoHistory.tsx`, and revoked Blob URLs in `src/model/DownloadFile.tsx` (`SEC-05`). *Deferred:* dynamically expanding slider bounds in `src/model/Controls.ts` (`SYS-02`).
6. **[Low] ✅ Completed** — Removed unused `@codemirror/*` packages from `package.json` (`app.asar` reduced from 24.75 MB to 23.60 MB), deleted `public/test.html`, and added `permissions: contents: read` to `.github/workflows/docker.yml` (`SEC-06`, `SEC-07`, `SEC-04`).

---

## Post-Remediation Verification
* `npm run lint`: **PASS** (0 errors, 0 warnings)
* `npm test -- --run`: **PASS** (6/6 tests passing in `src/model/MyPlot.test.ts`)
* `npm run build` & `npm run package:win`: **PASS** (`release/TikZ-Viewer-0.0.0-portable.exe`, 115.12 MB)
* Live Electron E2E & security re-verification: **PASS** — confirmed `cspMetaPresent: true`, HTTP `Content-Security-Policy` header active, `will-navigate` blocked external navigation (`stayedOnAppAfterNavAttempt: true`), `404` returned on missing/traversal paths, `clipboard-write` granted with user gesture while `geolocation` is denied, all 4 sample `.tex` files + rapid slider stress test + standalone relocation + clean process exit passed with 0 console/page errors.
