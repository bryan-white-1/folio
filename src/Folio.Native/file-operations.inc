    struct FileBatch {
        std::string rootId;
        fs::path root, dir;
        std::vector<fileops::File> files;
        bool deleting = false;
    };
    bool hasDirtyFile(const FileBatch &batch) {
        park();
        for (auto &[id, doc] : documents) {
            if (doc.path.empty() || !doc.current["dirty"].boolean()) continue;
            for (auto &file : batch.files) if (same(doc.path, file.path)) return true;
        }
        return false;
    }
    void runBatch(std::shared_ptr<FileBatch> batch, bool skip = false) {
        if (batch->deleting && hasDirtyFile(*batch))
            throw std::runtime_error("변경한 파일을 먼저 저장하거나 선택에서 제외하세요.");
        toast(batch->deleting ? "휴지통으로 이동 중…" : "파일 복사 중…");
        // busy keeps the host alive and serializes saves and root changes until completion.
        std::thread([this, batch, skip] {
            auto hr = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
            Json::Array done;
            size_t skipped = 0, failed = 0;
            std::string errors;
            for (auto &file : batch->files) {
                try {
                    workingFolder(batch->root, batch->dir);
                    file.verify();
                    if (batch->deleting) {
                        hrcheck(hr, "COM 초기화 실패");
                        fileops::recycle(file.path);
                        done.emplace_back(utf8(file.path.native()));
                    } else {
                        auto dest = fileops::copyNew(file.path, batch->dir, skip);
                        if (dest.empty()) ++skipped;
                        else done.emplace_back(utf8(dest.native()));
                    }
                } catch (const std::exception &e) {
                    ++failed;
                    if (failed <= 12) errors += "\n" + utf8(file.path.filename().native()) + " — " + tr(e.what());
                }
            }
            if (SUCCEEDED(hr)) CoUninitialize();
            defer([this, batch, done = std::move(done), skipped, failed, errors] {
                busy = false;
                if (batch->deleting) {
                    park();
                    for (auto &[id, doc] : documents)
                        for (auto &item : done)
                            if (!doc.path.empty() && same(doc.path, wide(item.str()))) doc.lastExternal.clear();
                    if (documents.contains(documentId)) lastExternal = documents.at(documentId).lastExternal;
                    status();
                }
                post(Json::object({{"type","fileResult"}, {"rootId",batch->rootId}, {"folder",utf8(batch->dir.native())},
                                   {"deleted",batch->deleting}, {"paths",done}}));
                auto summary = tr(batch->deleting ? "휴지통으로 이동" : "복사 완료") + " " + std::to_string(done.size());
                if (skipped) summary += " · " + tr("건너뛰기") + " " + std::to_string(skipped);
                if (failed) ask("파일 작업 결과", summary + " · " + tr("실패") + " " + std::to_string(failed) + "\n" + errors,
                                {"확인"}, [](int) {});
                else toast(summary);
            });
        }).detach();
    }
    void fileAction(const Json &m) {
        auto root = folders.find(m["rootId"].str());
        if (root == folders.roots.end()) throw std::runtime_error("폴더를 열 수 없습니다.");
        auto batch = std::make_shared<FileBatch>();
        batch->rootId = root->id;
        batch->root = root->path;
        batch->dir = workingFolder(root->path, wide(m["folder"].str()));
        auto action = m["action"].str();
        if (action == "paste") {
            std::set<std::wstring> names;
            std::string collisions;
            for (auto &source : fileops::paste(hwnd)) {
                batch->files.emplace_back(source);
                auto name = source.filename();
                if (fs::exists(batch->dir / name) || !names.insert(upper(name.native())).second)
                    if (collisions.size() < 500) collisions += "\n" + utf8(name.native());
            }
            if (collisions.empty()) runBatch(batch);
            else ask("같은 이름의 파일이 있습니다.", utf8(batch->dir.native()) + "\n" + collisions,
                     {"둘 다 유지", "건너뛰기", "취소"}, [this, batch](int choice) {
                         if (choice == 0 || choice == 1) runBatch(batch, choice == 1);
                         else busy = false;
                     });
            return;
        }
        const auto &names = m["names"].array();
        if (names.empty() && action == "explore") {
            fileops::explore(batch->dir, false);
            busy = false;
            return;
        }
        if (names.empty() || names.size() > 5000) throw std::runtime_error("일반 파일만 선택하세요.");
        for (auto &name : names) batch->files.emplace_back(fileops::child(batch->dir, wide(name.str())));
        if (action == "explore") fileops::explore(batch->files.front().path, true);
        else if (action == "copy") {
            fileops::copy(hwnd, batch->files);
            toast(hasDirtyFile(*batch) ? "저장된 버전을 복사했습니다. 미저장 변경은 포함되지 않습니다."
                                      : tr("파일 복사") + " " + std::to_string(names.size()));
        } else if (action == "recycle") {
            batch->deleting = true;
            snapshot([this, batch](Json state) {
                safe([&] {
                    if (state["dirty"].boolean()) current["dirty"] = true;
                    if (hasDirtyFile(*batch)) throw std::runtime_error("변경한 파일을 먼저 저장하거나 선택에서 제외하세요.");
                    auto message = utf8(batch->dir.native()) + "\n";
                    for (auto &file : batch->files) {
                        if (message.size() > 650) { message += "\n…"; break; }
                        message += "\n" + utf8(file.path.filename().native());
                    }
                    ask(tr("휴지통으로 이동") + " (" + std::to_string(batch->files.size()) + ")", message,
                        {"취소", "휴지통으로 이동"}, [this, batch](int choice) {
                            if (choice == 1) runBatch(batch);
                            else busy = false;
                        });
                });
            });
            return;
        }
        busy = false;
    }
