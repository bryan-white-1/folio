#include "update-package.h"

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {
    using namespace updates;
    int count = 0;
    auto argv = CommandLineToArgvW(GetCommandLineW(), &count);
    if (!argv || count != 5) return 1;
    bool ko = std::wstring(argv[4]) == L"ko";
    const auto dir = executableDirectory();
    auto log = dir / L"install.log";
    auto warn = [&](std::wstring text) {
        MessageBoxW(nullptr, text.c_str(), L"Folio", MB_OK | MB_ICONWARNING);
    };
    try {
        const auto version = utf8(argv[1]), digest = utf8(argv[2]);
        DWORD pid = wcstoul(argv[3], nullptr, 10);
        LocalFree(argv);
        const auto file = dir / wide(filename(version));
        const auto exe = installed();
        require(pid && !exe.empty() && same(dir.parent_path(), dataDirectory() / L"Updates"));
        Handle gate(CreateMutexW(nullptr, FALSE, mutexName));
        require(gate.h && GetLastError() != ERROR_ALREADY_EXISTS);
        Handle parent(OpenProcess(SYNCHRONIZE, FALSE, pid));
        if (parent.h) require(WaitForSingleObject(parent, 30000) == WAIT_OBJECT_0);
        else require(GetLastError() == ERROR_INVALID_PARAMETER);
        Handle running(OpenMutexW(SYNCHRONIZE, FALSE, L"Local\\Folio.MarkdownEditor"));
        require(!running.h && GetLastError() == ERROR_FILE_NOT_FOUND);
        Handle lock;
        lockFile(lock, file);
        require(parseVersion(version) > parseVersion(productVersion(exe)) &&
                hash(readBytes(file, maxBytes)) == digest && automatic(exe, file, dir / helper));
        verifyMsi(file, version);
        wchar_t system[MAX_PATH]{};
        require(GetSystemDirectoryW(system, MAX_PATH) != 0);
        PROCESS_INFORMATION pi{};
        launch(fs::path(system) / L"msiexec.exe",
               L"/i \"" + file.wstring() + L"\" /passive /norestart /L*v \"" + log.wstring() + L"\"", pi);
        Handle installer(pi.hProcess);
        DWORD result = 0;
        require(WaitForSingleObject(installer, INFINITE) == WAIT_OBJECT_0 && GetExitCodeProcess(installer, &result));
        if (result == ERROR_SUCCESS_REBOOT_REQUIRED || result == ERROR_SUCCESS_REBOOT_INITIATED) {
            warn(ko ? L"업데이트를 완료하려면 Windows를 다시 시작하세요." : L"Restart Windows to finish updating Folio.");
            return 0;
        }
        if (result != ERROR_SUCCESS) {
            warn((ko ? L"설치 실패. 설치 파일을 다시 실행하세요. " : L"Installation failed. Run the installer again. ")
                 + std::to_wstring(result) + L"\n" + log.wstring());
            return 1;
        }
        require(same(installed(), exe) && productVersion(exe) == version && signer(exe) == signer(dir / helper));
        gate.close();
        launch(exe, L"", pi);
        CloseHandle(pi.hProcess);
        lock.close();
        std::error_code ec;
        fs::remove(file, ec);
        return 0;
    } catch (const std::exception &e) {
        logError(e.what());
        warn(ko ? L"업데이트를 완료하지 못했습니다. Folio를 열고 업데이트를 다시 확인하세요."
                : L"Could not finish updating. Open Folio and check for updates again.");
        return 1;
    }
}
