Updated: 2026-12-24 09:16 KST (UTC+09:00)

# Folio

**A lightweight Markdown editor for Windows.** Star your project folders, edit formatted Markdown directly, and share your work as a single `.md` file with images or an editable Word document. Your files stay local. No account or subscription required.

[**Download Folio 0.2.19 for Windows x64**](https://github.com/bryan-white-1/folio/releases/download/v0.2.19/Folio-Setup-0.2.19-win-x64-online.msi) · [Portable ZIP](https://github.com/bryan-white-1/folio/releases/download/v0.2.19/Folio-0.2.19-native-win-x64.zip) · [Release notes](RELEASE_NOTES.md) · [Build from source](#build-from-source) · [Code signing policy](#code-signing-policy)

![Folio with Coastal rides starred above two other folders and a route brief open with a Mermaid diagram and a table](docs/images/folio-overview.png)

## Features

- **Favorite folders.** Choose **Files → Add folder** to browse several projects in one sidebar. Star a folder to keep it at the top. Folio remembers your folders and favorites across restarts. Right-click a folder to open it in File Explorer or remove it from the list without deleting its files.
- **Embedded images.** Paste a screenshot or insert a local image, then save. Folio embeds images by default so you can share a single `.md` file. You can crop, rotate, or resize an image right in the document.
- **Word export.** Choose **More → Export to Word…** to save your current edits as a `.docx` copy. Headings, lists, and tables stay editable in Word. Folio includes local images and renders Mermaid diagrams as graphics.

![Folio in dark mode with an embedded elevation chart selected, image editing controls visible, and Export to Word highlighted in the More menu](docs/images/folio-word-export.png)

If another Markdown viewer blocks embedded images, turn off **Settings → Embed images in Markdown** and save again. Folio extracts the images into an adjacent `assets` folder. Share that folder alongside the `.md` file.

## Editing in Folio

Switch between **Rendered** and **Source** with `Ctrl+Shift+M`. Use the heading outline to jump between sections, drag table columns to resize them, or open a Mermaid diagram for a closer look.

For focused writing, choose **More → Enter focus mode**. Adjust text size and line spacing in **Settings**, or choose from seven themes. The interface is available in English and Korean.

## Install

Run the Windows x64 installer above, then open **Folio** from the Start menu. The installer downloads [Microsoft WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) if needed. Editing works offline. To try a sample, choose **More → Example documents**.

Windows 11 x64 is the primary tested platform. Packages are unsigned, so Windows may show a SmartScreen warning. Close Folio before upgrading. See the [installation guide](INSTALLER.md) for portable setup and upgrades from the EXE installer, and [release assets](https://github.com/bryan-white-1/folio/releases/tag/v0.2.19) for checksums.

## Build from source

Use Windows x64, PowerShell (7 recommended), Node.js 22.12+ or 24 with npm, and the .NET 8 SDK for MSI packaging. The first build downloads the C++ toolchain, WebView2 SDK, and WiX. UI tests use Microsoft Edge.

```powershell
git clone https://github.com/bryan-white-1/folio.git
cd folio
./build.ps1 -Zip -Msi
```

The portable ZIP and MSI are written to `artifacts/`. For an offline installer, run `./build.ps1 -Msi -RuntimeMode Offline`.

[Functional specification](SPEC.md) · [Native architecture](NATIVE_MIGRATION.md) · [Test results](TEST_RESULTS.md)

## Code signing policy

Folio is applying to the SignPath Foundation. Releases through 0.2.19 are unsigned. If approved, signed releases will carry this credit:

> Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

[Bryan Baek](https://github.com/bryanbaek75) maintains Folio, reviews external contributions and approves signing requests. Each signing request requires manual approval of the source revision and its [GitHub Actions build](https://github.com/bryan-white-1/folio/actions/workflows/windows.yml). Only Folio binaries and installers are eligible. Third-party components retain their original signatures.

### Privacy

Folio edits documents locally. It has no account service or built-in analytics. Settings and recovery copies stay on your PC. Opening a link in your browser can contact the destination website. The online installer downloads Microsoft WebView2 if needed. The runtime may contact Microsoft for updates and diagnostics. See the [Microsoft Privacy Statement](https://privacy.microsoft.com/privacystatement).

## License and feedback

[Apache License 2.0](LICENSE) · [Third-party notices](THIRD-PARTY-NOTICES.md) · [Report a bug or request a feature](https://github.com/bryan-white-1/folio/issues)
