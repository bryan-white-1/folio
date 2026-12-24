#pragma once
#include "com.h"
#include "folders.h"
#include <shlguid.h>
#include <set>
#include <thread>

namespace fileops {
struct Clipboard {
    bool opened = false;
    explicit Clipboard(HWND window) {
        for (int i = 0; i < 6; ++i) {
            if (OpenClipboard(window)) { opened = true; break; }
            Sleep(20);
        }
    }
    ~Clipboard() { if (opened) CloseClipboard(); }
    static bool put(UINT format, const void *data, size_t bytes) {
        auto h = GlobalAlloc(GMEM_MOVEABLE, bytes);
        if (!h) return false;
        if (auto p = GlobalLock(h)) {
            memcpy(p, data, bytes);
            GlobalUnlock(h);
            if (SetClipboardData(format, h)) return true;
        }
        GlobalFree(h);
        return false;
    }
};

inline fs::path child(const fs::path &dir, const std::wstring &name) {
    if (name.empty() || name.find_first_of(L"\\/:*?\"<>|") != std::wstring::npos ||
        name.find(L'\0') != std::wstring::npos || name.back() == L'.' || name.back() == L' ')
        throw std::runtime_error("잘못된 파일 이름입니다.");
    return dir / name;
}

// A confirmation applies to this version of a file, never to its replacement.
struct File {
    fs::path path;
    BY_HANDLE_FILE_INFORMATION info{};
    explicit File(fs::path p) : path(std::move(p)) {
        auto &s = path.native();
        if (!path.is_absolute() || s.starts_with(L"\\\\?\\") || s.starts_with(L"\\\\.\\") ||
            path.lexically_normal() != path || child(path.parent_path(), path.filename().native()) != path)
            throw std::runtime_error("일반 파일만 선택하세요.");
        Handle handle(CreateFileW(path.c_str(), FILE_READ_ATTRIBUTES,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING,
            FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS, nullptr));
        if (handle == INVALID_HANDLE_VALUE || GetFileType(handle) != FILE_TYPE_DISK ||
            !GetFileInformationByHandle(handle, &info) ||
            info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT))
            throw std::runtime_error("접근 가능한 일반 파일만 선택하세요.");
    }
    void verify() const {
        auto now = File(path).info;
        if (info.dwVolumeSerialNumber != now.dwVolumeSerialNumber || info.nFileIndexLow != now.nFileIndexLow ||
            info.nFileIndexHigh != now.nFileIndexHigh || CompareFileTime(&info.ftLastWriteTime, &now.ftLastWriteTime) ||
            info.nFileSizeHigh != now.nFileSizeHigh || info.nFileSizeLow != now.nFileSizeLow)
            throw std::runtime_error("파일이 변경되었습니다. 다시 선택하세요.");
    }
};

inline std::vector<char> dropData(const std::vector<File> &files) {
    DROPFILES header{};
    header.pFiles = sizeof(header);
    header.fWide = TRUE;
    std::wstring paths;
    for (auto &file : files) { paths += file.path.native(); paths += L'\0'; }
    size_t bytes = (paths.size() + 1) * sizeof(wchar_t);
    std::vector<char> data(sizeof(header) + bytes);
    memcpy(data.data(), &header, sizeof(header));
    memcpy(data.data() + sizeof(header), paths.c_str(), bytes);
    return data;
}
inline void copy(HWND window, const std::vector<File> &files) {
    auto data = dropData(files);
    DWORD effect = DROPEFFECT_COPY;
    Clipboard clip(window);
    if (!clip.opened || !EmptyClipboard() || !clip.put(CF_HDROP, data.data(), data.size()) ||
        !clip.put(RegisterClipboardFormatW(CFSTR_PREFERREDDROPEFFECT), &effect, sizeof(effect)))
        throw std::runtime_error("클립보드를 사용할 수 없습니다");
}
inline std::vector<fs::path> paste(HWND window) {
    Clipboard clip(window);
    if (!clip.opened) throw std::runtime_error("클립보드를 사용할 수 없습니다");
    if (auto h = GetClipboardData(RegisterClipboardFormatW(CFSTR_PREFERREDDROPEFFECT))) {
        DWORD effect = 0;
        if (GlobalSize(h) >= sizeof(effect)) {
            if (auto data = GlobalLock(h)) { memcpy(&effect, data, sizeof(effect)); GlobalUnlock(h); }
        }
        if (!(effect & DROPEFFECT_COPY) || (effect & DROPEFFECT_MOVE))
            throw std::runtime_error("파일 이동은 탐색기에서 하세요. 복사하려면 Ctrl+C를 사용하세요.");
    }
    auto drop = static_cast<HDROP>(GetClipboardData(CF_HDROP));
    UINT count = drop ? DragQueryFileW(drop, 0xffffffff, nullptr, 0) : 0;
    if (!count || count > 5000) throw std::runtime_error("파일을 1~5,000개 복사한 후 붙여넣으세요.");
    std::vector<fs::path> result;
    for (UINT i = 0; i < count; ++i) {
        auto n = DragQueryFileW(drop, i, nullptr, 0);
        if (!n || n > 32767) throw std::runtime_error("잘못된 파일 이름입니다.");
        std::wstring path(n, L'\0');
        if (DragQueryFileW(drop, i, path.data(), n + 1) != n) throw std::runtime_error("잘못된 파일 이름입니다.");
        result.emplace_back(path);
    }
    return result;
}

