# Feature Documentation: Portable Desktop Executable

## Overview
Package the TikZ Viewer web application (Vite + React + TypeScript + TikZJax) into a standalone, portable Windows executable (`.exe`) using Electron and `electron-builder`. The executable bundles the compiled frontend and all offline TikZJax assets (`.wasm`, `.bin`, scripts, and BaKoMa fonts) so users can launch the application with a single double-click without installing Node.js, running terminal commands, or going through a system installer.

---

## User Story
> User is able to launch the software using a `.exe`/clickable desktop file.

---

## Acceptance Criteria

### AC-1: Portable Launch Without Installation or Terminal
* **Given** a user has the portable executable (`TikZ-Viewer-<version>-portable.exe`) on a Windows machine without Node.js, a web server, or prior installation of TikZ Viewer
* **When** the user double-clicks the `.exe` file
* **Then** the TikZ Viewer desktop application launches directly in a native application window without requiring an installer, administrator privileges, or command-line steps.

### AC-2: Bundled UI and TikZJax Assets Load Properly
* **Given** the user launches the portable `.exe`
* **When** the application window finishes loading
* **Then** the full TikZ Viewer interface (toolbar, code editor, live preview pane, and parameter panel) renders cleanly over the internal `app://localhost/` protocol, and all bundled assets (`/v1/tikzjax.js`, `/v1/fonts.css`, BaKoMa `.ttf` fonts, the TikZJax `.wasm` binary, and the `.bin` core dump) load with HTTP `200` status and no protocol/CORS errors.

### AC-3: Offline Editing, Parameter Detection, and Live TikZ Preview
* **Given** the portable application is open on a machine with no internet connection
* **When** the user uploads or pastes a `.tex` file containing one or more `\begin{tikzpicture}...\end{tikzpicture}` blocks and modifies parameters using the controls
* **Then** the application detects and highlights the TikZ blocks, updates the TeX source as parameters change, and renders the updated SVG preview locally using the bundled TikZJax engine.

### AC-4: Local Save, Clipboard Copy, and Undo
* **Given** the user has non-empty TeX code in the editor inside the portable application
* **When** the user clicks **Download TikZ**, **Copy TikZ**, or **Undo**
* **Then**:
  * **Download TikZ** prompts the user to save `modifiedTeXCode.tex` locally with the current editor contents.
  * **Copy TikZ** copies the current TeX source to the system clipboard (enabled by the secure `app://` context).
  * **Undo** reverts the editor to the previous state.

### AC-5: Overleaf Export From Desktop Window
* **Given** the user has non-empty TeX code in the editor and an active internet connection
* **When** the user clicks **Export TikZ**
* **Then** the form `POST` submission to `https://www.overleaf.com/docs` opens in a separate sandboxed window while the main TikZ Viewer window remains open with the user's work intact.

### AC-6: Portability Across Locations and Clean Shutdown
* **Given** the portable `.exe` is copied or moved to a different directory (such as the Desktop, a folder containing spaces, or a removable USB drive)
* **When** the user launches the `.exe` from the new location and subsequently closes the window
* **Then** the application runs identically from the new location with no broken asset paths, and closing the window exits the application cleanly with no lingering background processes.

### AC-7: Reproducible Packaging Build
* **Given** a developer has the project repository and its dependencies installed
* **When** the developer runs `npm run package:win` (or `npm run package` on Windows)
* **Then** TypeScript compilation, the Vite production build, and `electron-builder` succeed without errors and produce `release/TikZ-Viewer-<version>-portable.exe`.

---

## Test Cases

### TC-01: First-Time Launch via Double-Click
* **Linked AC:** AC-1, AC-2
* **Preconditions:** `TikZ-Viewer-<version>-portable.exe` is present on a Windows machine; no Vite dev server is running.
* **Steps:**
  1. Double-click `TikZ-Viewer-<version>-portable.exe` in File Explorer.
  2. Wait for the window to open and finish rendering.
* **Expected Result:** A desktop window titled **TikZ Viewer** (default size 1280×860) opens with the toolbar, editor textarea, preview area, and parameter panels visible. No installer wizard, UAC prompt, or terminal window is required.

### TC-02: Verify Bundled TikZJax Asset Loading
* **Linked AC:** AC-2
* **Preconditions:** The portable `.exe` is launched.
* **Steps:**
  1. Paste a valid `.tex` file (e.g., `samples/my_plot-1.tex`) into the editor.
  2. Observe the TikZ preview pane until rendering completes.
