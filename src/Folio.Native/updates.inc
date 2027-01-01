const std::string appVersion = updates::productVersion(executableDirectory() / L"Folio.exe");
    updates::Release release;
    std::future<updates::Release> updateJob;
    std::shared_ptr<std::atomic<size_t>> received;
    bool startupChecked = false, backgroundCheck = false;
    size_t lastBytes = 0;

    void updateStatus(std::string state, std::string message = {}) {
        post(Json::object({{"type", "hostUpdate"}, {"state", state}, {"message", tr(message)},
                           {"current", appVersion}, {"latest", release.version}, {"size", double(release.size)},
                           {"received", double(lastBytes)}, {"automatic", backgroundCheck},
                           {"installed", updates::installedHere()}, {"trusted", release.trusted}}));
    }
    void startUpdateJob(bool download, bool background = false) {
        if (updateJob.valid()) return;
        backgroundCheck = background;
        lastBytes = 0;
        if (!download) release = {};
        received = std::make_shared<std::atomic<size_t>>(0);
        // Detached work owns its data and cannot touch the window after shutdown.
        std::packaged_task<updates::Release()> job([download, r = release, progress = received, version = appVersion]() mutable {
            if (!download) return updates::fetch(version, *progress);
            auto bytes = updates::get(true, r, *progress);
            updates::stage(r, bytes, executableDirectory() / L"Folio.exe");
            return r;
        });
        auto result = job.get_future();
        std::thread(std::move(job)).detach();
        updateJob = std::move(result);
        if (!background) updateStatus(download ? "downloading" : "checking");
    }
    void pollUpdates() {
        if (!startupChecked && !busy) {
            startupChecked = true;
            if (prefs["CheckUpdates"].boolean(true) && startup != L"--smoke-test" &&
                !GetEnvironmentVariableW(L"FOLIO_DATA_DIRECTORY", nullptr, 0) && !updateJob.valid()) {
                try {
                    auto stamp = dataDirectory() / L"update-check.json";
                    double last = 0, now = double(std::time(nullptr));
                    try { last = Json::parse(readBytes(stamp, 128)).num(); } catch (...) {}
                    if (updates::due(now, last)) {
                        atomicWrite(stamp, Json(now).dump());
                        startUpdateJob(false, true);
                    }
                } catch (const std::exception &e) { logError(e.what()); }
            }
        }
        if (!updateJob.valid()) return;
        if (updateJob.wait_for(std::chrono::seconds(0)) != std::future_status::ready) {
            auto bytes = received->load();
            if (bytes != lastBytes) { lastBytes = bytes; updateStatus("downloading"); }
            return;
        }
        try {
            release = updateJob.get();
            if (!release.file.empty()) updateStatus("ready");
            else if (!release.version.empty()) updateStatus("available");
            else if (!backgroundCheck) updateStatus("current");
        } catch (const std::exception &e) {
            logError(e.what());
            if (!backgroundCheck) updateStatus("error", e.what() == std::string(updates::invalid) ? updates::invalid :
                                               release.version.empty() ? updates::failed : updates::downloadFailed);
        }
        backgroundCheck = false;
    }
    void completeUpdate() {
        park();
        for (auto &[id, doc] : documents) if (doc.current["dirty"].boolean()) {
            busy = false;
            toast("저장하지 않은 문서가 있어 업데이트를 중단했습니다.");
            return;
        }
        updates::require(updates::installedHere() && !release.file.empty());
        Handle lock;
        updates::lockFile(lock, release.file);
        updates::require(hash(readBytes(release.file, updates::maxBytes)) == release.digest);
        finishClose([this] {
            if (!release.trusted) {
                updates::reveal(release.file);
                return;
            }
            auto runner = release.file.parent_path() / updates::helper;
            Handle helperLock;
            updates::lockFile(helperLock, runner);
            updates::require(hash(readBytes(runner)) == hash(readBytes(executableDirectory() / updates::helper)));
            PROCESS_INFORMATION pi{};
            auto args = wide(release.version + " " + release.digest + " " + std::to_string(GetCurrentProcessId()) + " " + uiLanguage);
            updates::launch(runner, args, pi);
            CloseHandle(pi.hProcess);
        });
    }
    void updateCommand(const std::string &name) {
        if (name == "checkUpdates") {
            startupChecked = true;
            if (updateJob.valid()) {
                backgroundCheck = false;
                updateStatus(release.size ? "downloading" : "checking");
            } else if (!release.file.empty() && fs::exists(release.file)) updateStatus("ready");
            else startUpdateJob(false);
            return;
        }
        if (release.version.empty() || updateJob.valid()) return;
        if (name == "releaseNotes" || name == "portableUpdate" || name == "installationGuide") {
            auto url = std::string(updates::repo) + "tag/v" + release.version;
            if (name == "installationGuide")
                url = "https://github.com/bryan-white-1/folio/blob/main/INSTALLER.md";
            if (name == "portableUpdate")
                url = std::string(updates::repo) + "download/v" + release.version + "/Folio-" + release.version + "-native-win-x64.zip";
            ShellExecuteW(hwnd, L"open", wide(url).c_str(), nullptr, nullptr, SW_SHOWNORMAL);
        } else if (name == "downloadUpdate" && updates::installedHere() && release.file.empty()) {
            startUpdateJob(true);
        } else if (name == "installUpdate" && updates::installedHere() && !release.file.empty()) {
            if (wordExport) { toast("Word 문서를 내보내는 중입니다."); return; }
            busy = true;
            snapshot([this](Json) {
                park();
                for (auto &[id, doc] : documents) if (doc.current["dirty"].boolean()) {
                    ask("Folio 업데이트", tr("열린 문서를 모두 저장한 후 Folio를 종료합니다."),
                        {"모두 저장 후 종료", "나중에"}, [this](int choice) {
                            if (choice != 0) { busy = false; return; }
                            saveAll(0, [this] { snapshot([this](Json) { completeUpdate(); }); });
                        });
                    return;
                }
                completeUpdate();
            });
        }
    }
