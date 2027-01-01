#include "../../src/Folio.Native/platform.h"
#include "../../src/Folio.Native/folders.h"
#include "../../src/Folio.Native/file-operations.h"
#include "../../src/Folio.Native/word-export.h"
#include "../../src/Folio.Native/updates.h"
#include <iostream>
void require(bool value, const char *message) {
  if (!value)
    throw std::runtime_error(message);
}
template <class F> void rejects(F f) {
  bool failed = false;
  try {
    f();
  } catch (...) {
    failed = true;
  }
  require(failed, "Expected rejection");
}
int main() {
  CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  fs::path root =
      fs::temp_directory_path() / wide("folio-native-test-" + guid());
  try {
    fs::create_directories(root);
    SetEnvironmentVariableW(L"FOLIO_DATA_DIRECTORY", root.c_str());
    require(updates::parseVersion("0.2.10") > updates::parseVersion("0.2.9"), "Numeric versions");
    for (auto v : {"0.2", "0.2.19.0", "0.2.1-beta", "0.2.01", "0.2.65536", "../0.2.21"})
      rejects([&] { updates::parseVersion(v); });
    require(!updates::due(86400, 1) && updates::due(86401, 1) && updates::due(1, 100), "Daily check");
    auto prefsUpdate = defaults();
    require(prefsUpdate["CheckUpdates"].boolean(), "Update checks default on");
    prefsUpdate["CheckUpdates"] = false;
    savePreferences(prefsUpdate);
    require(!loadPreferences()["CheckUpdates"].boolean(true), "Update preference persists");
    updates::Release next{"0.2.20"};
    auto asset = Json::object({{"name", updates::filename(next.version)}, {"state", "uploaded"},
                               {"browser_download_url", next.download()}, {"size", 5},
                               {"digest", "sha256:" + hash("valid")}});
    auto fixture = Json::object({{"tag_name", "v0.2.20"}, {"draft", false}, {"prerelease", false},
                                 {"assets", Json::Array{asset}}});
    auto release = updates::parseRelease(fixture, "0.2.19");
    require(release.size == 5 && release.digest == hash("valid"), "Official release");
    for (auto v : {"0.2.20", "0.2.21"})
      require(updates::parseRelease(fixture, v).version.empty(), "No downgrade or reinstall");
    for (auto field : {"draft", "prerelease"}) {
      auto changed = fixture; changed[field] = true;
      rejects([&] { updates::parseRelease(changed, "0.2.19"); });
    }
    for (auto field : {"name", "browser_download_url", "state", "size", "digest"}) {
      auto changed = asset; changed[field] = "unknown";
      fixture["assets"] = Json::Array{changed};
      rejects([&] { updates::parseRelease(fixture, "0.2.19"); });
    }
    fixture["assets"] = Json::Array{};
    rejects([&] { updates::parseRelease(fixture, "0.2.19"); });
    rejects([&] { updates::stage(release, "wrong", {}); });
    rejects([&] { updates::stage(release, "valid", root / L"Updates"); });
    rejects([&] { updates::verifyMsi(root / L"settings.json", "0.2.20"); });
    require(fs::is_empty(root / "Updates"), "Reject non-MSI and clean staging");
    std::cout << "PASS update schedule, version, release source, digest and invalid MSI rejection\n";
    FolderRegistry folders;
    auto work = root / L"Work";
    folders.roots.push_back({guid(), work, true});
    require(folders.overlaps(root / L"work" / L"docs"), "Nested registration");
    require(folders.overlaps(root), "Parent registration");
    require(folders.overlaps(folderPath(root / L"WORK\\")), "Duplicate path");
    require(!folders.overlaps(root / L"Work-old"), "Sibling prefix");
    folders.save();
    require(FolderRegistry::load().entries().dump() == folders.entries().dump(), "Offline folder and favorite restore");
    auto notes = work / L"문서";
    fs::create_directories(notes);
    {
      auto src = root / L"기획 자료.zip";
      std::string payload("data\0binary", 11);
      atomicWrite(src, payload);
      auto dest = fileops::copyNew(src, workingFolder(work, notes), false);
      auto file = fileops::File(dest);
      require(fileops::copyNew(src, notes, true).empty(), "Skip duplicate");
      auto second = fileops::copyNew(dest, notes, false);
      require(second.filename() == L"기획 자료 (2).zip" && readBytes(second, 100) == payload, "Keep both");
      auto data = fileops::dropData({file, fileops::File(second)});
      auto header = reinterpret_cast<const DROPFILES *>(data.data());
      auto paths = reinterpret_cast<const wchar_t *>(data.data() + header->pFiles);
      require(header->fWide && fs::path(paths) == dest, "Unicode file drop");
      paths += wcslen(paths) + 1;
      require(fs::path(paths) == second && paths[wcslen(paths) + 1] == 0, "Multiple files and final terminator");
      atomicWrite(dest, "changed");
      rejects([&] { file.verify(); });
      rejects([&] { fileops::File folder(notes); });
      rejects([&] { fileops::child(notes, L"..\\escape"); });
      rejects([&] { fileops::child(notes, L"file.txt:stream"); });
      rejects([&] { workingFolder(work, root); });
      fs::create_directories(work / L".git" / L"sub");
      rejects([&] { workingFolder(work, work / L".git" / L"sub"); });
      fs::remove(second);
      fs::remove(dest);
      fs::remove(src);
    }
    require(same(folders.saveFolder(utf8(work.wstring())), work), "Save in registered root");
    require(same(folders.saveFolder(utf8(notes.wstring())), notes), "Save in selected subfolder");
    require(folders.saveFolder("").empty() && folders.saveFolder(utf8(root.wstring())).empty(), "No selection or outside registry");
    require(folders.saveFolder(utf8((work / L".." / L"Work-old").wstring())).empty(), "No sibling traversal");
    fs::remove(notes);
    require(folders.saveFolder(utf8(notes.wstring())).empty(), "Deleted selection falls back");
    auto j = Json::parse("{\"한글\":\"\\ud83d\\ude00\\n\\\"\",\"n\":1.5e2,"
                         "\"a\":[true,null,false]}");
    require(j["n"].num() == 150, "JSON number");
    require(Json::parse(j.dump())["한글"].str() == "😀\n\"",
            "JSON Unicode roundtrip");
    for (auto s : {"{\"a\":1,\"a\":2}", "[1,]", "01", "1e", "\"\\ud800\"",
                   "\"\\udc00\"", "true false", "1e9999"})
      rejects([&] { Json::parse(s); });
    auto file = root / L"한글 공백.md";
    std::string original = "\xef\xbb\xbf# 한글\r\n본문\n끝\r";
    writeNew(file, original);
    auto doc = openDocument(file);
    require(doc.bom && doc.newline == "\r\n", "Encoding detection");
    saveDocument(file, doc.text, doc.newline, doc.bom, doc.fingerprint, true);
    require(readBytes(file) == original, "Untouched mixed newline bytes");
    auto wordPath = root / L"보고서.docx";
    {
      WordExport job(wordPath, file, "doc1");
      job.append(0, "UEsDBA==");
      rejects([&] { job.append(0, "YQ=="); });
      rejects([&] { job.commit(5); });
      job.append(4, "YQ==");
      job.commit(5);
    }
    require(readBytes(wordPath) == std::string("PK\x03\x04") + "a", "Binary chunks retain order");
    fs::path staged;
    {
      WordExport job(wordPath, file, "doc1");
      staged = job.temporary;
      job.append(0, "UEsDBA==");
      atomicWrite(wordPath, "external change");
      rejects([&] { job.commit(4); });
    }
    require(!fs::exists(staged) && readBytes(wordPath) == "external change", "Word conflict cleans up staging");
    saveDocument(file, "# 수정\n본문\n", doc.newline, doc.bom,
                 fingerprint(file));
    require(readBytes(file) == "\xef\xbb\xbf# 수정\r\n본문\r\n",
            "Edited newline and BOM");
    auto before = readBytes(file);
    rejects([&] { saveDocument(file, "lost", "\n", false, "stale"); });
    require(readBytes(file) == before, "Conflict preserves disk");
    auto bad = root / L"invalid.md";
    writeNew(bad, std::string("\xc0\xaf", 2));
    rejects([&] { openDocument(bad); });
    auto nul = root / L"nul.md";
    writeNew(nul, std::string("a\0b", 3));
    rejects([&] { openDocument(nul); });
    auto p = Json::parse("{\"BodyLineHeight\":9,\"OutlineLineHeight\":0,"
                         "\"DocumentAlignment\":\"wrong\",\"RecentFiles\":[]}");
    normalizePreferences(p);
    require(p["BodyLineHeight"].num() == 3 &&
                p["OutlineLineHeight"].num() == 1 &&
                p["DocumentAlignment"].str() == "center",
            "Legacy settings normalization");
    require(p["Language"].str() == defaultLanguage(),
            "Legacy settings inherit installation or OS language");
    require(p["FontFamily"].str() == "Malgun Gothic", "Missing font uses default");
    require(defaults()["BodyFontSize"].num() == 14, "New profiles use 14px body text");
    require(p["UiFontSize"].num() == 13 && p["BodyFontSize"].num() == 14 &&
            p["WorkspaceZoom"].num() == 100, "Existing profiles inherit typography defaults");
    p["BodyFontSize"] = 15;
    normalizePreferences(p);
    require(p["BodyFontSize"].num() == 15, "Preserve an explicitly saved 15px setting");
    p["UiFontSize"] = 99;
    p["BodyFontSize"] = 1;
    p["WorkspaceZoom"] = 999;
    normalizePreferences(p);
    require(p["UiFontSize"].num() == 16 && p["BodyFontSize"].num() == 13 &&
            p["WorkspaceZoom"].num() == 150, "Clamp type and zoom to supported sizes");
    p["FontFamily"] = "bad\"font";
    normalizePreferences(p);
    require(p["FontFamily"].str() == "Malgun Gothic", "Invalid font uses default");
    p["FontFamily"] = "Batang";
    p["Language"] = "invalid";
    normalizePreferences(p);
    require(p["Language"].str() == defaultLanguage(),
            "Invalid language uses the installation or OS default");
    for (auto language : {"ko", "en"}) {
      p["Language"] = language;
      normalizePreferences(p);
      require(p["Language"].str() == language &&
                  p["BodyLineHeight"].num() == 3 &&
                  p["OutlineLineHeight"].num() == 1,
              "Explicit language preserves existing layout settings");
    }
    remember(p, file);
    remember(p, file);
    savePreferences(p);
    auto restored = loadPreferences();
    require(restored["UiFontSize"].num() == 16 && restored["BodyFontSize"].num() == 13 &&
            restored["WorkspaceZoom"].num() == 150, "Restore saved typography");
    require(restored["RecentFiles"].array().size() == 1,
            "Recent deduplication and settings persistence");
    require(restored["Language"].str() == "en",
            "Explicit language persists across preference reload");
    require(restored["FontFamily"].str() == "Batang", "Font preference survives reload");
    rejects([&] { contained(root, "../outside.png"); });
    rejects([&] { contained(root, "%2e%2e/outside.png"); });
    rejects([&] { contained(root, "C:/outside.png"); });
    rejects([&] { contained(root, "assets/a.png%00"); });
    auto png = base64("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4"
                      "2mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=");
    require(defaults()["EmbedImages"].boolean() && p["EmbedImages"].boolean(), "Embedding defaults on for new and upgraded profiles");
    p["EmbedImages"] = false;
    savePreferences(p);
    require(!loadPreferences()["EmbedImages"].boolean(true), "Embedding opt-out persists");
    auto photo = root / L"photo.png", copy = root / L"photo-edited.PNG";
    writeNew(photo, "original");
    rejects([&] { saveImageCopy(photo, photo, png); });
    rejects([&] { saveImageCopy(photo, root / L"wrong.jpg", png); });
    saveImageCopy(photo, copy, png);
    rejects([&] { saveImageCopy(photo, copy, png); });
    require(readBytes(copy) == png && readBytes(photo) == "original", "Edited image requires a new file");
    auto embedded = importImages(root / L"single" / L"document.md", {png}, true).array()[0].str();
    require(embedded.starts_with("data:image/png;base64,") && base64(embedded.substr(22)) == png &&
            !fs::exists(root / L"single"), "Lossless inline import without a sidecar");
    auto large = root / L"limit.txt";
    std::string limit(maxDocumentBytes, 'x');
    auto digest = saveDocument(large, limit, "\n", false, "");
    require(openDocument(large).text == limit && fingerprint(large) == digest, "Open and fingerprint exactly 50 MiB");
    rejects([&] { saveDocument(large, limit, "\n", true, digest); });
    require(fingerprint(large) == digest, "Oversize final bytes preserve saved document");
    auto oversized = root / L"oversize.md";
    writeNew(oversized, limit + "x");
    rejects([&] { openDocument(oversized); });
    auto images = importImages(root / L"draft" / L"document.md", {png});
    auto docs = root / L"draft" / L"sample.md";
    const auto ref = images.array()[0].str();
    std::string prefix = "한글\r\n\n![title](<";
    const int start = int(normalize(prefix).size());
    auto range = Json::object({{"from", start}, {"to", start + int(ref.size())}, {"url", ref}});
    MarkdownImages conversion;
    auto single = conversion.prepare(docs, file, prefix + ref + "> 'title')", Json::Array{range}, true);
    require(single == prefix + embedded + "> 'title')", "Embedding rewrites only the destination in mixed-EOL Markdown");
    auto extractedPath = root / L"assets" / wide(hash(png) + ".png");
    {
      MarkdownImages extraction;
      range["to"] = start + int(embedded.size()); range["url"] = Json();
      auto linked = extraction.prepare(docs, file, single, Json::Array{range}, false);
      require(readBytes(extractedPath) == png && linked == prefix + "assets/" + hash(png) + ".png> 'title')",
              "Extraction retains original PNG, title and angle brackets");
    }
    require(!fs::exists(extractedPath), "Failed or cancelled save cleans up extracted image");
    auto source = contained(root / L"draft", images.array()[0].str());
    require(fs::exists(source), "Image import");
    fs::create_directories(root / L"saved");
    copyImages(root / L"draft" / L"document.md",
               root / L"saved" / L"document.md", images);
    require(readBytes(contained(root / L"saved", images.array()[0].str())) ==
                png,
            "Save-as image copy");
    auto target = contained(root / L"saved", images.array()[0].str());
    atomicWrite(target, "different");
    rejects([&] {
      copyImages(root / L"draft" / L"document.md",
                 root / L"saved" / L"document.md", images);
    });
    require(readBytes(target) == "different",
            "Image collision never overwrites");
    rejects([&] { importImages(root / L"document.md", {"not an image"}); });
    std::cout
        << "PASS JSON, UTF-8, BOM/newlines, conflict-safe save, preferences, "
           "recent files, image containment/import/copy/collision\n";
    // Only this test's fresh, verified temporary directory is eligible for
    // cleanup.
    if (root.parent_path() == fs::temp_directory_path() &&
        root.filename().wstring().starts_with(L"folio-native-test-"))
      fs::remove_all(root);
    return 0;
  } catch (const std::exception &e) {
    std::cerr << e.what() << " (fixtures: " << utf8(root.wstring()) << ")\n";
    return 1;
  }
}
