#pragma once
#include "process.hpp"
#include <nlohmann/json.hpp>
#define NFD_THROWS_EXCEPTIONS
#include "drop.hpp"
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <future>
#include <nfd.hpp>
#include <set>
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
    std::set<std::string> allowed;
    fs::path settings() {
#ifdef _WIN32
        const auto *root = _wgetenv(L"LOCALAPPDATA");
        if (!root)
            throw std::runtime_error("Missing LOCALAPPDATA");
        auto folder = fs::path(root);
#else
        const auto *root = std::getenv("HOME");
        if (!root)
            throw std::runtime_error("Missing HOME");
        auto folder = fs::path(root) / "Library/Application Support";
#endif
        return folder / "fast-gdb-explorer" / "workspace.json";
    }
    void remember(const Json &state) {
        for (const auto *key : {"recent", "open"})
            if (state.contains(key) && state[key].is_array())
                for (const auto &entry : state[key])
                    if (entry.is_string())
                        allowed.insert(entry.get<std::string>());
    }

    std::future<void> task;

    void bind(webview::webview &window) {
#if defined(__APPLE__) || defined(_WIN32)
        register_drop(
            window.browser_controller().value(), [this, &window](std::vector<std::string> paths) {
                allowed.insert(paths.begin(), paths.end());
                window.dispatch([&window, paths = std::move(paths)] {
                    window.eval("window.openDropped(" + Json(paths).dump(-1, ' ', true) + ")");
                });
            });
#endif
        window.bind("workspaceState", [this](const std::string &args) -> std::string {
            try {
                auto params = Json::parse(args);
                auto file = settings();
                if (params.empty()) {
                    std::ifstream in(file);
                    if (!in)
                        return "{}";
                    auto state = Json::parse(in);
                    remember(state);
                    return state.dump();
                }
                auto state = params.at(0);
                for (auto key : {"open", "recent"})
                    for (const auto &entry : state.at(key))
                        if (!allowed.count(entry.get<std::string>()))
                            throw std::runtime_error("未知数据库");
                fs::create_directories(file.parent_path());
                auto temp = file;
                temp += ".tmp";
                std::ofstream out;
                out.exceptions(std::ios::failbit | std::ios::badbit);
                out.open(temp);
                out << state.dump();
                out.close();
                fs::rename(temp, file);
                return "true";
            } catch (const std::exception &e) {
                return error_json(e);
            }
        });
        window.bind("chooseGdb", [this](const std::string &) -> std::string {
            NFD::UniquePathU8 selected;
            auto result = NFD::PickFolder(selected);
            if (result == NFD_CANCEL)
                return "null";
            if (result == NFD_ERROR)
                return Json{{"error", NFD::GetError()}}.dump();
            std::string path = selected.get();
            allowed.insert(path);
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
                for (const auto &part : target) {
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
                    auto req = Json::parse(args).at(0);
                    if (!allowed.count(req.at("path").get<std::string>()))
                        throw std::runtime_error("请选择数据库");
                    if (task.valid())
                        task.get();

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
