#pragma once
// One binary transaction per user-selected Word destination. Staged bytes are
// discarded on cancellation, a failed write or shutdown.
struct WordExport {
    fs::path target, source, temporary;
    std::string id = guid(), document;
    Handle output;
    uint64_t written = 0;
    ULONGLONG touched = GetTickCount64();
    struct Stamp {
        DWORD volume, indexHigh, indexLow, sizeHigh, sizeLow, timeHigh, timeLow;
        bool operator==(const Stamp &) const = default;
    };
    static std::optional<Stamp> stamp(const fs::path &path) {
        Handle h(CreateFileW(path.c_str(), FILE_READ_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                             nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr));
        if (h.h == INVALID_HANDLE_VALUE && GetLastError() == ERROR_FILE_NOT_FOUND) return {};
        check(h.h != INVALID_HANDLE_VALUE, "파일을 열지 못했습니다");
        BY_HANDLE_FILE_INFORMATION i{};
        check(GetFileInformationByHandle(h, &i), "파일 크기 확인 실패");
        return Stamp{i.dwVolumeSerialNumber, i.nFileIndexHigh, i.nFileIndexLow, i.nFileSizeHigh,
                     i.nFileSizeLow, i.ftLastWriteTime.dwHighDateTime, i.ftLastWriteTime.dwLowDateTime};
    }
    std::optional<Stamp> expected;
    WordExport(fs::path path, fs::path imageSource, std::string doc)
        : target(std::move(path)), source(std::move(imageSource)), document(std::move(doc)), expected(stamp(target)) {
        temporary = target; temporary += L"." + wide(id) + L".tmp";
        output.h = CreateFileW(temporary.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr);
        check(output.h != INVALID_HANDLE_VALUE, "파일 생성 실패");
    }
    ~WordExport() {
        output.close();
        if (!temporary.empty()) { std::error_code ec; fs::remove(temporary, ec); }
    }
    void append(double offset, const std::string &encoded) {
        if (offset != double(written) || encoded.empty() || encoded.size() > 512 * 1024)
            throw std::runtime_error("Word 문서 전송 오류");
        auto data = base64(encoded);
        if (!written && !data.starts_with("PK\x03\x04")) throw std::runtime_error("Word 문서 전송 오류");
        DWORD count;
        check(WriteFile(output, data.data(), DWORD(data.size()), &count, nullptr) && count == data.size(), "파일 쓰기 실패");
        written += count;
    }
    void commit(double size) {
        if (!written || size != double(written)) throw std::runtime_error("Word 문서 전송 오류");
        check(FlushFileBuffers(output), "디스크 기록 실패");
        output.close();
        if (stamp(target) != expected) throw std::runtime_error("저장 직전에 파일이 변경되었습니다");
        if (expected) check(ReplaceFileW(target.c_str(), temporary.c_str(), nullptr, 0, nullptr, nullptr), "파일 교체 실패");
        else check(MoveFileExW(temporary.c_str(), target.c_str(), MOVEFILE_WRITE_THROUGH), "파일 저장 실패");
        temporary.clear();
    }
};
