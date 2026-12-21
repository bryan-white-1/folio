Updated: 2026-12-21 12:51 KST (UTC+09:00)

# Folio

**A lightweight Windows Markdown editor for everyday notes, visual documents, and AI-assisted work.**

Edit the document as you read it. Turn Mermaid code into diagrams, navigate by headings, adjust tables and images, and keep everything in local Markdown files.

**Windows x64 MSI installer.** No account, server, or subscription is required for local editing.

[Download for Windows x64](https://github.com/bryan-white-1/folio/releases/download/v0.2.18/Folio-Setup-0.2.18-win-x64-online.msi) · [Release notes](https://github.com/bryan-white-1/folio/releases/tag/v0.2.18) · [Features](#features) · [Build from source](#build-from-source) · [Apache-2.0](LICENSE)

**Current release: 0.2.18** — Browse multiple folders in one file tree and star your favorites to keep them at the top. See the [English release notes](RELEASE_NOTES.md).

![Folio's English interface with a Markdown heading outline, Mermaid workflow, and editable table](docs/images/folio-overview.png)

## Why Folio exists

Markdown is a natural home for project notes, specifications, and documents written with AI assistance. Working with those files should feel just as straightforward: read a diagram, find a section, make a table readable, resize a screenshot, and give an AI tool the exact path to the document.

Folio brings these everyday needs into a small, focused Windows app. Its purpose is to make local Markdown comfortable to read and edit, with practical details that save repeated trips to a file manager or a separate preview window. Your documents remain ordinary files you can keep in a project folder, track in Git, or use with other tools.

## Project and Text editing

Folio includes a project file tree and document tabs, plus a Text editor for Python, JSON, YAML, HTML, JavaScript (including TS and TSX), Java, C, C++, and plain text. These features are included in the MSI and portable ZIP.

Use **Add folder** in the Files pane or Folio menu to keep multiple folders across restarts. Star a root to move it to the top of the list. Unstar it to restore its original position among unstarred roots. Added folders cannot overlap. Opening a file leaves the folder list unchanged. **Reveal active file** is available for files inside an added folder. Removing a folder from the list leaves files and open tabs intact.

Markdown files use the existing rendered/source editor; other supported UTF-8 text files use Text mode. Tabs retain independent undo, selection, and scroll positions. Close a tab with `Ctrl+W`, switch with `Ctrl+Tab`, and use **More → New text document / Save all / Reload from disk**. Text mode supports language selection, indentation settings, word wrap, and `Ctrl+G` to go to a line. Files remain local; syntax highlighting does not execute code.

Text saves preserve BOM, untouched line endings (including mixed endings), whitespace, and the absence of a final newline. Recovery and external-change checks cover all open documents. Folder browsing loads children on expansion and skips common dependency and build directories. Linked directories are not expanded. Legacy retains its single-document Markdown workflow.

## HTML preview

Open a UTF-8 `.html` or `.htm` file with `Ctrl+O` or from the file tree. **Preview** shows a static copy. **Source** edits the original text. **Split view** updates the preview as you type and stacks the panes in narrow windows. Use `Ctrl+Shift+M` to switch between preview and source. Find opens the source search panel.

Native Folio loads relative CSS and images within the document folder, including subfolders. Refresh the preview after changing these files. Scripts, form submissions, link navigation and remote resources are blocked. **Open in browser** opens the last saved file with the Windows HTML file association after confirmation. Only open trusted files externally, since scripts may run there.

## Text colors and editing improvements

Apply text colors in rendered or source mode using a 20-color palette or a six-digit HEX value. Restore the default color, undo changes, or export a color-free `.plain.md` copy without changing the open document. Colors use inline HTML spans; external Markdown tools may omit them.

Choose Markdown or Text from **+ New**. Press Enter at the end of the last table cell to add a row; other table Enter behavior is preserved. Checklist alignment and table clipboard selection are also improved.

## Features

| Feature | What you can do |
| --- | --- |
| **Word export** | Choose **More → Export to Word…** to save your current edits as a .docx with editable headings, lists and tables, embedded images and Mermaid diagrams. |
| **Mermaid diagrams** | Render flowcharts, sequence, class, state, and entity relationship diagrams directly in your document. Jump to the source or open a larger view with 25–300% zoom and fit-to-width. |
| **Table spacing and column widths** | Drag column boundaries to resize them. Adjust the shared body/table line spacing from 1.00× to 3.00× with a live preview. Edit rows, columns, and alignment from the table's context menu. |
| **Markdown table of contents** | Navigate an automatic H1–H6 heading outline, including Setext headings. Search, collapse sections, jump to a heading, or rename it from the sidebar. |
| **Image display width** | Drag an image’s resize handle or enter a pixel width. This keeps the original resolution and saves the display width with the document. |
| **Edit image** | In an image tab or on a selected Markdown image, choose **Edit image** to crop, resize pixels, rotate, or flip. Use **Save a copy** in a tab or **Apply** to replace only the selected occurrence. Undo and redo individual steps before applying. |
| **Images saved with the document** | Insert image files or paste screenshots. **Settings → Embed images in Markdown** is on by default. Saving embeds local images as Base64 data URLs. Turn it off to save images in adjacent files. |
| **Full file paths for AI workflows** | Click the filename to view and copy its absolute path, or right-click it to copy directly. Paste the path into a prompt for an AI tool that has access to your local files. |
| **20 recent files** | Reopen up to 20 recent documents with `Ctrl+Shift+O`. Search by filename or folder, see full paths, and resume work after restarting the app. |
| **Rendered and source editing** | Edit formatted Markdown directly or switch to the CodeMirror source editor with syntax highlighting, line numbers, and find/replace. |

### Tables and images, sized for the document

Make a narrow label column, give descriptions more room, and resize an image in place. Column widths and image sizes survive saving and reopening.

![Table column widths and an image selected with its pixel-width control and resize handle](docs/images/folio-table-image.png)

Use **Settings → Body and table line spacing** to adjust reading density. Outline spacing and left/center document alignment are configurable too. Spacing settings belong to the app; they do not change your Markdown content.

![Folio settings for body and table line spacing, document alignment, outline spacing, and language](docs/images/folio-spacing.png)

### Small conveniences that add up

- **Excel-friendly tables:** copy selected cells as formatted HTML or tab-separated text; paste a range into a new or existing table.
- **Checklists:** turn paragraphs or lists into tasks, toggle completion, and continue with Enter.
- **Find in the rendered document:** highlight matches in headings, tables, lists, and ordinary code blocks; jump forward or backward.
- **Shared undo/redo:** undo source, rendered, and heading-outline edits through one editing history.
- **Save and recovery support:** detect external changes, confirm save conflicts, and offer recovery from a snapshot recorded every three seconds while the document is modified.
- **English and Korean:** choose the interface language, with matching welcome content and bundled examples. Choose from seven themes, including White. Interface text defaults to 13 px and rendered Markdown to 14 px. Saved font sizes are preserved.
- **Windows integration:** optional Markdown file associations, an Explorer “Edit with Folio” command, and file opening in the existing app window.

<details>
<summary>See full-path copying and recent-file search</summary>

Click the filename to get the exact local path for your next prompt, script, or file reference.

![Full file path dialog with selectable text and a Copy full path button](docs/images/folio-full-path.png)

Search recent documents by filename or folder; full paths distinguish files with the same name.

![Recent files dialog showing document names, full paths, and a search field](docs/images/folio-recent-files.png)

</details>

Screenshots show the 0.2.2 native app's English interface with sample documents.

## Lightweight by design

Folio uses a **C++/Win32 host and the shared Microsoft WebView2 Runtime**, with Milkdown, CodeMirror, and Mermaid inside the editor. The native package does not bundle .NET or Windows App SDK runtimes.

The `Folio-Setup-0.2.18-win-x64-online.msi` download includes the editor, examples, documentation, and WebView2 bootstrapper. Exact bytes and SHA-256 checksums are supplied with the [release assets](https://github.com/bryan-white-1/folio/releases/tag/v0.2.18). A shared WebView2 installation is separate: if it is missing, the online installer downloads it during setup. Local document editing then works offline.

## Install

1. Download [Folio 0.2.18 for Windows x64](https://github.com/bryan-white-1/folio/releases/download/v0.2.18/Folio-Setup-0.2.18-win-x64-online.msi).
2. Run the installer and launch **Folio** from the Start menu. Folio installs per user without requiring administrator rights for the app.
3. Open a Markdown file, or explore **More → Example documents**.

Windows 11 x64 is the primary tested environment. A portable ZIP is also supported; keep its files together and install [Microsoft WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) if needed. Current packages are unsigned, so Windows may show an unknown-publisher or SmartScreen notice.

To switch from an EXE installation to MSI, save your work, close Folio, uninstall the existing Folio app in Windows Settings, then run the MSI. Future MSI updates install over the previous MSI version. Documents, settings, and recovery data are preserved. See [installation and upgrade details](INSTALLER.md) for packaging, offline installers, file associations, and removal behavior.

## Quick start

| Action | Shortcut or control |
| --- | --- |
| New / Open | `Ctrl+N` / `Ctrl+O` |
| Recent files | `Ctrl+Shift+O` |
| Save / Save As | `Ctrl+S` / `Ctrl+Shift+S` |
| Rendered / Source | `Ctrl+Shift+M` |
| Find | `Ctrl+F` |
| Replace in Source or Text | `Ctrl+H` or expand **Replace** in the bottom search bar |
| Next / previous match | `Enter` / `Shift+Enter` in the search field, or `F3` / `Shift+F3` |
| Close search and return to the editor | `Esc` |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Y` or `Ctrl+Shift+Z` |
| Body text / H1–H6 | `Ctrl+Alt+0` / `Ctrl+Alt+1`–`6` |
| Toggle a code block | `Ctrl+Alt+C` |
| Table editing menu | Right-click a cell or press `Shift+F10` |
| View and copy the file path | Click the filename in the app bar |

To add a diagram, write a fenced `mermaid` block in Source view and switch to Rendered:

````markdown
```mermaid
flowchart LR
    A[Idea] --> B[Markdown]
    B --> C[Diagram]
    C --> D[Share]
```
````

## Your files stay portable

Documents are UTF-8 text files with a 50 MiB opening limit; `.md` and `.markdown` select Markdown mode. Unsupported encodings and binary files are rejected. Embedded documents can be shared as a single file. For Markdown viewers that block data URLs, disable embedding, save, and share the Markdown with its local images.

Folio stores table widths and image sizes in adjacent `folio:table:v1` and `folio:image:v1` HTML comments. Other Markdown viewers can display the content at their default sizes; deleting the comments restores automatic sizing in Folio. Keep each comment next to its table or image.

Editing supports static PNG, JPEG and WebP up to 20 MiB, 16,384 pixels per side and 32 million pixels total. The original file stays intact. Edits are encoded once on export or application and may omit metadata. Linked images get a new file in `assets` and follow your embedding preference when you save the document.

Switching modes without editing preserves the document. Rendered edits may normalize Markdown punctuation and spacing; use Source view when exact Markdown syntax matters. Unsupported HTML, reference syntax, and front matter are preserved as source sections. External images are not loaded automatically; local images must be inside the document folder.

Settings and recent files live in `%LOCALAPPDATA%\Folio\settings.json`; recovery data lives in `%LOCALAPPDATA%\Folio\recovery.json`. Multiple document tabs share one window; live collaboration and normal-exit session restoration are not included. See the [functional specification](SPEC.md) for precise behavior and limits.

## Build from source

Use Windows x64, PowerShell (7 recommended), and Node.js 22.12+ or 24 with npm. The native build downloads and verifies its pinned C++ toolchain and WebView2 SDK. MSI builds require .NET 8 SDK and obtain WiX 5.0.2; the first build needs an internet connection. Web UI tests use Microsoft Edge.

```powershell
git clone https://github.com/bryan-white-1/folio.git
cd folio

# Build, test, and create a portable ZIP plus the lightweight installer.
./build.ps1 -Zip -Msi

# Optional: include the full WebView2 installer for offline setup.
./build.ps1 -Msi -RuntimeMode Offline
```

Outputs are written to `artifacts/`. The default host is `src/Folio.Native`; the older C#/WinUI host remains available through `./build.ps1 -HostMode Legacy`.

For web development and focused checks:

```powershell
cd web
npm ci
npm run dev

# Run these separately from the development server.
npm test
npm run test:ui
```

See [native architecture and Windows integration checks](NATIVE_MIGRATION.md), [test results](TEST_RESULTS.md), and [installer validation](INSTALLER.md). Detailed engineering documents are currently maintained in Korean.

## License and feedback

Folio is open source under the [Apache License 2.0](LICENSE). Dependency notices are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Bug reports and feature requests are welcome on [GitHub Issues](https://github.com/bryan-white-1/folio/issues).
