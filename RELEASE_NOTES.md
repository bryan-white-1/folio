Updated: 2027-01-01 21:37 KST (UTC+09:00)

# Folio 0.2.20 — Update checks

- Check GitHub automatically at startup or choose **More → Check for updates**. Settings lets you disable the daily check.
- Download and verify the Windows installer while editing. Folio checks for unsaved changes before closing. For unsigned installations, run the selected MSI in File Explorer. Portable builds link to the new ZIP.
- Install 0.2.20 manually to enable checks for subsequent versions.

Windows x64 packages are unsigned. Save your documents and close Folio before running the online MSI. The installer downloads WebView2 if needed. The portable ZIP, SHA-256 checksums and MSI manifest are included below.

[Changes since 0.2.19](https://github.com/bryan-white-1/folio/compare/v0.2.19...v0.2.20)

# Folio 0.2.19 — File management and list editing

- Right-click a folder or press **Shift+F10** to open it in File Explorer, copy its path, or paste files. Registered folders also offer favorites and **Remove folder from list**. The star stays visible, and removing a folder keeps its files and open tabs intact.
- Select multiple files in one folder with **Ctrl** or **Shift**. Copy saved files between Folio and File Explorer, copy paths with **Ctrl+Shift+C**, or send local files to the Recycle Bin after confirmation. When a name is already taken, keep both copies, skip the file, or cancel.
- New documents start their first Save dialog in the selected folder. When several tabs have unsaved changes, review them together before exiting.
- In rendered lists, use **Tab** and **Shift+Tab** to adjust indentation. On an empty item, **Backspace** removes the marker and **Enter** returns to body text. Checkboxes align with the first line of each item.

Windows x64 downloads include the online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. The MSI downloads WebView2 if needed. Packages are unsigned.

[Changes since 0.2.18](https://github.com/bryan-white-1/folio/compare/v0.2.18...v0.2.19)

# Folio 0.2.18 — Multiple folders and favorites

- Use **Add folder** in the Files pane or the Folio menu to browse several folders at once. Folio remembers your folders across restarts.
- Star a folder to move its tree to the top of the list. Remove the star to return it to its original order. Expanded subfolders stay open as you move the tree.
- Open individual files without adding their parent folders. **Remove folder** takes a folder off the list and leaves your files and open tabs intact.

Windows x64 downloads include the online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. The MSI downloads WebView2 if needed. Packages are unsigned.

[Changes since 0.2.17](https://github.com/bryan-white-1/folio/compare/v0.2.17...v0.2.18)

# Folio 0.2.17 — Compact workspace, focus mode and typography

- Open the **Folio** menu for file actions. Document tabs and formatting tools now share a compact two-row layout.
- Choose **Enter focus mode** from the More menu for a distraction-free view. Use **Aa** to show formatting tools and **Esc** to dismiss them.
- Adjust interface and document text separately in Settings. Rendered Markdown now defaults to **14 px** alongside a **13 px** interface. Saved sizes are preserved. If you previously saved 15 px, select 14 px in Settings to use the new default.
- Try the **White** theme or zoom the workspace from 80% to 150% with **Ctrl + mouse wheel**. Press **Ctrl+0** to restore 100%.

Windows x64 downloads include the online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. The MSI downloads WebView2 if needed. Packages are unsigned.

[Changes since 0.2.16](https://github.com/bryan-white-1/folio/compare/v0.2.16...v0.2.17)

# Folio 0.2.16 — HTML preview, image editing and source search

- Open UTF-8 HTML and HTM files in **Preview**, edit the original in **Source**, or use **Split view** for live updates. Local stylesheets and images under the document folder are supported. Scripts and remote resources are blocked in Folio. **Open in browser** opens the saved file externally after confirmation.
- Crop, resize, rotate and flip static PNG, JPEG and WebP images. Save a separate copy from an image tab or update a selected image in Markdown. Undo and redo are available during editing.
- Use **Ctrl+F** to find and **Ctrl+H** to replace in Markdown source and Text tabs. The compact search panel supports regular expressions, case matching and selecting all matches.

Windows x64 downloads include the online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. The MSI downloads WebView2 if needed. Packages are unsigned.

[Changes since 0.2.15](https://github.com/bryan-white-1/folio/compare/v0.2.15...v0.2.16)

# Folio 0.2.15 — Word export and refreshed menus

- In a Markdown tab, select **More → Export to Word…** to save the current edits as a .docx. Headings, lists, tables and text formatting remain editable in Word.
- Embedded and local images travel with the document. Mermaid diagrams include a vector image and a PNG fallback. A missing image or invalid diagram is reported with its Markdown line.
- The **More** menu groups document, export and view commands. Use the arrow keys to navigate and Esc to close the menu.
- A folded page with an M marks Markdown files. The file tree, tabs and recent files share the same icons. Long names keep their extensions visible.

Windows x64 downloads include the online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. The MSI downloads WebView2 if needed. Packages are unsigned.

[Changes since 0.2.14](https://github.com/bryan-white-1/folio/compare/v0.2.14...v0.2.15)

# Folio 0.2.14 — Embedded images in Markdown

- Share a Markdown document and its local images as one file. **Settings → Embed images in Markdown** is enabled by default, including after an upgrade.
- Save an existing document to embed its linked local images. Turn the setting off and save to extract embedded images into an adjacent `assets` folder. PNG data is preserved in both directions.
- Open and save UTF-8 documents up to 50 MiB, including embedded image data.

Windows x64 downloads include the online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. The MSI downloads WebView2 if needed. Packages are unsigned.

[Changes since 0.2.13](https://github.com/bryan-white-1/folio/compare/v0.2.13...v0.2.14)

# Folio 0.2.13 — Faster typing in large Markdown files

- Source mode shares Markdown analysis across formatting controls and looks up blocks around the current selection.
- Rendered mode batches Markdown serialization after a typing pause and commits pending edits for save, mode switches and undo.
- On a 105.7 KiB benchmark document, median input-to-frame latency fell from 123.3 to 11.8 ms in source mode and from 23.3 to 7.5 ms in rendered mode (Windows Edge, seven measured keystrokes).

Windows x64 downloads include the online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. The MSI downloads WebView2 if needed. Packages are unsigned.

[Changes since 0.2.12](https://github.com/bryan-white-1/folio/compare/v0.2.12...v0.2.13)

# Folio 0.2.12 — File icons and neutral highlights

- Tabs and the file tree share icons for Markdown, text, images, React, TypeScript, JSON and other code. The active tab uses its file type color.
- The default light theme uses white surfaces and rounded gray selections. Workspace actions use consistent 16 px icons.
- In the Mermaid viewer, use Ctrl + mouse wheel to zoom around the pointer, or drag with the left mouse button to pan.

Windows x64 downloads include the online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. The online MSI downloads WebView2 if needed. Packages are unsigned.

[Changes since 0.2.11](https://github.com/bryan-white-1/folio/compare/v0.2.11...v0.2.12)

# Folio 0.2.11 — Six workspace themes

- Open **More (⋯) → Color theme** to choose Green, Explorer Light, Sky Blue, Paper, Lavender or Dark. Folio applies your choice immediately and restores it on restart.
- Explorer Light pairs a blue-gray tab strip with blue selection highlights. Sky Blue uses a paler strip, Paper gives the editor a cream background, and Lavender uses violet accents.

**Windows downloads** include the x64 online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. The online MSI downloads WebView2 if needed. Packages are unsigned.

[Changes since 0.2.10](https://github.com/bryan-white-1/folio/compare/v0.2.10...v0.2.11)

---

Updated: 2026-11-23 21:03 KST (UTC+09:00)

# Folio 0.2.10 — Follow links to headings

- Click a Markdown link such as `[설치 방법](#설치-방법)` to jump to that heading in the rendered document.
- Repeated headings use numbered anchors such as `#설치-방법-1`. Percent-encoded Korean anchors also work.
- Line links such as `#L20` continue to open the requested line in source mode.

**Windows downloads** include the x64 online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. The online MSI downloads WebView2 if needed. Packages are unsigned.

[Changes since 0.2.9](https://github.com/bryan-white-1/folio/compare/v0.2.9...v0.2.10)

---

Updated: 2026-11-23 13:40 KST (UTC+09:00)

# Folio 0.2.9 — A brighter light theme

- The sidebar and formatting toolbar share the editor’s white background. A pale green tint separates the top bar and inactive tabs.
- Hovering over a file or outline entry gives it a pale mint background. The selected row uses a stronger mint fill and a green left edge. Pressed formatting tools use the same selection colors.
- The active document tab keeps its white background and green top edge when focus moves into the editor.

**Windows downloads** include the x64 online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. The online MSI downloads WebView2 if needed. Packages are unsigned.

[Changes since 0.2.8](https://github.com/bryan-white-1/folio/compare/v0.2.8...v0.2.9)

---

Updated: 2026-11-22 19:28 KST (UTC+09:00)

# Folio 0.2.8 — Follow Markdown file links

- Click a link in a rendered table or paragraph to open a local file in a new tab. Folio resolves relative paths from the Markdown document and reuses an existing tab for the same file.
- Follow links such as `[Dashboard](../frontend/src/pages/Dashboard.tsx#L14)` to jump to the specified source line.
- Click an HTTP or HTTPS link to open it in the default browser.

**Windows downloads** include the x64 online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. The online MSI downloads WebView2 if needed. Packages are unsigned.

[Changes since 0.2.7](https://github.com/bryan-white-1/folio/compare/v0.2.7...v0.2.8)

---

Updated: 2026-11-20 00:40 KST (UTC+09:00)

# Folio 0.2.7 — Image preview and file navigation

- Preview PNG, JPEG, GIF, WebP and SVG files in their own tabs. Fit an image to the window or enter a zoom percentage.
- Reload externally modified files from the editor. Folio asks before discarding local edits.
- Open JavaScript, TypeScript, TSX, YAML and HTML files with automatic syntax highlighting. Switching from large single-line documents preserves the editing session.
- Move focus across fixed-width tabs with the arrow buttons and press Enter to switch. The open-file menu shows up to 20 rows and scrolls to every tab. Folder chevrons and compact editing toolbars make more room for the document.

**Windows downloads** include the x64 online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Save your work and close Folio before upgrading. The MSI upgrades previous MSI installations. If you installed an older EXE edition, uninstall it first. The online MSI downloads WebView2 when needed. This release is unsigned.

[Changes since 0.2.6](https://github.com/bryan-white-1/folio/compare/v0.2.6...v0.2.7)

---

Updated: 2026-11-07 11:21 KST (UTC+09:00)

# Folio 0.2.6 — Text colors and editing improvements

- **Text colors:** rendered/source selection formatting, 20-color palette, HEX input, default-color restoration, mixed-color state and shared Undo/Redo. Colors persist as inline HTML spans; external Markdown renderers may omit them.
- **Color-free export:** create a `.plain.md` copy while preserving the open document, path and editing history.
- **New documents:** choose Markdown or Text from **+ New**, with keyboard navigation and English/Korean labels; `Ctrl+N` continues to create Markdown.
- **Table editing:** Enter at the end of the last cell adds a body row with inherited widths/alignment. Improved clipboard selection synchronization.
- **Checklist layout:** first-line checkbox alignment remains consistent across line spacing, wrapping and nesting.

**Downloads:** Windows x64 online MSI, portable ZIP, SHA-256 checksums and MSI manifest. Close Folio before upgrading. MSI updates previous MSI installations; uninstall an older EXE edition first. WebView2 is required and downloaded by the online MSI only when missing. Packages are unsigned.

**Validation:** 44 unit tests, 114 production UI tests, native storage checks, 13 real-WebView2 integration checks, six refresh checks and six workspace scenarios passed. Isolated MSI install, 0.2.5→0.2.6 upgrade, payload hashes, repair, downgrade protection, installed-app integration and uninstall/document preservation passed. Windows 11 x64 with existing WebView2 was tested; fresh runtime installation and native export-dialog interaction remain unverified. See [TEST_RESULTS.md](TEST_RESULTS.md).

[Changes since 0.2.5](https://github.com/bryan-white-1/folio/compare/v0.2.5...v0.2.6)

---

# Folio 0.2.5 — Project tabs and Text editing

- **Project browsing:** open a folder, expand children on demand, and toggle excluded dependency/build directories. Linked directories are not expanded.
- **Document tabs:** independent undo, selection and scroll positions; `Ctrl+W` to close, `Ctrl+Tab` to switch, and **Save all** / **Reload from disk** commands. Recovery and external-change checks cover all open documents.
- **Text editing:** Python, JSON, Java, C, C++ and plain UTF-8 text with syntax highlighting, language selection, indentation, word wrap and `Ctrl+G`. Text saves preserve BOM, untouched mixed line endings, whitespace and missing final newlines. Syntax highlighting does not execute code.
- **Editor contrast:** coordinated light/dark backgrounds for active tabs, Text, Markdown source and rendered documents, with clearer syntax colors.

**Downloads:** Windows x64 online MSI and portable ZIP, SHA-256 checksums and MSI package manifest. MSI upgrades the previous MSI installation; close Folio before updating. Existing EXE installations must first be uninstalled. WebView2 is required; the online MSI downloads it only when missing. Packages are unsigned.

**Validation:** 36 unit tests, native storage checks and 13 real-WebView2 integration scenarios passed, including system clipboard. Six refresh checks and six workspace scenarios passed. Isolated MSI installation, upgrade, repair, downgrade protection, installed-app integration and removal passed. The initial UI run passed 83/85; the complete 85/85 suite passed without code changes on rerun. Full results and installer coverage are recorded in [TEST_RESULTS.md](TEST_RESULTS.md).

**Scope:** Native host; Legacy retains single-document Markdown editing. UTF-8 files up to 10 MiB; binary and unsupported encodings are rejected. Normal-exit session restoration is not included. See [test evidence](TEST_RESULTS.md) and [installation details](INSTALLER.md).

[Changes since 0.2.4](https://github.com/bryan-white-1/folio/compare/v0.2.4...v0.2.5)

---

# Folio 0.2.4 — Windows MSI installer

- **MSI installation:** double-click `Folio-Setup-0.2.4-win-x64-online.msi`. Installs for the current user, with a Start menu shortcut, optional desktop shortcut and Markdown integration. Downloads WebView2 only when missing. No developer tools or .NET runtime are needed on the target PC.
- **Updates and removal:** Windows Installer repair, MSI major upgrades and downgrade protection. Uninstallation preserves user documents, settings, recovery data and shared WebView2.
- **Heading navigation:** improved caret/focus placement when selecting a heading, including repeated selection, without changing document content.
- **First-table editing:** insert a paragraph before a document's first table using the keyboard or the top boundary, with shared Undo/Redo.
- **Korean fonts:** choose a locally installed document font, preview changes, save or cancel, and restore the default.

**Switching from EXE to MSI:** save your work and close Folio; uninstall the existing Folio EXE edition in Windows Settings, then run the MSI. The MSI detects an existing EXE installation and explains this requirement. Documents and `%LOCALAPPDATA%\Folio` settings are retained. Subsequent MSI releases upgrade the installed MSI directly.

**Downloads:** MSI, SHA-256 checksum and JSON package manifest. The online MSI needs internet only if WebView2 is missing. The build also supports an offline MSI using `./build.ps1 -Msi -RuntimeMode Offline`.

**Platform:** Windows x64; Windows 11 is the tested environment. The installer UI is English; the editor supports Korean and English. Packages are unsigned. First-time WebView2 deployment on a clean PC and Windows 10 require separate environment validation. See [installation details](INSTALLER.md) and [test evidence](TEST_RESULTS.md).

[Changes since 0.2.3](https://github.com/bryan-white-1/folio/compare/v0.2.3...v0.2.4)

---

# Folio 0.2.3 — Preserve your document on refresh

Windows x64 Native maintenance release. The Markdown editor and local file format remain compatible with 0.2.2.

## Fixes

- **Refresh no longer replaces an open document with the welcome README.** The Windows host blocks editor-page reloads after initial navigation, including F5, Ctrl+R and forced reload attempts. The open file, unsaved text, document identity and Undo/Redo history stay intact.
- **Save and close remain responsive after refresh attempts.** Preventing the editor/host document-ID mismatch removes the resulting snapshot timeout. The same fix is included in the optional Legacy WinUI source build; downloadable binaries use the Native host.
- **Compatible hard line breaks.** Shift+Enter in rendered mode saves Markdown hard breaks as two trailing spaces followed by a newline. Existing backslash hard breaks normalize when edited; code and preserved HTML retain their literal backslashes.

## Downloads

- **Folio-Setup-0.2.3-win-x64-online.exe**: per-user Windows installer. Save your work, close Folio, then run the installer to upgrade. Shared WebView2 is downloaded only if missing.
- **Folio-0.2.3-native-win-x64.zip**: portable app. Extract the whole folder and run Folio.exe; keep its supporting files together. WebView2 must already be installed.
- SHA-256 checksum files and the installer JSON manifest accompany the downloads. GitHub's automatic source archives contain source code, not the runnable app.

## Validation and compatibility

The release passed 33 web unit tests, native storage checks, 11 real-WebView2 integration scenarios and six refresh regression checks. The production UI suite passed 71 of 75 tests initially; all four timed-out tests passed when rerun with one worker and the same timeout. The refresh fix also passed six checks on the Legacy host. See [validation records](TEST_RESULTS.md) for evidence and limitations.

Windows 11 x64 is the tested platform. Packages are unsigned. Physical keyboard/IME, Excel, screen readers, Windows 10 and first-time WebView2 installation remain outside this release's automated coverage.

[README](README.md) · [Installation](INSTALLER.md) · [Changes since 0.2.2](https://github.com/bryan-white-1/folio/compare/v0.2.2...v0.2.3)
