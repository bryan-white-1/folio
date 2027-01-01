Updated: 2027-01-01 21:37 KST (UTC+09:00)

# Folio

**A lightweight Markdown editor for Windows, built to help you manage project context when working with AI agents like Codex and Claude.**

Review the plans, diagrams, and code your agent generates. Edit them in place, save your decisions in Markdown, and point the agent to the revised files for its next task.

**5.06 MiB online installer** for Windows x64. Markdown editing, Mermaid diagrams, image tools, and Word export work out of the box. No plugins or Folio account required.

[**Download Folio 0.2.20 for Windows x64**](https://github.com/bryan-white-1/folio/releases/download/v0.2.20/Folio-Setup-0.2.20-win-x64-online.msi) · [Portable ZIP](https://github.com/bryan-white-1/folio/releases/download/v0.2.20/Folio-0.2.20-native-win-x64.zip) · [Release notes](RELEASE_NOTES.md) · [Build from source](#build-from-source) · [Code signing policy](#code-signing-policy)

![Folio showing a starred Ticket routing folder, open YAML and Python tabs, and a Markdown plan with a Mermaid flowchart and routing rules](docs/images/folio-overview.png)

*Review a proposed workflow. The Mermaid diagram in `Routing plan.md` shows how a ticket reaches a queue. Switch to `rules.yaml` or `router.py` to check the implementation against the plan.*

## Features

| Task | How Folio helps |
| --- | --- |
| Organize work folders | Choose **Files → Add folder** to browse multiple projects together. Star favorites to keep them at the top across restarts. |
| Review AI-generated diagrams | Mermaid blocks render directly in Markdown. Zoom in to inspect a diagram or choose **Edit source** to revise it. |
| Navigate long documents | **Outline** builds a searchable table of contents from Markdown headings. Jump to a section or rename it in the sidebar. |
| Keep images with your notes | Paste a screenshot or insert a local image. Crop, rotate, flip, or resize it. Folio embeds images in the `.md` file by default when you save. |
| Edit code and configuration | Open plain text (`.txt`), Python, YAML, JSON, Java, C, and C++ files in tabs alongside your Markdown. Use syntax highlighting and find-and-replace in Text mode. |
| Share an editable Word copy | **More → Export to Word…** creates a `.docx` with editable headings, lists, and tables. It includes local images and renders Mermaid diagrams as graphics. |

## Review the routing logic

![Folio’s expanded Mermaid viewer showing four routing branches, with the path from Multiple topics to Human review highlighted in orange](docs/images/folio-mermaid-review.png)

*Follow the orange branch. A refund request that also mentions a missing shipment should go to human review. Use **Zoom in** to inspect the diagram or **Fit width** to see all four branches.*

![Folio in dark mode showing the report outline, a selected chart with resize and edit controls, and Export to Word highlighted](docs/images/folio-word-export.png)

*Turn test results into the next task. In `Review.md`, the embedded chart shows where routing failed most often. The outline links to the findings and the next task for the agent. Export a Word copy for reviewers.*

## Give your agent the revised context

Save your edits. In **Files**, select one or more files from the same folder and press `Ctrl+Shift+C` to copy their full paths. Paste the paths into a prompt for an agent that has access to those files. Folio keeps the files local and does not send them to an AI service.

![Python code open in Folio with Review.md, router.py, and Routing plan.md selected and Copy full path highlighted](docs/images/folio-agent-context.png)

*Give the agent the plan, the implementation, and the test results together. **Copy full path** puts all three paths on the clipboard, one per line.*

> Read `Routing plan.md` and `Review.md`. Add a test for a customer asking for a refund on a missing shipment. Check that `router.py` sends the ticket to human review, then update the report with the result.

## Editing in Folio

Switch between **Rendered** and **Source** with `Ctrl+Shift+M`. For focused writing, choose **More → Enter focus mode**. Adjust text size and line spacing in **Settings**, or choose from seven themes. The interface is available in English and Korean.

If another Markdown viewer blocks embedded images, turn off **Settings → Embed images in Markdown** and save again. Share the resulting `assets` folder alongside the `.md` file.

## Install

Starting with 0.2.20, Folio checks GitHub for a newer stable release at startup, at most once every 24 hours. Turn this off in **Settings** or use **More → Check for updates** at any time. The check sends no document content or file paths. On an unsigned MSI installation, choose **Download installer**, then **Close and show file** and run the selected MSI. Portable users can download a new ZIP.

Run the Windows x64 installer above, then open **Folio** from the Start menu. The installer downloads [Microsoft WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) if needed. Editing works offline. To try a sample, choose **More → Example documents**.

Windows 11 x64 is the primary tested platform. Packages are unsigned, so Windows may show a SmartScreen warning. Close Folio before upgrading. See the [installation guide](INSTALLER.md) for portable setup and upgrades from the EXE installer, and [release assets](https://github.com/bryan-white-1/folio/releases/tag/v0.2.20) for checksums.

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

Folio is applying to the SignPath Foundation. Releases through 0.2.20 are unsigned. If approved, signed releases will carry this credit:

> Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

[Bryan Baek](https://github.com/bryanbaek75) maintains Folio, reviews external contributions and approves signing requests. Each signing request requires manual approval of the source revision and its [GitHub Actions build](https://github.com/bryan-white-1/folio/actions/workflows/windows.yml). Only Folio binaries and installers are eligible. Third-party components retain their original signatures.

### Privacy

Folio edits documents locally. It has no account service or built-in analytics. Settings and recovery copies stay on your PC. Opening a link in your browser can contact the destination website. The online installer downloads Microsoft WebView2 if needed. The runtime may contact Microsoft for updates and diagnostics. See the [Microsoft Privacy Statement](https://privacy.microsoft.com/privacystatement).

## License and feedback

[Apache License 2.0](LICENSE) · [Third-party notices](THIRD-PARTY-NOTICES.md) · [Report a bug or request a feature](https://github.com/bryan-white-1/folio/issues)
