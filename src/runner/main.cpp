#include "api.hpp"
#include <iostream>

Json execute(const Json &req) {
    const auto path = fs::u8path(req.at("path").get<std::string>());
    auto extension = path.extension().string();
    for (auto &c : extension)
        c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    if (extension != ".gdb" || !fs::is_directory(path))
        throw std::runtime_error("请选择本地 .gdb 文件夹");
    fg::OpenOptions options;
    options.backend = fg::BackendPreference::FastOnly;
    auto db = unwrap(fg::Dataset::open(path.u8string(), options));
    const auto action = req.at("action").get<std::string>();
    if (action == "catalog")
        return catalog(db, path);
    if (action == "inventory")
        return inventory(db, path);
    const auto key = req.at("layer").get<std::string>();
    auto layer = unwrap(db.open_layer_by_path(key));
    if (action == "schema")
        return schema(layer);
    fg::Query query;
    query.include_geometry = false;
    query.attribute_filter = req.value("where", "");
    if (req.contains("bbox")) {
        const auto &b = req.at("bbox");
        if (!b.is_array() || b.size() != 4 || b[0] > b[2] || b[1] > b[3])
            throw std::runtime_error("范围应为 xmin,ymin,xmax,ymax");
        query.spatial_filter = fg::Envelope{b[0], b[1], b[2], b[3]};
    }
    if (action == "preview") {
        query.offset = req.value("offset", uint64_t(0));
        return preview(layer, query, req.value("size", size_t(100)));
    }
    if (action == "benchmark")
        return benchmark(req, layer, query);
    throw std::runtime_error("Unknown action");
}

#ifdef WITH_GDAL
#include <cpl_conv.h>
#include <ogr_srs_api.h>
#endif
int main(int argc, char **argv) {
#ifdef WITH_GDAL
    auto share = fs::absolute(fs::u8path(argv[0])).parent_path();
#ifdef __APPLE__
    share = share.parent_path() / "Resources";
#endif
    share /= "share";
    if (fs::exists(share / "proj/proj.db")) {
        const auto proj = (share / "proj").u8string();
        const char *paths[] = {proj.c_str(), nullptr};
        OSRSetPROJSearchPaths(paths);
        CPLSetConfigOption("GDAL_DATA", (share / "gdal").u8string().c_str());
    }
#endif
    Json response;
    try {
        std::string line;
        std::getline(std::cin, line);
        response = execute(Json::parse(line));
    } catch (const std::exception &e) {
        response = {{"error", e.what()}};
    }
    std::cout << response.dump(-1, ' ', false, Json::error_handler_t::replace) << '\n';
}
