#pragma once
#include "update-package.h"
#include <atomic>
#include <ctime>
#include <future>
#include <thread>
#include <winhttp.h>

namespace updates {
inline constexpr auto repo = "https://github.com/bryan-white-1/folio/releases/";
inline constexpr auto releasesPath = "/bryan-white-1/folio/releases/";
inline constexpr auto downloadFailed = "업데이트 파일을 다운로드하지 못했습니다.";
struct Release {
    std::string version, digest;
    size_t size = 0;
    fs::path file;
    bool trusted = false;
    std::string downloadPath() const {
        return std::string(releasesPath) + "download/v" + version + "/" + filename(version);
    }
    std::string download() const { return "https://github.com" + downloadPath(); }
};
inline Release parseRelease(const Json &json, const std::string &current) {
    auto tag = json["tag_name"].str();
    require(!json["draft"].boolean(true) && !json["prerelease"].boolean(true) && tag.starts_with('v'), failed);
    Release release{tag.substr(1)};
    if (parseVersion(release.version) <= parseVersion(current)) return {};
    for (const auto &asset : json["assets"].array()) {
        if (asset["name"].str() != filename(release.version)) continue;
        auto digest = asset["digest"].str();
        auto size = asset["size"].num();
        require(!release.size && asset["state"].str() == "uploaded" &&
                asset["browser_download_url"].str() == release.download() &&
                size > 0 && size <= maxBytes && std::floor(size) == size &&
                digest.starts_with("sha256:") && digest.size() == 71 &&
                digest.find_first_not_of("0123456789abcdefABCDEF", 7) == std::string::npos);
        release.size = size_t(size);
        release.digest = utf8(upper(wide(digest.substr(7))));
    }
    require(release.size != 0);
    return release;
}
struct Internet {
    HINTERNET handle;
    ~Internet() { if (handle) WinHttpCloseHandle(handle); }
};
inline std::string get(bool asset, const Release &release, std::atomic<size_t> &progress) {
    auto failure = asset ? downloadFailed : failed;
    const auto path = asset ? wide(release.downloadPath())
                            : L"/repos/bryan-white-1/folio/releases/latest";
    Internet session{WinHttpOpen(L"Folio-Updater", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, nullptr, nullptr, 0)};
    require(session.handle && WinHttpSetTimeouts(session.handle, 10000, 10000, 15000, 20000), failure);
    Internet connection{WinHttpConnect(session.handle, asset ? L"github.com" : L"api.github.com",
                                       INTERNET_DEFAULT_HTTPS_PORT, 0)};
    require(connection.handle, failure);
    Internet request{WinHttpOpenRequest(connection.handle, L"GET", path.c_str(), nullptr, nullptr, nullptr,
                                         WINHTTP_FLAG_SECURE)};
    DWORD redirects = asset ? WINHTTP_OPTION_REDIRECT_POLICY_DISALLOW_HTTPS_TO_HTTP : WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
    require(request.handle && WinHttpSetOption(request.handle, WINHTTP_OPTION_REDIRECT_POLICY, &redirects, sizeof(redirects)) &&
            WinHttpSendRequest(request.handle, nullptr, 0, nullptr, 0, 0, 0) &&
            WinHttpReceiveResponse(request.handle, nullptr), failure);
    DWORD status = 0, size = sizeof(status);
    require(WinHttpQueryHeaders(request.handle, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, nullptr,
                                &status, &size, nullptr) && status == 200, failure);
    std::string bytes;
    size_t limit = asset ? release.size : 1024 * 1024;
    char buffer[32768];
    auto deadline = GetTickCount64() + 120000;
    for (;;) {
        DWORD count = 0;
        require(GetTickCount64() < deadline && WinHttpReadData(request.handle, buffer, sizeof(buffer), &count), failure);
        if (!count) break;
        require(bytes.size() + count <= limit, failure);
        bytes.append(buffer, count);
        if (asset) progress = bytes.size();
    }
    return bytes;
}
inline Release fetch(const std::string &current, std::atomic<size_t> &progress) {
    return parseRelease(Json::parse(get(false, {}, progress)), current);
}
inline void stage(Release &r, const std::string &bytes, const fs::path &exe) {
    require(bytes.size() == r.size && hash(bytes) == r.digest);
    auto dir = dataDirectory() / L"Updates" / wide(guid());
    require(fs::create_directories(dir));
    auto temp = dir / L"download.part";
    try {
        writeNew(temp, bytes);
        r.file = dir / wide(filename(r.version));
        fs::rename(temp, r.file);
        Handle lock;
        lockFile(lock, r.file);
        require(hash(readBytes(r.file, maxBytes)) == r.digest);
        r.trusted = automatic(exe, r.file, exe.parent_path() / helper);
        verifyMsi(r.file, r.version);
        if (r.trusted) {
            fs::copy_file(exe.parent_path() / helper, dir / helper);
            require(signer(dir / helper) == signer(exe));
        }
    } catch (...) {
        std::error_code ec;
        for (auto &p : {temp, r.file, dir / helper, dir}) fs::remove(p, ec);
        throw;
    }
}
inline bool due(double now, double previous) {
    return previous <= 0 || previous > now || now - previous >= 86400;
}
inline bool installedHere() {
    auto exe = installed();
    return !exe.empty() && same(exe, executableDirectory() / L"Folio.exe");
}
inline void reveal(const fs::path &file) {
    auto item = ILCreateFromPathW(file.c_str());
    require(item != nullptr);
    auto result = SHOpenFolderAndSelectItems(item, 0, nullptr, 0);
    ILFree(item);
    require(SUCCEEDED(result));
}
} // namespace updates