inline void explore(const fs::path &path, bool selectFile) {
    PIDLIST_ABSOLUTE pidl = nullptr;
    hrcheck(SHParseDisplayName(path.c_str(), nullptr, &pidl, 0, nullptr), "폴더를 열 수 없습니다.");
    std::unique_ptr<ITEMIDLIST, decltype(&CoTaskMemFree)> holder(pidl, CoTaskMemFree);
    if (selectFile) {
        hrcheck(SHOpenFolderAndSelectItems(pidl, 0, nullptr, 0), "폴더를 열 수 없습니다.");
        return;
    }
    SHELLEXECUTEINFOW open{sizeof(open)};
    open.fMask = SEE_MASK_IDLIST | SEE_MASK_FLAG_NO_UI;
    open.lpVerb = L"open";
    open.lpIDList = pidl;
    open.nShow = SW_SHOWNORMAL;
    check(ShellExecuteExW(&open), "폴더를 열 수 없습니다.");
}

// RecycleItem has a distinct contract from RemoveItem. Never fall back to deletion.
inline void recycle(const fs::path &path) {
    constexpr auto error = "휴지통으로 이동할 수 없습니다.";
    if (GetDriveTypeW(path.root_path().c_str()) != DRIVE_FIXED) throw std::runtime_error(error);
    Com<IShellItem> item, parent, bin, restored;
    Com<ITransferSource> source;
    hrcheck(SHCreateItemFromParsingName(path.c_str(), nullptr, IID_PPV_ARGS(item.put())), error);
    hrcheck(item->GetParent(parent.put()), error);
    hrcheck(parent->BindToHandler(nullptr, BHID_Transfer, IID_PPV_ARGS(source.put())), error);
    hrcheck(SHGetKnownFolderItem(FOLDERID_RecycleBinFolder, KF_FLAG_DEFAULT, nullptr, IID_PPV_ARGS(bin.put())), error);
    hrcheck(source->RecycleItem(item.get(), bin.get(), TSF_DELETE_RECYCLE_IF_POSSIBLE, restored.put()), error);
    if (!restored) throw std::runtime_error(error);
}

inline fs::path copyNew(const fs::path &source, const fs::path &dir, bool skip) {
    auto dest = dir / source.filename();
    for (int n = 2; n <= 10002; ++n) {
        if (CopyFileW(source.c_str(), dest.c_str(), TRUE)) return dest;
        auto error = GetLastError();
        if (error != ERROR_FILE_EXISTS && error != ERROR_ALREADY_EXISTS)
            throw std::runtime_error(tr("파일 복사 실패") + " (" + std::to_string(error) + ")");
        if (skip) return {};
        dest = dir / (source.stem().wstring() + L" (" + std::to_wstring(n) + L")" + source.extension().wstring());
    }
    throw std::runtime_error("파일 복사 실패");
}
} // namespace fileops
