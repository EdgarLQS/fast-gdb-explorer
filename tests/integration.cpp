#include "process.hpp"
#include <filesystem>
#include <iostream>
#include <nlohmann/json.hpp>

using Json = nlohmann::json;

int main(int argc, char **argv) {
    if (argc != 4)
        return 2;
    const auto exe = std::filesystem::absolute(argv[1]).u8string();
    auto call = [&](Json req) {
        const auto response = Json::parse(explorer::run(exe, req.dump() + "\n"));
        if (response.contains("error"))
            throw std::runtime_error(response.dump());
        return response;
    };
    Json req = {{"path", argv[2]}, {"action", "catalog"}};
    auto catalog = call(req);
    if (catalog.at("layers").size() != 8 || catalog.at("files").empty())
        return 3;
    const bool dual = std::string(argv[3]) == "ON";
    if (dual) {
        bool linked = false;
        for (const auto &file : catalog.at("files"))
            if (file.at("name") == "a0000000d.gdbtable" && file.at("table") == "roads")
                linked = true;
        if (!linked)
            return 8;
    }
    req["action"] = "preview";
    for (const auto &layer : catalog.at("layers")) {
        req["layer"] = layer.at("path");
        auto preview = call(req);
        if (preview.at("rows").empty() || preview.at("rows").size() > 100)
            return 9;
        for (const auto &row : preview.at("rows"))
            if (row.size() != preview.at("fields").size() + 1 || !row[0].is_string())
                return 10;
    }
    req["layer"] = "/TransportFD/roads";
    req["action"] = "preview";
    auto data = call(req);
    if (data.at("rows").size() != 6 || data.at("rows")[0][0] != "1")
        return 4;
    req["action"] = "benchmark";
    req["field"] = "name";
    req["where"] = "status = 'OPEN'";
    req["repeats"] = 2;
    auto result = call(req);
    std::cout << result.dump() << std::endl;
    if (!result.at("consistent").get<bool>() || result.at("count") != 4 ||
        result.at("fast").at("samples").size() != 2)
        return 5;
    if (dual && result.at("gdalCount") != 4)
        return 6;
    req["where"] = "";
    req["bbox"] = {115, 38, 118, 42};
    const auto spatial = call(req);
    if (!spatial.at("consistent").get<bool>() &&
        (spatial.contains("speedup") || !spatial.contains("difference")))
        return 11;
    req["where"] = "status = 'OPEN'";
    req["autoOrder"] = true;
    auto combined = call(req);
    if (combined.at("count") != 4 || combined.at("resultKey") != result.at("resultKey"))
        return 12;
    req.erase("bbox");
    req["where"] = "status = 'missing'";
    if (call(req).at("count") != 0)
        return 7;
}
