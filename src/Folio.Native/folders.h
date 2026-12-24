#pragma once
#include "platform.h"

inline fs::path folderPath(const fs::path &path) {
    auto p = full(path);
    return !p.has_filename() && p != p.root_path() ? p.parent_path() : p;
}

// Compare full components, so "work" and "work-old" remain independent.
inline bool containsPath(const fs::path &root, const fs::path &path) {
    auto prefix = root.native();
    if (!prefix.ends_with(L"\\")) prefix += L"\\";
    return same(root, path) || (path.native().size() >= prefix.size() &&
        CompareStringOrdinal(prefix.c_str(), int(prefix.size()), path.c_str(), int(prefix.size()), TRUE) == CSTR_EQUAL);
}

inline fs::path checkedFolder(const fs::path &base, const fs::path &dir) {
    if (!containsPath(base, dir)) throw std::runtime_error("프로젝트 폴더 밖은 탐색할 수 없습니다.");
    auto root = folderPath(fs::canonical(base)), resolved = folderPath(fs::canonical(dir));
    if (!containsPath(root, resolved)) throw std::runtime_error("프로젝트 폴더 밖은 탐색할 수 없습니다.");
    for (auto p = dir; !same(p, base); p = p.parent_path()) {
        auto attrs = GetFileAttributesW(p.c_str());
        if (attrs == INVALID_FILE_ATTRIBUTES || p == p.parent_path()) throw std::runtime_error("폴더를 열 수 없습니다.");
        if (attrs & FILE_ATTRIBUTE_REPARSE_POINT) throw std::runtime_error("연결 폴더는 순환 탐색 방지를 위해 펼치지 않습니다.");
    }
    return resolved;
}

inline bool excludedFolder(const fs::path &p) {
    auto name = upper(p.filename().wstring());
    return name == L".GIT" || name == L"NODE_MODULES" || name == L"DIST" ||
           name == L"BUILD" || name == L".TOOLS" || name == L"BIN" || name == L"OBJ";
}

inline fs::path workingFolder(const fs::path &root, const fs::path &dir) {
    if (!dir.is_absolute() || dir.native().find(L'\0') != std::wstring::npos)
        throw std::runtime_error("폴더를 열 수 없습니다.");
    auto path = folderPath(dir);
    auto resolved = checkedFolder(root, path);
    if (!fs::is_directory(resolved) || !same(path, resolved) ||
        (GetFileAttributesW(root.c_str()) & FILE_ATTRIBUTE_REPARSE_POINT))
        throw std::runtime_error("폴더를 열 수 없습니다.");
    for (auto p = path; !same(p, root); p = p.parent_path())
        if (excludedFolder(p) || p == p.parent_path()) throw std::runtime_error("폴더를 열 수 없습니다.");
    return path;
}

struct FolderRegistry {
    struct Root {
        std::string id;
        fs::path path;
        bool favorite;
    };
    std::vector<Root> roots;
    static fs::path file() { return dataDirectory() / L"workspace.json"; }
    static constexpr size_t limit = 1024 * 1024;

    const Root *containing(const fs::path &path) const {
        for (auto &r : roots) if (containsPath(r.path, path)) return &r;
        return nullptr;
    }
    fs::path saveFolder(const std::string &selection) const {
        try {
            fs::path dir(wide(selection));
            if (!dir.is_absolute()) return {};
            dir = folderPath(dir);
            if (auto root = containing(dir)) {
                auto resolved = checkedFolder(root->path, dir);
                // A missing or unreadable folder should not prevent opening the save dialog.
                if (fs::is_directory(resolved)) {
                    fs::directory_iterator probe(resolved);
                    return resolved;
                }
            }
        } catch (const std::exception &) {}
        return {};
    }
    bool overlaps(const fs::path &path) const {
        for (auto &r : roots) if (containsPath(path, r.path) || containsPath(r.path, path)) return true;
        return false;
    }
    auto find(const std::string &id) {
        return std::find_if(roots.begin(), roots.end(), [&](auto &r) { return r.id == id; });
    }
    Json entries() const {
        Json::Array result;
        for (auto &r : roots)
            result.push_back(Json::object({{"id", r.id}, {"path", utf8(r.path.wstring())}, {"favorite", r.favorite}}));
        return result;
    }
    void save() const {
        auto bytes = Json::object({{"version", 1}, {"roots", entries()}}).dump();
        check(bytes.size() <= limit, "등록 폴더 목록이 너무 큽니다.");
        atomicWrite(file(), bytes);
    }
    static FolderRegistry load() {
        FolderRegistry result;
        try {
            if (!fs::exists(file())) return result;
            auto data = Json::parse(readBytes(file(), limit));
            if (data["version"].num() != 1) return result;
            // Disconnected drives must not stall startup or lose their registration.
            for (auto &item : data["roots"].array()) {
                auto id = item["id"].str();
                fs::path path(wide(item["path"].str()));
                if (!path.is_absolute() || path.native().find(L'\0') != std::wstring::npos ||
                    id.size() != 32 || id.find_first_not_of("0123456789abcdefABCDEF") != std::string::npos ||
                    result.find(id) != result.roots.end()) continue;
                path = folderPath(path);
                if (!result.overlaps(path)) result.roots.push_back({id, path, item["favorite"].boolean()});
            }
        } catch (const std::exception &e) { logError(e.what()); }
        return result;
    }
};
