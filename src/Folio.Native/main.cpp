#include "activation.h"
#include "com.h"
#include <deque>
#include <dwmapi.h>
#include <fstream>
constexpr UINT DispatchMessageId = WM_APP + 2;
constexpr UINT FolderResultId = WM_APP + 3;
#include "folders.h"
#include "file-operations.h"
#include "workspace.h"
#include "word-export.h"
#include "updates.h"
struct App : DocumentState {
    Activation &broker;
    HWND hwnd = nullptr;
    Com<ICoreWebView2Environment> env;
    Com<ICoreWebView2Controller> controller;
    Com<ICoreWebView2> web;
    Json prefs = loadPreferences();
    bool ready = false, busy = false, closing = false, startupComplete = false;
    std::map<std::string, DocumentState> documents;
    std::vector<std::string> tabOrder;
    FolderRegistry folders = FolderRegistry::load();
    std::unique_ptr<WordExport> wordExport;
    std::function<void()> loaded;
    ULONGLONG loadDeadline = 0;
    std::wstring startup;
    std::deque<std::wstring> activations;
    struct Pending {
        ULONGLONG expires;
        std::function<void(Json)> done;
    };
    std::map<std::string, Pending> snapshots, dialogs;
#include "workspace.inc"
#include "file-operations.inc"
#include "updates.inc"
    explicit App(std::wstring p, Activation &a) : broker(a), startup(std::move(p)) {}
    void defer(std::function<void()> fn) {
        auto p = std::make_unique<std::function<void()>>(std::move(fn));
        check(PostMessageW(hwnd, DispatchMessageId, 0, (LPARAM)p.get()), "작업 예약 실패");
        p.release();
    }
    void safe(std::function<void()> fn) {
        try {
            fn();
        } catch (const std::exception &e) {
            busy = false;
            error(e.what());
        }
    }
    void post(Json j) {
        if (web)
            hrcheck(web->PostWebMessageAsJson(wide(j.dump()).c_str()), "편집기 통신 실패");
    }
    void toast(const std::string &text) { post(Json::object({{"type", "toast"}, {"message", tr(text)}})); }
    void error(const std::string &text) {
        logError(text);
        if (ready)
            ask("작업을 완료하지 못했습니다", tr(text), {"확인"}, [](int) {});
        else
            MessageBoxW(hwnd, wide(tr(text)).c_str(), L"Folio", MB_OK | MB_ICONERROR);
    }
    void ask(std::string title, std::string message, Json::Array buttons, std::function<void(int)> done,
             Json::Array exitDocuments = {}) {
        for (auto &button : buttons) button = tr(button.str());
        auto id = guid();
        dialogs.emplace(id, Pending{0, [done](Json j) { done(int(j["choice"].num(-1))); }});
        auto dialog = Json::object({{"type", "hostDialog"}, {"id", id}, {"title", tr(title)},
                                    {"message", message}, {"buttons", buttons}});
        if (!exitDocuments.empty()) dialog["exitDocuments"] = std::move(exitDocuments);
        post(std::move(dialog));
    }
    ULONGLONG editorDeadline() const {
        // Opening or scanning a near-limit Markdown document may outlast a small-file request.
        auto text = std::get_if<std::string>(&current["text"].value);
        auto length = text ? text->size() : 0;
        return GetTickCount64() + 15000 + (length / (1024 * 1024)) * 2000;
    }
    void snapshot(std::function<void(Json)> done, bool forSave = false) {
        if (preview) { done(current); return; }
        auto id = guid();
        snapshots.emplace(id, Pending{editorDeadline(), std::move(done)});
        post(Json::object({{"type", "snapshot"}, {"forSave", forSave}, {"embedImages", prefs["EmbedImages"]}, {"requestId", id}, {"documentId", documentId}}));
    }
    fs::path imageDocument() {
        return path.empty() ? dataDirectory() / L"drafts" / wide(assetId) / L"document.md" : path;
    }
    void status() {
        park();
        auto name = documentName();
        SetWindowTextW(hwnd, wide((current["dirty"].boolean() ? "● " : "") + name + " — Folio").c_str());
        post(Json::object({{"type", "hostState"},
                           {"path", utf8(path.wstring())},
                           {"name", name},
                           {"dirty", current["dirty"]},
                           {"headings", headings},
                           {"preferences", prefs}, {"documentId", documentId}, {"kind", kind()}, {"tabs", tabs()}}));
    }
    void configuration() {
        double currentZoom = 1;
        controller->get_ZoomFactor(&currentZoom);
        const auto zoom = prefs["WorkspaceZoom"].num(100) / 100.;
        if (currentZoom != zoom) controller->put_ZoomFactor(zoom);
        post(Json::object({{"type", "theme"}, {"value", prefs["Theme"]}}));
        post(Json::object({{"type", "configuration"},
                           {"bodyLineHeight", prefs["BodyLineHeight"]},
                           {"fontFamily", prefs["FontFamily"]},
                           {"documentAlignment", prefs["DocumentAlignment"]}}));
        BOOL dark = prefs["Theme"].str() == "dark";
        DwmSetWindowAttribute(hwnd, 20, &dark, sizeof(dark));
        status();
    }
    void load(std::string text, bool dirty, std::function<void()> afterLoad = {}) {
        documentId = guid(); assetId = guid();
        current = Json::object({{"text", text}, {"revision", 0}, {"dirty", dirty}, {"documentId", documentId}});
        headings = Json::Array{};
        displayDocument(false, std::move(afterLoad));
    }
    void clearRecovery() { recovery(); }
    void recovery() {
        if (!ready) return;
        park();
        Json::Array entries;
        for (const auto &id : tabOrder) {
            auto &d = documents.at(id);
            if (!d.current["dirty"].boolean()) continue;
            Json metadata = d.current; metadata["text"] = Json();
            entries.push_back(Json::object({{"Path", utf8(d.path.wstring())}, {"Text", d.current["text"]},
                {"Fingerprint", d.fileHash}, {"NewLine", d.newline}, {"Bom", d.bom}, {"AssetId", d.assetId},
                {"TextMode", d.textMode}, {"Snapshot", metadata}, {"SavedAt", timestamp()}}));
        }
        if (entries.empty()) {
            std::error_code ec; fs::remove(dataDirectory() / L"recovery.json", ec);
            if (ec) throw std::runtime_error("복구 기록 정리 실패");
            return;
        }
        // Retain the previous top-level fields for migration and diagnostics.
        Json j = entries.back();
        for (auto &e : entries) if (e["Snapshot"]["documentId"].str() == documentId) j = e;
        j["Documents"] = entries; j["Version"] = 2;
        atomicWrite(dataDirectory() / L"recovery.json", j.dump());
    }
    void begin() {
        configuration();
        if (startup == L"--smoke-test") {
            startupComplete = true;
            return;
        }
        Json r;
        try {
            r = Json::parse(readBytes(dataDirectory() / L"recovery.json", 512 * 1024 * 1024));
        } catch (...) {
        }
        auto next = [this] {
            startupComplete = true;
            if (!startup.empty())
                execute("openPath", utf8(startup));
        };
        if (!r["Documents"].array().empty()) { recoverDocuments(r, next); return; }
        if (!r["Text"].null())
            ask("저장하지 않은 문서", tr("이전 실행에서 저장하지 않은 문서가 있습니다."),
                {"복구", "삭제", "앱 닫기"}, [this, r, next](int choice) {
                    safe([&] {
                        if (choice == 0) {
                            path = wide(r["Path"].str());
                            fileHash = r["Fingerprint"].str();
                            newline = r["NewLine"].str("\n");
                            bom = r["Bom"].boolean();
                            original = "";
                            textMode = !path.empty() && !markdownPath(path);
                            load(r["Text"].str(), true);
                            auto a = r["AssetId"].str();
                            if (a.size() == 32 &&
                                a.find_first_not_of("0123456789abcdefABCDEF") == std::string::npos)
                                assetId = a;
                            startupComplete = true;
                        } else if (choice == 1) {
                            clearRecovery();
                            next();
                        } else {
                            closing = true;
                            DestroyWindow(hwnd);
                        }
                    });
                });
        else
            next();
    }
    void open(const std::string &name, double line = 0) {
        auto target = full(wide(name));
        std::function<void()> afterLoad;
        if (line > 0) afterLoad = [this, line] {
            if (!preview) post(Json::object({{"type", "goToLine"}, {"documentId", documentId}, {"line", line}}));
            busy = false;
        };
        for (auto &[id, d] : documents) if (!d.path.empty() && same(d.path, target)) {
            activate(id, std::move(afterLoad)); return;
        }
        DocumentState next;
        next.path = target;
        if (!previewMime(target).empty()) {
            next.readPreview(target);
        } else {
            auto f = openDocument(target);
            next.fileHash = next.lastExternal = f.fingerprint;
            next.newline = f.newline; next.bom = f.bom; next.original = std::move(f.text); next.textMode = !markdownPath(target);
        }
        remember(prefs, target);
        park(); static_cast<DocumentState &>(*this) = std::move(next);
        load(original, false, std::move(afterLoad)); recovery();
    }
    std::optional<fs::path> pick(bool save, bool image = false, const std::wstring &suggestedName = {}, bool word = false,
                                 const fs::path &initialFolder = {}) {
        Com<IFileDialog> dialog;
        if (save)
            hrcheck(CoCreateInstance(CLSID_FileSaveDialog, nullptr, CLSCTX_INPROC_SERVER,
                                     __uuidof(IFileSaveDialog), (void **)dialog.put()),
                    "저장 창 생성 실패");
        else
            hrcheck(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER,
                                     __uuidof(IFileOpenDialog), (void **)dialog.put()),
                    "열기 창 생성 실패");
        auto docLabel = wide(tr("텍스트 파일")), allLabel = wide(tr("모든 파일")), imageLabel = wide(tr("이미지"));
        COMDLG_FILTERSPEC docs[] = {{docLabel.c_str(), L"*.*"}, {allLabel.c_str(), L"*.*"}};
        COMDLG_FILTERSPEC openFiles[] = {{allLabel.c_str(), L"*.*"}, {imageLabel.c_str(), L"*.png;*.jpg;*.jpeg;*.jfif;*.gif;*.webp;*.svg"}};
        COMDLG_FILTERSPEC images[] = {{imageLabel.c_str(), L"*.png;*.jpg;*.jpeg;*.gif;*.webp;*.bmp"}};
        COMDLG_FILTERSPEC wordFiles[] = {{L"Microsoft Word (*.docx)", L"*.docx"}};
        auto suffix = fs::path(suggestedName).extension().wstring();
        auto pattern = L"*" + suffix;
        COMDLG_FILTERSPEC copyFiles[] = {{imageLabel.c_str(), pattern.c_str()}};
        dialog->SetTitle(wide(tr(word ? "Word 문서로 내보내기…" : save && image ? "사본 저장" : save ? "다른 이름으로 저장" : image ? "이미지 삽입" : "열기")).c_str());
        dialog->SetOkButtonLabel(wide(tr(save ? "저장" : "열기")).c_str());
        dialog->SetFileTypes(word || image ? 1 : 2, word ? wordFiles : image ? (save ? copyFiles : images) : save ? docs : openFiles);
        DWORD options;
        dialog->GetOptions(&options);
        dialog->SetOptions(options | FOS_FORCEFILESYSTEM | FOS_NOCHANGEDIR |
                           (save ? FOS_OVERWRITEPROMPT : FOS_FILEMUSTEXIST));
        if (save) {
            dialog->SetDefaultExtension(image ? suffix.c_str() + 1 : word ? L"docx" : textMode ? L"txt" : L"md");
            dialog->SetFileName(!suggestedName.empty() ? suggestedName.c_str() : path.empty() ? wide(tr(textMode ? "새 문서.txt" : "새 문서.md")).c_str() : path.filename().c_str());
        }
        const auto folder = path.empty() ? initialFolder : path.parent_path();
        if (!folder.empty()) {
            Com<IShellItem> dir;
            if (SUCCEEDED(SHCreateItemFromParsingName(folder.c_str(), nullptr,
                                                      __uuidof(IShellItem), (void **)dir.put())))
                dialog->SetFolder(dir.get());
        }
        auto hr = dialog->Show(hwnd);
        if (hr == HRESULT_FROM_WIN32(ERROR_CANCELLED))
            return {};
        hrcheck(hr, "파일 선택 실패");
        Com<IShellItem> result;
        hrcheck(dialog->GetResult(result.put()), "파일 선택 실패");
        CoString p;
        hrcheck(result->GetDisplayName(SIGDN_FILESYSPATH, p.put()), "파일 경로 확인 실패");
        return full(p.p);
    }
    void save(bool saveAs, std::function<void(bool)> done) {
        if (preview) { done(false); return; }
        snapshot([this, saveAs, done](Json s) {
            safe([&] {
                std::optional<fs::path> chosen = path;
                if (path.empty()) chosen = pick(true, false, {}, false, folders.saveFolder(s["saveFolder"].str()));
                else if (saveAs) chosen = pick(true);
                if (!chosen) {
                    done(false);
                    return;
                }
                auto target = *chosen;
                for (auto &[id, d] : documents) if (id != documentId && !d.path.empty() && same(d.path, target)) {
                    toast("이미 열린 파일입니다. 해당 탭에서 저장하세요."); done(false); return;
                }
                auto disk = fingerprint(target);
                bool sameFile = !path.empty() && same(path, target);
                auto commit = [this, s, target, disk, sameFile, done] {
                    safe([&] {
                        bool preserve = textMode || (!s["dirty"].boolean() && !original.empty());
                        auto text = preserve && !textMode ? original : s["text"].str();
                        MarkdownImages assets;
                        const bool markdown = !textMode && markdownPath(target);
                        const bool embed = prefs["EmbedImages"].boolean(true);
                        if (markdown) text = assets.prepare(imageDocument(), target, text, s["destinations"], embed);
                        if (!sameFile && !textMode) {
                            Json::Array list = markdown ? assets.linked : s["images"].array();
                            auto dir = imageDocument().parent_path() / L"assets";
                            if (!embed && path.empty() && fs::exists(dir))
                                for (auto &entry : fs::directory_iterator(dir))
                                    if (entry.is_regular_file())
                                        list.emplace_back("assets/" + utf8(entry.path().filename().wstring()));
                            copyImages(imageDocument(), target, list);
                        }
                        if (!sameFile || s["dirty"].boolean() || disk != fileHash || assets.converted)
                            fileHash = saveDocument(target, text, newline, bom, disk, preserve);
                        assets.committed();
                        path = target;
                        original = preserve ? text : normalize(text);
                        if (!preserve && newline == "\r\n") {
                            std::string t;
                            for (char c : original) {
                                if (c == '\n') t += '\r';
                                t += c;
                            }
                            original = std::move(t);
                        }
                        textMode = !markdownPath(path);
                        lastExternal = fileHash;
                        remember(prefs, path);
                        post(Json::object({{"type", "saved"},
                                           {"path", utf8(path.wstring())},
                                           {"text", assets.converted ? normalize(text) : s["text"].str()}, {"converted", assets.converted},
                                           {"revision", s["revision"]},
                                           {"name", utf8(path.filename().wstring())}, {"kind", textMode ? "text" : "markdown"}, {"fileText", textMode ? original : ""}, {"newline", newline},
                                           {"documentId", documentId}}));
                        if (current["revision"].num() == s["revision"].num())
                            current["dirty"] = false;
                        if (current["dirty"].boolean())
                            recovery();
                        else
                            clearRecovery();
                        status();
                        done(true);
                    });
                };
                if (sameFile && disk != fileHash)
                    ask("외부에서 변경된 파일", tr("덮어쓰거나 다른 이름으로 저장할 수 있습니다."),
                        {"덮어쓰기", "다른 이름으로 저장", "취소"}, [this, commit, done](int n) {
                            if (n == 0)
                                commit();
                            else if (n == 1)
                                save(true, done);
                            else
                                done(false);
                        });
                else
                    commit();
            });
        }, true);
    }
    void canLeave(std::function<void()> next) {
        snapshot([this, next](Json s) {
            if (!s["dirty"].boolean()) {
                next();
                return;
            }
            ask("변경 내용을 저장할까요?",
                path.empty() ? tr("새 문서에 저장하지 않은 내용이 있습니다.") : utf8(path.filename().wstring()),
                {"저장", "저장 안 함", "취소"}, [this, next](int n) {
                    if (n == 0)
                        save(false, [this, next](bool ok) {
                            if (ok)
                                canLeave(next);
                            else
                                busy = false;
                        });
                    else if (n == 1)
                        next();
                    else
                        busy = false;
                });
        });
    }
    void reloadFromDisk(Json revision) {
        auto f = openDocument(path);
        auto id = guid();
        post(Json::object({{"type", "reloadFile"}, {"documentId", documentId}, {"requestId", id},
                           {"expectedRevision", revision}, {"text", f.text}, {"bom", f.bom}, {"newline", f.newline}}));
        snapshots.emplace(id, Pending{editorDeadline(), [this, f = std::move(f)](Json result) {
            busy = false;
            if (!result["applied"].boolean()) return;
            original = f.text; fileHash = lastExternal = f.fingerprint; newline = f.newline; bom = f.bom;
            status(); recovery();
        }});
    }
    bool clipboard(const std::wstring &text, const std::string &html = {}) {
        fileops::Clipboard clip(hwnd);
        if (!clip.opened) return false;
        bool ok = EmptyClipboard();
        auto put = fileops::Clipboard::put;
        ok = ok && put(CF_UNICODETEXT, text.c_str(), (text.size() + 1) * sizeof(wchar_t));
        if (!html.empty()) {
            std::string header = "Version:0.9\r\nStartHTML:0000000000\r\nEndHTML:"
                                 "0000000000\r\nStartFragment:"
                                 "0000000000\r\nEndFragment:0000000000\r\n";
            std::string prefix = "<html><body><!--StartFragment-->",
                        suffix = "<!--EndFragment--></body></html>";
            auto number = [&](const char *key, size_t n) {
                char b[11];
                std::snprintf(b, 11, "%010zu", n);
                header.replace(header.find(key) + strlen(key), 10, b);
            };
            number("StartHTML:", header.size());
            number("EndHTML:", header.size() + prefix.size() + html.size() + suffix.size());
            number("StartFragment:", header.size() + prefix.size());
            number("EndFragment:", header.size() + prefix.size() + html.size());
            auto data = header + prefix + html + suffix;
            ok = ok && put(RegisterClipboardFormatW(L"HTML Format"), data.c_str(), data.size() + 1);
        }
        return ok;
    }
    void imageEdit(const Json &m) {
        Json reply = Json::object({{"type", "imageEditResult"}, {"documentId", documentId}, {"requestId", m["requestId"]}});
        try {
            if (busy || (textMode && !preview) || m["documentId"].str() != documentId)
                throw std::runtime_error("문서가 변경되었습니다.");
            const auto op = m["op"].str();
            if (op == "read") {
                reply["data"] = preview ? imageDataUrl(*preview, imageExtension(*preview))
                                        : MarkdownImages::embedFile(imageDocument(), m["path"].str());
            } else if (op == (preview ? "copy" : "asset")) {
                const auto data = m["data"].str();
                if (data.size() > 28 * 1024 * 1024) throw std::runtime_error("이미지는 20MB 이하로 삽입하세요");
                const auto bytes = base64(data);
                const auto ext = imageExtension(bytes);
                if (ext != ".png" && ext != ".jpg" && ext != ".webp")
                    throw std::runtime_error("이미지를 읽을 수 없습니다.");
                if (preview) {
                    struct ResetBusy { bool &flag; ~ResetBusy() { flag = false; } } reset{busy};
                    busy = true;
                    auto chosen = pick(true, true, path.stem().wstring() + L"-edited" + wide(ext));
                    if (chosen) {
                        saveImageCopy(path, *chosen, bytes);
                        reply["data"] = "saved";
                        toast("이미지 사본을 저장했습니다.");
                    }
                } else {
                    auto assets = importImages(imageDocument(), {bytes});
                    reply["data"] = assets.array().front();
                }
            } else throw std::runtime_error("이미지를 읽을 수 없습니다.");
        } catch (const std::exception &e) {
            reply["error"] = tr(e.what());
        }
        post(reply);
    }
    void images(Json message, bool picker) {
        auto id = message["requestId"].str();
        Json paths = Json::Array{};
        std::string errorText;
        try {
            std::vector<std::string> bytes;
            if (picker) {
                auto chosen = pick(false, true);
                if (chosen)
                    bytes.push_back(readBytes(*chosen, 20 * 1024 * 1024));
            } else {
                auto items = message["images"].array();
                if (items.empty() || items.size() > 16)
                    throw std::runtime_error("이미지는 16개 이하로 삽입하세요");
                size_t total = 0;
                for (auto &b : items) {
                    total += b.str().size();
                    if (total > 28 * 1024 * 1024)
                        throw std::runtime_error("이미지 합계는 20MB 이하입니다");
                    bytes.push_back(base64(b.str()));
                }
            }
            if (!bytes.empty())
                paths = importImages(imageDocument(), bytes, prefs["EmbedImages"].boolean(true));
        } catch (const std::exception &e) {
            errorText = tr(e.what());
        }
        post(Json::object({{"type", "insertImages"},
                           {"requestId", id},
                           {"documentId", documentId},
                           {"paths", paths},
                           {"error", errorText}}));
        busy = false;
    }
    void execute(std::string name, std::string arg = {}, double line = 0) {
        if (preview && (name == "image" || name == "find" || name == "undo" || name == "redo" || name == "toggleMode")) return;
        if (!ready || busy) {
            if (name == "image" && !arg.empty())
                post(Json::object({{"type", "insertImages"},
                                   {"requestId", arg},
                                   {"documentId", documentId},
                                   {"paths", Json::Array{}},
                                   {"error", tr("다른 작업이 끝난 뒤 다시 삽입하세요")}}));
            return;
        }
        if (name == "checkUpdates" || name == "downloadUpdate" || name == "installUpdate" ||
            name == "releaseNotes" || name == "portableUpdate" || name == "installationGuide") {
            updateCommand(name);
            return;
        }
        if (name == "openExample") {
            if (arg != "formatting" && arg != "layout" && arg != "mermaid") return;
            name = "openPath";
            arg = utf8((executableDirectory() / L"examples" / wide(uiLanguage) / wide(arg + ".md")).wstring());
        }
        busy = true;
        safe([&] {
            if (name == "openDocumentLink") {
                fs::path target(wide(arg));
                if (target.is_relative() && path.empty()) {
                    toast("상대 링크를 열려면 먼저 문서를 저장하세요."); busy = false; return;
                }
                arg = utf8((path.parent_path() / target).lexically_normal().wstring());
                name = "openPath";
            }
            if (name == "openHtmlBrowser") {
                if (textMode && htmlPath(path) && fs::is_regular_file(path) &&
                    MessageBoxW(hwnd, wide(tr("브라우저에서 저장된 파일을 엽니다. 스크립트가 실행될 수 있습니다. 계속하시겠습니까?")).c_str(),
                                L"Folio", MB_YESNO | MB_ICONWARNING | MB_DEFBUTTON2) == IDYES) {
                    if (reinterpret_cast<INT_PTR>(ShellExecuteW(hwnd, L"open", path.c_str(), nullptr, nullptr, SW_SHOWNORMAL)) <= 32)
                        toast("브라우저에서 파일을 열 수 없습니다.");
                }
                busy = false;
            } else if (name == "exportWord") {
                if (!preview && !textMode && !wordExport) {
                    auto chosen = pick(true, false, (path.empty() ? std::wstring(L"document") : path.stem().wstring()) + L".docx", true);
                    if (chosen) {
                        if (upper(chosen->extension().wstring()) != L".DOCX") throw std::runtime_error("Word 문서는 .docx 확장자로 저장하세요.");
                        ensureWordTarget(*chosen);
                        wordExport = std::make_unique<WordExport>(*chosen, imageDocument(), documentId);
                        post(Json::object({{"type", "exportWord"}, {"documentId", documentId}, {"requestId", wordExport->id}}));
                    }
                } else if (wordExport) toast("Word 문서를 내보내는 중입니다.");
                busy = false;
            } else if (name == "save" || name == "saveAs")
                save(name == "saveAs", [this](bool) { busy = false; });
            else if (name == "new" || name == "newText" || name == "open" || name == "openPath") {
                snapshot([this, name, arg, line](Json) { safe([&] {
                    if (name == "new" || name == "newText") {
                        park(); static_cast<DocumentState &>(*this) = DocumentState{};
                        textMode = name == "newText"; load(textMode ? "" : tr("# 새 문서\n\n"), !textMode);
                        recovery();
                    } else {
                        auto chosen = name == "openPath" ? std::optional<fs::path>(wide(arg)) : pick(false);
                        if (chosen) open(utf8(chosen->wstring()), line); else busy = false;
                    }
                }); });
            } else if (name == "activateTab") {
                snapshot([this, arg](Json) { activate(arg); });
            } else if (name == "closeTab") {
                snapshot([this, arg](Json) { activate(arg.empty() ? documentId : arg, [this] {
                    canLeave([this] { removeActive(); });
                }); });
            } else if (name == "close") {
                snapshot([this](Json) { requestClose(); });
            } else if (name == "saveAll") {
                snapshot([this](Json) {
                    park();
                    saveAll(0, [this, originalId = documentId] { activate(originalId); });
                });
            } else if (name == "reload") {
                if (path.empty()) { busy = false; return; }
                if (preview) { readPreview(path); displayDocument(true); return; }
                snapshot([this, arg](Json s) {
                    auto revision = s["revision"];
                    if (s["dirty"].boolean() && arg != "discard") {
                        ask("디스크에서 다시 읽기", tr("다시 읽으면 저장하지 않은 편집 내용이 사라집니다."),
                            {"계속 편집", "내 변경을 버리고 다시 읽기"}, [this, revision](int choice) {
                                if (choice == 1) reloadFromDisk(revision); else busy = false;
                            });
                    } else reloadFromDisk(revision);
                });
            } else if (name == "registerFolder") {
                // Isolated integration tests supply a path instead of driving the system picker.
                if (!arg.empty() && GetEnvironmentVariableW(L"FOLIO_DATA_DIRECTORY", nullptr, 0))
                    registerFolder(full(wide(arg)));
                else if (auto chosen = pickFolder()) registerFolder(*chosen);
                busy = false;
            } else if (name == "toggleFavorite" || name == "unregisterFolder") {
                auto next = folders;
                auto it = next.find(arg);
                if (it != next.roots.end()) {
                    if (name == "toggleFavorite") it->favorite = !it->favorite;
                    else next.roots.erase(it);
                    next.save();
                    folders = std::move(next);
                    sendFolders();
                }
                busy = false;
            } else if (name == "openFolderInExplorer") {
                auto it = folders.find(arg);
                if (it != folders.roots.end()) fileops::explore(workingFolder(it->path, it->path), false);
                busy = false;
            } else if (name == "copySelectedPath") {
                toast(clipboard(wide(arg)) ? "전체 경로를 복사했습니다" : "클립보드를 사용할 수 없습니다"); busy = false;
            }
            else if (name == "image") {
                if (arg.empty()) {
                    post(Json::object({{"type", "requestImage"}}));
                    busy = false;
                } else
                    images(Json::object({{"requestId", arg}}), true);
            } else if (name == "copyPath") {
                toast(clipboard(path.wstring()) ? "전체 경로를 복사했습니다"
                                                : "클립보드를 사용할 수 없습니다");
                busy = false;
            } else if (name == "theme") {
                prefs["Theme"] = prefs["Theme"].str() == "dark" ? "light" : "dark";
                savePreferences(prefs);
                configuration();
                busy = false;
            } else if (name == "recent" || name == "configuration" || name == "sidebar") {
                post(Json::object({{"type", "hostAction"}, {"name", name}}));
                busy = false;
            } else if (name == "find" || name == "toggleMode" || name == "undo" || name == "redo") {
                post(Json::object({{"type", name}}));
                busy = false;
            } else
                busy = false;
        });
    }
    void ensureWordTarget(const fs::path &target) {
        if (!path.empty() && same(path, target)) throw std::runtime_error("열린 문서와 다른 경로로 내보내세요.");
        for (auto &[id, doc] : documents)
            if (!doc.path.empty() && same(doc.path, target)) throw std::runtime_error("열린 문서와 다른 경로로 내보내세요.");
    }
    void receiveWord(const Json &m) {
        const auto id = m["requestId"].str();
        if (!wordExport || wordExport->id != id || wordExport->document != m["documentId"].str()) return;
        wordExport->touched = GetTickCount64();
        const auto op = m["op"].str();
        if (op == "heartbeat") return;
        Json reply = Json::object({{"type", "wordReply"}, {"requestId", id}, {"sequence", m["sequence"]}});
        try {
            if (op == "image") {
                // Use the original document's asset directory even after a tab switch.
                try { reply["data"] = MarkdownImages::embedFile(wordExport->source, m["path"].str()); }
                catch (const std::exception &) { reply["data"] = ""; }
            } else if (op == "chunk") wordExport->append(m["offset"].num(-1), m["data"].str());
            else if (op == "finish") {
                ensureWordTarget(wordExport->target);
                wordExport->commit(m["size"].num(-1));
                auto message = tr("Word 문서를 내보냈습니다.") + " " + utf8(wordExport->target.filename().wstring());
                wordExport.reset();
                auto warnings = m["warnings"].str();
                if (warnings.empty()) toast(message);
                else ask("Word 문서 내보내기", message + "\n\n" + warnings, {"확인"}, [](int) {});
            } else if (op == "abort") {
                wordExport.reset();
                error(m["message"].str());
            } else return;
        } catch (const std::exception &e) {
            wordExport.reset();
            reply["error"] = tr(e.what());
            error(e.what());
        }
        post(reply);
    }
    void receive(Json m) {
        auto type = m["type"].str();
        if (type == "ready") {
            ready = true;
            sendFolders();
            begin();
            return;
        }
        if (type == "hostDialogResult") {
            auto it = dialogs.find(m["id"].str());
            if (it != dialogs.end()) {
                auto done = std::move(it->second.done);
                dialogs.erase(it);
                done(m);
            }
            return;
        }
        if (type == "wordExport") { receiveWord(m); return; }
        if (type == "listFolder") { listFolder(std::move(m)); return; }
        if (type == "fileAction") {
            if (!busy && ready && !closing) {
                busy = true;
                safe([&] { fileAction(m); });
            }
            return;
        }
        if (type == "loaded" && m["documentId"].str() == documentId) {
            loadDeadline = 0; auto next = std::move(loaded); loaded = {}; if (next) next(); else busy = false; return;
        }
        if (!m["documentId"].null() && m["documentId"].str() != documentId)
            return;
        if (type == "imageEdit") { imageEdit(m); return; }
        if (preview && (type == "changed" || type == "snapshot" || type == "importImages")) return;
        if (type == "reloadResult") {
            auto it = snapshots.find(m["requestId"].str());
            if (it == snapshots.end()) return;
            auto done = std::move(it->second.done);
            snapshots.erase(it);
            done(m);
        } else if (type == "changed" || type == "snapshot") {
            if (m["revision"].num() >= current["revision"].num())
                current = m;
            if (type == "changed") {
                headings = m["headings"];
                status();
            } else {
                auto it = snapshots.find(m["requestId"].str());
                if (it != snapshots.end()) {
                    auto done = std::move(it->second.done);
                    snapshots.erase(it);
                    done(m);
                }
            }
        } else if (type == "cursor")
            post(Json::object({{"type", "hostCursor"}, {"headingId", m["headingId"]}}));
        else if (type == "command") {
            if (m["name"].str() == "externalLink") {
                auto url = m["url"].str();
                auto lower = url;
                std::transform(lower.begin(), lower.end(), lower.begin(),
                               [](unsigned char c) { return char(std::tolower(c)); });
                if (lower.starts_with("http://") || lower.starts_with("https://"))
                    ShellExecuteW(hwnd, L"open", wide(url).c_str(), nullptr, nullptr, SW_SHOWNORMAL);
            } else
                execute(m["name"].str(), m["name"].str() == "image" ? m["requestId"].str() : m["path"].str(), m["line"].num());
        } else if (type == "importImages") {
            if (busy) {
                post(Json::object({{"type", "insertImages"},
                                   {"documentId", documentId},
                                   {"requestId", m["requestId"]},
                                   {"paths", Json::Array{}},
                                   {"error", tr("다른 작업이 끝난 뒤 다시 붙여넣으세요")}}));
            } else {
                busy = true;
                images(m, false);
            }
        } else if (type == "exportMarkdown") {
            if (busy || preview || textMode) return;
            busy = true;
            safe([&] {
                auto chosen = pick(true, false, (path.empty() ? std::wstring(L"document") : path.stem().wstring()) + L".plain.md");
                if (chosen) {
                    bool openFile = !path.empty() && same(path, *chosen);
                    for (auto &[id, d] : documents) if (!d.path.empty() && same(d.path, *chosen)) openFile = true;
                    if (openFile) toast("열린 문서와 다른 경로로 내보내세요.");
                    else {
                        auto disk = fingerprint(*chosen);
                        MarkdownImages assets;
                        auto text = assets.prepare(imageDocument(), *chosen, m["text"].str(), m["destinations"], prefs["EmbedImages"].boolean(true));
                        copyImages(imageDocument(), *chosen, assets.linked);
                        saveDocument(*chosen, text, newline, bom, disk);
                        assets.committed();
                        toast("색상 없는 Markdown을 내보냈습니다.");
                    }
                }
                busy = false;
            });
        } else if (type == "copyTable") {
            auto text = m["text"].str(), html = m["html"].str();
            if (text.size() + html.size() <= 10'000'000)
                toast(clipboard(wide(text), html) ? "선택한 셀을 복사했습니다"
                                                  : "클립보드를 사용할 수 없습니다");
        } else if (type == "hostPreferences") {
            for (auto key : {"EmbedImages", "BodyLineHeight", "OutlineLineHeight", "DocumentAlignment", "FontFamily",
                             "UiFontSize", "BodyFontSize", "WorkspaceZoom", "SidebarWidth", "Language", "Theme", "CheckUpdates"})
                if (!m["preferences"][key].null())
                    prefs[key] = m["preferences"][key];
            normalizePreferences(prefs);
            if (m["save"].boolean())
                savePreferences(prefs);
            configuration();
        }
    }
    void serve(ICoreWebView2WebResourceRequestedEventArgs *args) {
        Com<ICoreWebView2WebResourceRequest> req;
        args->get_Request(req.put());
        CoString uri;
        req->get_Uri(uri.put());
        auto url = uri.str();
        Com<ICoreWebView2WebResourceResponse> response;
        env->CreateWebResourceResponse(nullptr, 404, L"Not Found", L"Cache-Control: no-store",
                                       response.put());
        try {
            const bool html = url.starts_with("https://html.folio.invalid/");
            const std::string prefix = html ? "https://html.folio.invalid/" + documentId + "/" : "https://document.local/";
            // A late request must never fall through to a different tab.
            if (url.starts_with(prefix) && (!html || (textMode && htmlPath(path)))) {
                std::wstring mime;
                std::string asset;
                if (preview) {
                    if (url == previewUrl()) mime = previewMime(path);
                } else {
                    auto target = contained(imageDocument().parent_path(), url.substr(prefix.size()));
                    COREWEBVIEW2_WEB_RESOURCE_CONTEXT context{};
                    args->get_ResourceContext(&context);
                    const auto ext = upper(target.extension().wstring());
                    if (html && context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_STYLESHEET && ext == L".CSS")
                        mime = L"text/css; charset=utf-8";
                    else if (context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE)
                        mime = ext == L".BMP" ? L"image/bmp" : previewMime(target);
                    if (!mime.empty()) asset = readBytes(target, 20 * 1024 * 1024);
                }
                if (!mime.empty()) {
                    const auto &data = preview ? *preview : asset;
                    Com<IStream> stream;
                    *stream.put() = SHCreateMemStream((BYTE *)data.data(), UINT(data.size()));
                    env->CreateWebResourceResponse(
                        stream.get(), 200, L"OK",
                        (L"Content-Type: " + mime +
                         L"\r\nCache-Control: no-store\r\nContent-Security-Policy: "
                         L"default-src 'none'; style-src "
                         L"'unsafe-inline'\r\nX-Content-Type-Options: nosniff")
                            .c_str(),
                        response.put());
                }
            }
        } catch (const std::exception &e) {
            logError(e.what());
        }
        args->put_Response(response.get());
    }
    void resize() {
        if (controller) {
            RECT r;
            GetClientRect(hwnd, &r);
            controller->put_Bounds(r);
        }
    }
    void initWeb() {
        auto dll = LoadLibraryExW((executableDirectory() / L"WebView2Loader.dll").c_str(), nullptr,
                                  LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32);
        check(dll != nullptr, "WebView2Loader.dll을 찾을 수 없습니다");
        using Create =
            HRESULT(STDMETHODCALLTYPE *)(PCWSTR, PCWSTR, ICoreWebView2EnvironmentOptions *,
                                         ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler *);
        auto create = (Create)GetProcAddress(dll, "CreateCoreWebView2EnvironmentWithOptions");
        check(create != nullptr, "WebView2 초기화 실패");
        hrcheck(
            create(
                nullptr, (dataDirectory() / L"WebView2").c_str(), nullptr,
                callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
                    [this](HRESULT hr, ICoreWebView2Environment *e) {
                        if (FAILED(hr)) {
                            defer([this] { error("WebView2 Runtime을 설치한 뒤 다시 실행해주세요"); });
                            return hr;
                        }
                        env.set(e);
                        return env->CreateCoreWebView2Controller(
                            hwnd,
                            callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                                [this](HRESULT hr, ICoreWebView2Controller *c) {
                                    if (FAILED(hr)) {
                                        defer([this] { error("편집기 창 생성 실패: 앱을 다시 실행해주세요"); });
                                        return hr;
                                    }
                                    controller.set(c);
                                    hrcheck(c->get_CoreWebView2(web.put()), "편집기 연결 실패");
                                    resize();
                                    Com<ICoreWebView2_3> web3;
                                    web.query(web3);
                                    if (!web3)
                                        throw std::runtime_error("WebView2 Runtime을 업데이트해주세요");
                                    hrcheck(web3->SetVirtualHostNameToFolderMapping(
                                                L"folio.local", (executableDirectory() / L"Web").c_str(),
                                                COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY_CORS),
                                            "웹 자산 연결 실패");
                                    Com<ICoreWebView2Settings> settings;
                                    web->get_Settings(settings.put());
                                    settings->put_IsStatusBarEnabled(FALSE);
                                    settings->put_IsZoomControlEnabled(FALSE);
                                    settings->put_AreDefaultScriptDialogsEnabled(FALSE);
                                    settings->put_AreDevToolsEnabled(FALSE);
                                    settings->put_IsWebMessageEnabled(TRUE);
                                    EventRegistrationToken token;
                                    web->add_NavigationStarting(
                                        callback<ICoreWebView2NavigationStartingEventHandler>(
                                            [editorNavigationStarted = false](ICoreWebView2 *, ICoreWebView2NavigationStartingEventArgs *a) mutable {
                                                CoString u;
                                                a->get_Uri(u.put());
                                                // Keep document identity, unsaved edits and history in the
                                                // same editor session, including F5/Ctrl+R reload attempts.
                                                if (editorNavigationStarted || !u.str().starts_with("https://folio.local/"))
                                                    a->put_Cancel(TRUE);
                                                else
                                                    editorNavigationStarted = true;
                                                return S_OK;
                                            })
                                            .get(),
                                        &token);
                                    web->add_FrameNavigationStarting(
                                        callback<ICoreWebView2NavigationStartingEventHandler>(
                                            [](ICoreWebView2 *, ICoreWebView2NavigationStartingEventArgs *a) {
                                                CoString u;
                                                a->get_Uri(u.put());
                                                if (u.str() != "about:srcdoc" && u.str() != "about:blank")
                                                    a->put_Cancel(TRUE);
                                                return S_OK;
                                            })
                                            .get(),
                                        &token);
                                    web->add_NewWindowRequested(
                                        callback<ICoreWebView2NewWindowRequestedEventHandler>(
                                            [](ICoreWebView2 *, ICoreWebView2NewWindowRequestedEventArgs *a) {
                                                a->put_Handled(TRUE);
                                                return S_OK;
                                            })
                                            .get(),
                                        &token);
                                    web->add_PermissionRequested(
                                        callback<ICoreWebView2PermissionRequestedEventHandler>(
                                            [](ICoreWebView2 *,
                                               ICoreWebView2PermissionRequestedEventArgs *a) {
                                                a->put_State(COREWEBVIEW2_PERMISSION_STATE_DENY);
                                                return S_OK;
                                            })
                                            .get(),
                                        &token);
                                    web->add_WebMessageReceived(
                                        callback<ICoreWebView2WebMessageReceivedEventHandler>(
                                            [this](ICoreWebView2 *,
                                                   ICoreWebView2WebMessageReceivedEventArgs *a) {
                                                CoString src, body;
                                                a->get_Source(src.put());
                                                a->get_WebMessageAsJson(body.put());
                                                if (src.str().starts_with("https://folio.local/") && body.p) {
                                                    auto text = body.str();
                                                    // JSON escaping can expand a valid document or its heading labels.
                                                    if (text.size() > 12 * maxDocumentBytes) return S_OK;
                                                    defer([this, text = std::move(text)] {
                                                        safe([&] { receive(Json::parse(text)); });
                                                    });
                                                }
                                                return S_OK;
                                            })
                                            .get(),
                                        &token);
                                    web->AddWebResourceRequestedFilter(
                                        L"https://document.local/*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE);
                                    Com<ICoreWebView2_22> web22;
                                    web.query(web22);
                                    if (web22)
                                        web22->AddWebResourceRequestedFilterWithRequestSourceKinds(
                                            L"https://html.folio.invalid/*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
                                            COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL);
                                    else
                                        web->AddWebResourceRequestedFilter(
                                            L"https://html.folio.invalid/*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
                                    web->add_WebResourceRequested(
                                        callback<ICoreWebView2WebResourceRequestedEventHandler>(
                                            [this](ICoreWebView2 *,
                                                   ICoreWebView2WebResourceRequestedEventArgs *a) {
                                                serve(a);
                                                return S_OK;
                                            })
                                            .get(),
                                        &token);
                                    web->add_ProcessFailed(
                                        callback<ICoreWebView2ProcessFailedEventHandler>(
                                            [this](ICoreWebView2 *, ICoreWebView2ProcessFailedEventArgs *args) {
                                                COREWEBVIEW2_PROCESS_FAILED_KIND kind;
                                                if (FAILED(args->get_ProcessFailedKind(&kind)) ||
                                                    (kind != COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED &&
                                                     kind != COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED))
                                                    return S_OK;
                                                wordExport.reset();
                                                recovery();
                                                ready = false;
                                                defer([this] {
                                                    error("편집기 오류가 발생했습니다. "
                                                          "앱을 다시 열어 복구하세요.");
                                                });
                                                return S_OK;
                                            })
                                            .get(),
                                        &token);
                                    Com<ICoreWebView2_4> web4;
                                    web.query(web4);
                                    if (web4)
                                        web4->add_DownloadStarting(
                                            callback<ICoreWebView2DownloadStartingEventHandler>(
                                                [](ICoreWebView2 *,
                                                   ICoreWebView2DownloadStartingEventArgs *a) {
                                                    a->put_Cancel(TRUE);
                                                    return S_OK;
                                                })
                                                .get(),
                                            &token);
                                    return web->Navigate(wide("https://folio.local/index.html?native=1&lang=" + uiLanguage).c_str());
                                })
                                .get());
                    })
                    .get()),
            "WebView2 초기화 실패");
    }
    void tick() {
        auto now = GetTickCount64();
        if (startupComplete && !closing) pollUpdates();
        if (wordExport && now - wordExport->touched > 300000) {
            wordExport.reset(); error("편집기 응답 시간이 초과되었습니다. 문서는 유지됩니다.");
        }
        if (loadDeadline && now > loadDeadline) { loadDeadline = 0; loaded = {}; busy = false; error("편집기 응답 시간이 초과되었습니다. 문서는 유지됩니다."); }
        for (auto it = snapshots.begin(); it != snapshots.end();) {
            if (now > it->second.expires) {
                it = snapshots.erase(it);
                busy = false;
                error("편집기 응답 시간이 초과되었습니다. 문서는 유지됩니다.");
            } else
                ++it;
        }
        static ULONGLONG lastRecovery = 0, lastCheck = 0;
        if (ready && !busy) {
            if (now - lastRecovery >= 3000) {
                lastRecovery = now;
                recovery();
            }
            if (now - lastCheck >= 4000) {
                lastCheck = now; park(); bool changed = false;
                for (auto &[id, d] : documents) if (!d.path.empty()) {
                    try { auto f = fingerprint(d.path); if (f != d.lastExternal) { d.lastExternal = f; changed = true; } } catch (...) { }
                }
                if (documents.contains(documentId)) lastExternal = documents.at(documentId).lastExternal;
                if (changed) status();
            }
        }
        if (startupComplete && !busy && !activations.empty()) {
            auto p = activations.front();
            activations.pop_front();
            broker.completed();
            ShowWindow(hwnd, SW_RESTORE);
            SetForegroundWindow(hwnd);
            if (!p.empty() && (path.empty() || !same(path, p)))
                execute("openPath", utf8(p));
        }
    }
};
LRESULT CALLBACK windowProc(HWND w, UINT m, WPARAM wp, LPARAM lp) {
    auto app = (App *)GetWindowLongPtrW(w, GWLP_USERDATA);
    if (m == WM_NCCREATE) {
        app = (App *)((CREATESTRUCTW *)lp)->lpCreateParams;
        app->hwnd = w;
        SetWindowLongPtrW(w, GWLP_USERDATA, (LONG_PTR)app);
    }
    if (!app)
        return DefWindowProcW(w, m, wp, lp);
    try {
        switch (m) {
        case WM_SIZE:
            app->resize();
            return 0;
        case WM_DPICHANGED: {
            auto r = (RECT *)lp;
            SetWindowPos(w, nullptr, r->left, r->top, r->right - r->left, r->bottom - r->top,
                         SWP_NOZORDER | SWP_NOACTIVATE);
            return 0;
        }
        case WM_GETMINMAXINFO:
            ((MINMAXINFO *)lp)->ptMinTrackSize = {850, 620};
            return 0;
        case WM_ACTIVATE:
            if (LOWORD(wp) != WA_INACTIVE && app->ready) app->post(Json::object({{"type", "refreshFolders"}}));
            break;
        case WM_SETFOCUS:
            if (app->controller)
                app->controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
            return 0;
        case WM_CLOSE:
            if (!app->ready) {
                DestroyWindow(w);
            } else
                app->execute("close");
            return 0;
        case WM_TIMER:
            app->safe([&] { app->tick(); });
            return 0;
        case ActivationMessage: {
            std::unique_ptr<std::wstring> p((std::wstring *)lp);
            if (app->activations.size() < 32)
                app->activations.push_back(*p);
            else
                app->broker.completed();
            return 0;
        }
        case FolderResultId: {
            std::unique_ptr<Json> result(reinterpret_cast<Json *>(lp));
            app->post(std::move(*result));
            return 0;
        }
        case DispatchMessageId: {
            std::unique_ptr<std::function<void()>> f((std::function<void()> *)lp);
            app->safe(*f);
            return 0;
        }
        case WM_DESTROY:
            KillTimer(w, 1);
            if (app->controller)
                app->controller->Close();
            PostQuitMessage(0);
            return 0;
        }
    } catch (const std::exception &e) {
        app->error(e.what());
    }
    return DefWindowProcW(w, m, wp, lp);
}
int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR, int show) {
    try {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        hrcheck(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED), "COM 초기화 실패");
        fs::create_directories(dataDirectory());
        initializeLocalization(loadPreferences()["Language"].str());
        int argc = 0;
        LPWSTR *args = CommandLineToArgvW(GetCommandLineW(), &argc);
        std::wstring initial = argc > 1 ? args[1] : L"";
        LocalFree(args);
        if (!initial.empty() && initial != L"--smoke-test")
            initial = full(initial).wstring();
        Activation activation;
        bool isolated = GetEnvironmentVariableW(L"FOLIO_DATA_DIRECTORY", nullptr, 0) > 0;
        if (!isolated) {
            Handle updating(OpenMutexW(SYNCHRONIZE, FALSE, updates::mutexName));
            if (updating.h) {
                MessageBoxW(nullptr, uiLanguage == "ko" ? L"Folio 업데이트가 진행 중입니다." : L"Folio is updating.",
                            L"Folio", MB_OK | MB_ICONINFORMATION);
                return 0;
            }
        }
        std::wstring mutexName = isolated ? L"Local\\Folio.MarkdownEditor.Diagnostics." + activation.scope
                                          : L"Local\\Folio.MarkdownEditor";
        Handle mutex(CreateMutexW(nullptr, TRUE, mutexName.c_str()));
        if (GetLastError() == ERROR_ALREADY_EXISTS)
            return activation.forward(initial) ? 0 : 1;
        App app(initial, activation);
        WNDCLASSEXW wc{sizeof(wc)};
        wc.lpfnWndProc = windowProc;
        wc.hInstance = instance;
        wc.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(1));
        wc.hIconSm = wc.hIcon;
        wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
        wc.hbrBackground = (HBRUSH)GetStockObject(WHITE_BRUSH);
        wc.lpszClassName = L"Folio.Native.Window";
        check(RegisterClassExW(&wc), "창 등록 실패");
        HWND window = CreateWindowExW(0, wc.lpszClassName, L"Folio — Markdown Editor", WS_OVERLAPPEDWINDOW,
                                      CW_USEDEFAULT, CW_USEDEFAULT, int(app.prefs["Width"].num(1280)),
                                      int(app.prefs["Height"].num(860)), nullptr, nullptr, instance, &app);
        check(window != nullptr, "창 생성 실패");
        DWM_WINDOW_CORNER_PREFERENCE corners = DWMWCP_DONOTROUND;
        DwmSetWindowAttribute(window, DWMWA_WINDOW_CORNER_PREFERENCE, &corners, sizeof(corners));
        activation.start(window);
        ShowWindow(window, show);
        SetTimer(window, 1, 200, nullptr);
        app.initWeb();
        MSG msg;
        while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        return int(msg.wParam);
    } catch (const std::exception &e) {
        logError(e.what());
        MessageBoxW(nullptr, wide(tr(e.what())).c_str(), L"Folio", MB_OK | MB_ICONERROR);
        return 1;
    }
}