* **Expected Result:** TikZJax loads `/v1/tikzjax.js`, `/v1/fonts.css`, the `.wasm` binary, and the `.bin` core dump without timeout or fetch errors, and displays the rendered SVG graphic with math/axis labels in the correct fonts.

### TC-03: Offline Operation
* **Linked AC:** AC-3
* **Preconditions:** Network/Wi-Fi is disconnected on the test machine.
* **Steps:**
  1. Launch `TikZ-Viewer-<version>-portable.exe`.
  2. Click **Upload** (or paste) `samples/my_plot-1.tex`.
  3. Adjust a slider/control in the Parameter Panel.
  4. Switch between blocks (if multiple `tikzpicture` blocks are present, e.g., `samples/my_plot-2.tex`).
* **Expected Result:** Uploading, parsing, parameter updates, block navigation, and live SVG rendering all succeed completely offline.

### TC-04: Download Modified `.tex` File
* **Linked AC:** AC-4
* **Preconditions:** Application is open with modified TeX code in the editor.
* **Steps:**
  1. Click **Download TikZ**.
  2. Confirm the save location in the native Windows Save dialog.
  3. Open the saved `.tex` file in a text editor.
* **Expected Result:** A native Save dialog appears pre-filled with `modifiedTeXCode.tex`, and the saved file matches the exact TeX code in the editor.

### TC-05: Copy TikZ to System Clipboard
* **Linked AC:** AC-4
* **Preconditions:** Application is open with TeX code in the editor.
* **Steps:**
  1. Click **Copy TikZ**.
  2. Open Notepad (or another external editor) and press `Ctrl+V`.
* **Expected Result:** The full TeX source from the editor is pasted into Notepad without clipboard permission errors.

### TC-06: Export TikZ to Overleaf
* **Linked AC:** AC-5
* **Preconditions:** Application is open with TeX code in the editor and the machine is connected to the internet.
* **Steps:**
  1. Click **Export TikZ**.
* **Expected Result:** A new sandboxed window opens to Overleaf (`https://www.overleaf.com/docs`) with the TeX code submitted via `POST`. The main TikZ Viewer window remains open and unchanged.

### TC-07: Empty Editor Guard on Download and Export
* **Linked AC:** AC-4, AC-5
* **Preconditions:** Application is open with an empty editor.
* **Steps:**
  1. Click **Download TikZ**.
  2. Dismiss the alert, then click **Export TikZ**.
* **Expected Result:** Appropriate alert dialogs inform the user to enter or upload code before downloading/exporting; no empty file save dialog or Overleaf window is opened.

### TC-08: Relocation / True Portability & Clean Exit
* **Linked AC:** AC-6
* **Preconditions:** `TikZ-Viewer-<version>-portable.exe` is built in `release/`.
* **Steps:**
  1. Copy ONLY `TikZ-Viewer-<version>-portable.exe` (without `win-unpacked/` or any project files) to a new folder with spaces in its name (e.g., `Desktop\TikZ Test Folder\`).
  2. Double-click the copied `.exe` and verify the app loads and renders a sample `.tex` file.
  3. Close the application window using the `X` button.
  4. Check Windows Task Manager for any remaining `TikZ Viewer` processes.
* **Expected Result:** The app launches and renders normally from the new standalone location, and closing the window terminates all application processes cleanly.

### TC-09: Reproducible Build Verification
* **Linked AC:** AC-7
* **Preconditions:** Clean checkout of the branch with `npm install` completed.
* **Steps:**
  1. Run `npm run lint`.
  2. Run `npm run package:win`.
* **Expected Result:** Linting passes with zero errors, TypeScript and Vite build `dist/` cleanly, and `release/TikZ-Viewer-<version>-portable.exe` is created.

---

## Build & Run Reference
* **Run locally in Electron:** `npm run electron`
* **Build Windows portable `.exe`:** `npm run package:win` (outputs `release/TikZ-Viewer-<version>-portable.exe`)
* **Build for current OS:** `npm run package`
* **Automated CI Release:** `.github/workflows/build-exe.yml` automatically lints, tests, versions (`<major>.<minor>.<run_number>`), builds the portable `.exe`, and publishes a GitHub Release on every push or merged PR to `main`.
