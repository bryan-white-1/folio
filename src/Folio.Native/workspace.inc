    void park() {
        if (documentId == "welcome" && !current["dirty"].boolean()) return;
        if (!documents.contains(documentId)) tabOrder.push_back(documentId);
        documents[documentId] = static_cast<DocumentState &>(*this);
    }
    Json tabs() {
        Json::Array result;
        for (const auto &id : tabOrder) {
            auto &d = documents.at(id);
            result.push_back(Json::object({{"id", id}, {"path", utf8(d.path.wstring())},
                {"name", d.documentName()},
                {"dirty", d.current["dirty"]}, {"kind", d.kind()},
                {"external", d.fileHash != d.lastExternal},
                {"externalVersion", d.fileHash != d.lastExternal ? (d.lastExternal.empty() ? "deleted" : d.lastExternal) : ""}}));
        }
        return result;
    }
    void displayDocument(bool resume, std::function<void()> next = {}) {
        loaded = std::move(next); loadDeadline = editorDeadline();
        Json message = current;
        message["type"] = "load"; message["documentId"] = documentId; message["name"] = documentName();
        message["kind"] = kind(); message["session"] = true; message["resume"] = resume;
        if (preview) message["previewUrl"] = previewUrl();
        message["bom"] = bom; message["newline"] = newline;
        post(message); status();
    }
    void activate(const std::string &id, std::function<void()> next = {}) {
        if (id == documentId) { if (next) next(); else busy = false; return; }
        park();
        auto it = documents.find(id);
        if (it == documents.end()) { busy = false; return; }
        static_cast<DocumentState &>(*this) = it->second;
        displayDocument(true, std::move(next));
    }
    void removeActive() {
        const auto id = documentId;
        auto it = std::find(tabOrder.begin(), tabOrder.end(), id);
        const auto index = size_t(it - tabOrder.begin());
        if (it != tabOrder.end()) tabOrder.erase(it);
        documents.erase(id);
        if (tabOrder.empty()) {
            static_cast<DocumentState &>(*this) = DocumentState{};
            textMode = true; load("", false);
        } else {
            const auto next = tabOrder[std::min(index, tabOrder.size() - 1)];
            static_cast<DocumentState &>(*this) = documents.at(next); displayDocument(true);
        }
        post(Json::object({{"type", "discardSession"}, {"id", id}}));
        recovery();
    }
    void saveAll(size_t index, std::function<void()> done) {
        while (index < tabOrder.size() && !documents.at(tabOrder[index]).current["dirty"].boolean()) ++index;
        if (index == tabOrder.size()) { done(); return; }
        activate(tabOrder[index], [this, index, done] {
            save(false, [this, index, done](bool ok) {
                if (!ok) { busy = false; return; }
                snapshot([this, index, done](Json) { park(); saveAll(index + 1, done); });
            });
        });
    }
    void finishClose(std::function<void()> beforeExit = {}) {
        RECT r; GetWindowRect(hwnd, &r); prefs["Width"] = r.right-r.left; prefs["Height"] = r.bottom-r.top; savePreferences(prefs);
        std::error_code ec; fs::remove(dataDirectory() / L"recovery.json", ec);
        if (ec) { busy = false; error("복구 기록 정리 실패"); return; }
        if (beforeExit) beforeExit();
        closing = true; DestroyWindow(hwnd);
    }
    void requestClose() {
        park();
        Json::Array modified;
        std::string singleId;
        for (size_t i = 0; i < tabOrder.size(); ++i) {
            const auto &d = documents.at(tabOrder[i]);
            if (!d.current["dirty"].boolean()) continue;
            singleId = d.documentId;
            modified.push_back(Json::object({
                {"name", d.documentName()},
                {"folder", utf8(d.path.parent_path().wstring())}, {"tab", int(i + 1)}}));
        }
        if (modified.empty()) { finishClose(); return; }
        if (modified.size() == 1) {
            activate(singleId, [this] { canLeave([this] { finishClose(); }); });
            return;
        }
        ask("변경 내용을 저장할까요?", tr("저장하지 않고 종료하면 변경 내용이 사라집니다."),
            {"모두 저장 후 종료", "저장하지 않고 종료", "취소"},
            [this, revision = current["revision"].num()](int choice) {
                if (choice != 0 && choice != 1) { busy = false; return; }
                // Only the active editor could change while the prompt was opening.
                snapshot([this, choice, revision](Json) {
                    if (current["revision"].num() != revision) { requestClose(); return; }
                    if (choice == 1) { finishClose(); return; }
                    // Recheck every tab before removing recovery data.
                    saveAll(0, [this] { requestClose(); });
                });
            }, std::move(modified));
    }
    void recoverDocuments(Json recoveryData, std::function<void()> next) {
        ask("저장하지 않은 문서", tr("이전 실행에서 저장하지 않은 문서가 있습니다."), {"복구", "삭제", "앱 닫기"},
            [this, recoveryData, next](int choice) { safe([&] {
                if (choice == 0) {
                    for (const auto &r : recoveryData["Documents"].array()) {
                        DocumentState d; d.documentId = guid(); d.path = wide(r["Path"].str());
                        d.fileHash = r["Fingerprint"].str(); d.lastExternal = d.fileHash; d.newline = r["NewLine"].str("\n"); d.bom = r["Bom"].boolean();
                        d.textMode = r["TextMode"].boolean(); d.current = r["Snapshot"];
                        d.current["text"] = r["Text"]; d.current["dirty"] = true; d.current["documentId"] = d.documentId; d.current["revision"] = 0;
                        auto asset = r["AssetId"].str();
                        if (asset.size() == 32 && asset.find_first_not_of("0123456789abcdefABCDEF") == std::string::npos) d.assetId = asset;
                        documents[d.documentId] = d; tabOrder.push_back(d.documentId);
                    }
                    if (!tabOrder.empty()) { static_cast<DocumentState &>(*this) = documents.at(tabOrder.back()); busy = true; displayDocument(false, [this, next] { busy = false; next(); }); }
                    else next();
                } else if (choice == 1) {
                    std::error_code ec; fs::remove(dataDirectory() / L"recovery.json", ec);
                    if (ec) throw std::runtime_error("복구 기록 정리 실패"); next();
                } else { closing = true; DestroyWindow(hwnd); }
            }); });
    }
    std::optional<fs::path> pickFolder() {
        Com<IFileOpenDialog> dialog;
        hrcheck(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER, __uuidof(IFileOpenDialog), (void **)dialog.put()), "열기 창 생성 실패");
        DWORD flags; dialog->GetOptions(&flags); dialog->SetOptions(flags | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_NOCHANGEDIR);
        dialog->SetTitle(wide(tr("폴더 등록")).c_str());
        auto result = dialog->Show(hwnd); if (result == HRESULT_FROM_WIN32(ERROR_CANCELLED)) return {};
        hrcheck(result, "파일 선택 실패"); Com<IShellItem> item; hrcheck(dialog->GetResult(item.put()), "파일 선택 실패"); CoString p; hrcheck(item->GetDisplayName(SIGDN_FILESYSPATH, p.put()), "파일 경로 확인 실패"); return full(p.p);
    }
    void sendFolders() {
        post(Json::object({{"type", "folderRegistry"}, {"roots", folders.entries()}}));
    }
    void registerFolder(const fs::path &chosen) {
        std::error_code ec;
        auto dir = fs::canonical(chosen, ec);
        if (ec || !fs::is_directory(dir, ec)) throw std::runtime_error("폴더를 열 수 없습니다.");
        dir = folderPath(dir);
        std::string id;
        if (auto existing = folders.containing(dir)) {
            id = existing->id;
            toast(same(existing->path, dir) ? "이미 등록된 폴더입니다." : "등록 폴더의 하위 폴더는 따로 등록할 수 없습니다.");
        } else {
            if (folders.overlaps(dir)) {
                toast("이 폴더 안에 이미 등록한 폴더가 있습니다.");
                return;
            }
            auto next = folders;
            id = guid();
            next.roots.push_back({id, dir, false});
            next.save();
            folders = std::move(next);
            sendFolders();
        }
        post(Json::object({{"type", "folderRoot"}, {"rootId", id}, {"target", utf8(dir.wstring())}}));
    }
    struct FolderRead {
        HWND window;
        fs::path base;
        Json request;
    };
    void listFolder(Json request) {
        const auto id = request["rootId"].str();
        auto it = folders.find(id);
        if (it == folders.roots.end()) return;
        auto job = std::make_unique<FolderRead>(hwnd, it->path, std::move(request));
        check(TrySubmitThreadpoolCallback(readFolder, job.get(), nullptr), "작업 예약 실패");
        job.release();
    }
    static void CALLBACK readFolder(PTP_CALLBACK_INSTANCE, void *context) {
        std::unique_ptr<FolderRead> job(static_cast<FolderRead *>(context));
        const auto &request = job->request;
        Json::Array entries; std::string errorText;
        try {
            const auto dir = folderPath(wide(request["path"].str()));
            auto resolved = checkedFolder(job->base, dir);
            for (const auto &entry : fs::directory_iterator(resolved)) {
                auto name = entry.path().filename().wstring(); auto attrs = GetFileAttributesW(entry.path().c_str());
                if (attrs == INVALID_FILE_ATTRIBUTES) continue;
                bool directory = (attrs & FILE_ATTRIBUTE_DIRECTORY) != 0, link = (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0;
                if (directory && excludedFolder(entry.path())) continue;
                entries.push_back(Json::object({{"name", utf8(name)}, {"path", utf8((dir / name).wstring())}, {"directory", directory}, {"link", link}}));
                if (entries.size() == 5000) { errorText = tr("항목 5,000개까지만 표시합니다."); break; }
            }
            std::sort(entries.begin(), entries.end(), [](const Json &a, const Json &b) {
                if (a["directory"].boolean() != b["directory"].boolean()) return a["directory"].boolean();
                return upper(wide(a["name"].str())) < upper(wide(b["name"].str()));
            });
        } catch (const fs::filesystem_error &) { errorText = tr("폴더를 열 수 없습니다."); }
        catch (const std::exception &e) { errorText = tr(e.what()); }
        auto reply = std::make_unique<Json>(Json::object({{"type", "folderEntries"}, {"path", request["path"]},
            {"requestId", request["requestId"]}, {"rootId", request["rootId"]}, {"root", utf8(job->base.wstring())},
            {"entries", std::move(entries)}, {"error", errorText}}));
        if (PostMessageW(job->window, FolderResultId, 0, reinterpret_cast<LPARAM>(reply.get()))) reply.release();
    }
