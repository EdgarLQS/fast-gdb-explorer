#pragma once
#include "process.hpp"
#include <nlohmann/json.hpp>
#define NFD_THROWS_EXCEPTIONS
#include <filesystem>
#include <fstream>
#include <future>
#include <nfd.hpp>
#ifdef __APPLE__
#include <mach-o/dyld.h>
#endif

namespace explorer {
using Json = nlohmann::json;
namespace fs = std::filesystem;

inline std::string runner_path() {
#ifdef _WIN32
    std::wstring path(32768, 0);
    auto size = GetModuleFileNameW(nullptr, path.data(), static_cast<DWORD>(path.size()));
    if (!size || size >= path.size())
        throw std::runtime_error("Cannot locate application");
    path.resize(size);
    return (fs::path(path).parent_path() / "explorer-runner.exe").u8string();
#elif defined(__APPLE__)
    uint32_t size = 0;
    _NSGetExecutablePath(nullptr, &size);
    std::string path(size, 0);
    if (_NSGetExecutablePath(path.data(), &size) != 0)
        throw std::runtime_error("Cannot locate application");
    return (fs::canonical(path.c_str()).parent_path() / "explorer-runner").u8string();
#else
    return (fs::canonical("/proc/self/exe").parent_path() / "explorer-runner").u8string();
#endif
}

inline std::string error_json(const std::exception &e) {
    return Json{{"error", e.what()}}.dump(-1, ' ', false, Json::error_handler_t::replace);
}

struct Bridge {
    NFD::Guard dialogs;
    std::string path;
    std::future<void> task;

    void bind(webview::webview &window) {
        window.bind("chooseGdb", [this](const std::string &) -> std::string {
            NFD::UniquePathU8 selected;
            auto result = NFD::PickFolder(selected);
            if (result == NFD_CANCEL)
                return "null";
            if (result == NFD_ERROR)
                return Json{{"error", NFD::GetError()}}.dump();
            path = selected.get();
            return Json(path).dump();
        });
        window.bind("saveReport", [](const std::string &args) -> std::string {
            try {
                auto report = Json::parse(args).at(0);
                NFD::UniquePathU8 selected;
                nfdu8filteritem_t filter = {"JSON", "json"};
                auto result = NFD::SaveDialog(selected, &filter, 1, nullptr, "benchmark.json");
                if (result == NFD_CANCEL)
                    return "null";
                if (result == NFD_ERROR)
                    throw std::runtime_error(NFD::GetError());
                auto target = fs::u8path(selected.get());
                if (target.extension() != ".json")
                    throw std::runtime_error("请选择 .json 文件");
                for (auto &part : target) {
                    auto ext = part.extension().u8string();
                    for (auto &c : ext)
                        c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
                    if (ext == ".gdb")
                        throw std::runtime_error("请保存到数据库以外");
                }
                std::ofstream file;
                file.exceptions(std::ios::badbit | std::ios::failbit);
                file.open(target);
                file << report.dump(2);
                file.close();
                return "true";
            } catch (const std::exception &e) {
                return error_json(e);
            }
        });
        window.bind(
            "runExplorer",
            [this, &window](std::string id, std::string args, void *) {
                try {
                    if (path.empty())
                        throw std::runtime_error("请选择数据库");
                    if (task.valid())
                        task.get();
                    auto req = Json::parse(args).at(0);
                    req["path"] = path;
                    task = std::async(std::launch::async, [&window, id, req = std::move(req)] {
                        try {
                            auto output = run(runner_path(), req.dump() + "\n");
                            window.resolve(id, 0, Json::parse(output).dump());
                        } catch (const std::exception &e) {
                            window.resolve(id, 0, error_json(e));
                        }
                    });
                } catch (const std::exception &e) {
                    window.resolve(id, 0, error_json(e));
                }
            },
            nullptr);
    }
};
} // namespace explorer
