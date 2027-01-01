#pragma once
#include "platform.h"
#include <array>
#include <msiquery.h>
#include <softpub.h>
#include <wintrust.h>

namespace updates {
inline constexpr size_t maxBytes = 64 * 1024 * 1024;
inline constexpr auto invalid = "업데이트 파일을 검증할 수 없습니다.";
inline constexpr auto failed = "업데이트를 확인할 수 없습니다.";
inline constexpr auto helper = L"Folio.Update.exe";

inline void require(bool ok, const char *message = invalid) {
    if (!ok) throw std::runtime_error(message);
}
using Version = std::array<unsigned, 3>;
inline Version parseVersion(std::string_view s) {
    Version v{};
    for (size_t i = 0; i < v.size(); ++i) {
        auto end = s.find('.');
        require((end == s.npos) == (i == 2));
        auto part = s.substr(0, end);
        require(!part.empty() && (part.size() == 1 || part.front() != '0'));
        auto last = part.data() + part.size();
        auto [ptr, ec] = std::from_chars(part.data(), last, v[i]);
        require(ec == std::errc{} && ptr == last && v[i] <= (i == 2 ? 65535 : 255));
        if (end != s.npos) s.remove_prefix(end + 1);
    }
    return v;
}
inline std::string productVersion(const fs::path &exe) {
    DWORD ignored = 0;
    std::vector<BYTE> data(GetFileVersionInfoSizeW(exe.c_str(), &ignored));
    require(!data.empty() && GetFileVersionInfoW(exe.c_str(), 0, DWORD(data.size()), data.data()));
    VS_FIXEDFILEINFO *info = nullptr;
    UINT size = 0;
    require(VerQueryValueW(data.data(), L"\\", reinterpret_cast<void **>(&info), &size) && size >= sizeof(*info));
    return std::to_string(HIWORD(info->dwProductVersionMS)) + "." + std::to_string(LOWORD(info->dwProductVersionMS))
           + "." + std::to_string(HIWORD(info->dwProductVersionLS));
}
inline fs::path installed() {
    wchar_t path[32768]{};
    DWORD size = sizeof(path);
    if (RegGetValueW(HKEY_CURRENT_USER, L"Software\\Folio\\MSI", L"InstallLocation", RRF_RT_REG_SZ,
                     nullptr, path, &size) != ERROR_SUCCESS || !*path) return {};
    return fs::path(path) / L"Folio.exe";
}
inline std::string filename(const std::string &version) {
    parseVersion(version);
    return "Folio-Setup-" + version + "-win-x64-online.msi";
}
inline void verifyMsi(const fs::path &file, const std::string &version) {
    PMSIHANDLE db;
    require(MsiOpenDatabaseW(file.c_str(), MSIDBOPEN_READONLY, &db) == ERROR_SUCCESS);
    auto property = [&](const wchar_t *key) {
        PMSIHANDLE view, record;
        auto sql = std::wstring(L"SELECT `Value` FROM `Property` WHERE `Property`='") + key + L"'";
        require(MsiDatabaseOpenViewW(db, sql.c_str(), &view) == ERROR_SUCCESS &&
                MsiViewExecute(view, 0) == ERROR_SUCCESS && MsiViewFetch(view, &record) == ERROR_SUCCESS);
        wchar_t value[128]{};
        DWORD length = 128;
        require(MsiRecordGetStringW(record, 1, value, &length) == ERROR_SUCCESS);
        return std::wstring(value);
    };
    require(property(L"ProductName") == L"Folio" && property(L"ProductVersion") == wide(version) &&
            upper(property(L"UpgradeCode")) == L"{0D4513A8-8287-40A2-ABCD-3DDB0C3DCD73}");
}

// The certificate must come from the signature Windows actually verified.
inline std::string signer(const fs::path &file) {
    WINTRUST_FILE_INFO input{sizeof(input)};
    input.pcwszFilePath = file.c_str();
    WINTRUST_DATA trust{};
    trust.cbStruct = sizeof(trust);
    trust.dwUIChoice = WTD_UI_NONE;
    trust.fdwRevocationChecks = WTD_REVOKE_WHOLECHAIN;
    trust.dwUnionChoice = WTD_CHOICE_FILE;
    trust.pFile = &input;
    trust.dwStateAction = WTD_STATEACTION_VERIFY;
    trust.dwProvFlags = WTD_REVOCATION_CHECK_CHAIN_EXCLUDE_ROOT;
    GUID action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    auto result = WinVerifyTrust(nullptr, &action, &trust);
    std::string digest;
    if (result == ERROR_SUCCESS) {
        auto provider = WTHelperProvDataFromStateData(trust.hWVTStateData);
        auto chain = provider ? WTHelperGetProvSignerFromChain(provider, 0, FALSE, 0) : nullptr;
        if (chain && chain->csCertChain && chain->pasCertChain[0].pCert) {
            auto cert = chain->pasCertChain[0].pCert;
            digest = hash(std::string(reinterpret_cast<const char *>(cert->pbCertEncoded), cert->cbCertEncoded));
        }
    }
    trust.dwStateAction = WTD_STATEACTION_CLOSE;
    WinVerifyTrust(nullptr, &action, &trust);
    require(result == TRUST_E_NOSIGNATURE || (result == ERROR_SUCCESS && !digest.empty()));
    return digest;
}
inline bool automatic(const fs::path &exe, const fs::path &msi, const fs::path &runner) {
    auto publisher = signer(exe);
    auto package = signer(msi);
    if (publisher.empty()) return false; // First signed release needs manual installation.
    require(publisher == package && publisher == signer(runner));
    return true;
}
inline void lockFile(Handle &lock, const fs::path &file) {
    lock.h = CreateFileW(file.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING,
                         FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
    BY_HANDLE_FILE_INFORMATION info{};
    require(GetFileInformationByHandle(lock, &info) && !(info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT));
}
inline void launch(const fs::path &exe, std::wstring args, PROCESS_INFORMATION &pi) {
    STARTUPINFOW si{sizeof(si)};
    auto cmd = L"\"" + exe.wstring() + L"\" " + args;
    check(CreateProcessW(exe.c_str(), cmd.data(), nullptr, nullptr, FALSE, 0, nullptr,
                         exe.parent_path().c_str(), &si, &pi), "업데이트를 시작하지 못했습니다.");
    CloseHandle(pi.hThread);
}
inline constexpr auto mutexName = L"Local\\Folio.MarkdownEditor.Updating";
} // namespace updates
