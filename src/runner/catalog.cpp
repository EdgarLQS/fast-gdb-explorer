#include "api.hpp"
#include <cstdio>
#include <map>
#ifdef WITH_GDAL
#include <ogrsf_frmts.h>
#endif

// FileGDB names physical tables with the hexadecimal SystemCatalog ID.
static std::map<std::string, std::string> table_names(const fs::path &path) {
    std::map<std::string, std::string> result;
#ifdef WITH_GDAL
    GDALAllRegister();
    const char *drivers[] = {"OpenFileGDB", nullptr};
    const char *options[] = {"LIST_ALL_TABLES=YES", nullptr};
    std::unique_ptr<GDALDataset, decltype(&GDALClose)> db(
        static_cast<GDALDataset *>(GDALOpenEx(
            path.u8string().c_str(), GDAL_OF_VECTOR | GDAL_OF_READONLY, drivers, options, nullptr)),
        GDALClose);
    auto *layer = db ? db->GetLayerByName("GDB_SystemCatalog") : nullptr;
    if (layer && layer->GetLayerDefn()->GetFieldIndex("Name") >= 0) {
        while (auto *raw = layer->GetNextFeature()) {
            std::unique_ptr<OGRFeature> feature(raw);
            char prefix[24];
            std::snprintf(prefix, sizeof prefix, "a%08llx",
                          static_cast<unsigned long long>(feature->GetFID()));
            result[prefix] = feature->GetFieldAsString("Name");
        }
    }
#endif
    return result;
}

static void list(const fg::Group &group, Json &layers, int depth) {
    if (depth > 32)
        throw std::runtime_error("数据集层级过深");
    for (auto &l : unwrap(group.layers()))
        layers.push_back({{"name", l.name}, {"path", l.path}});
    for (auto &g : unwrap(group.groups()))
        list(unwrap(group.open_group(g.name)), layers, depth + 1);
}

Json catalog(const fg::Dataset &db, const fs::path &path) {
    Json layers = Json::array();
    list(unwrap(db.root_group()), layers, 0);
    return {{"name", path.filename().u8string()}, {"layers", layers}, {"sdk", SDK_VERSION}};
}

Json inventory(const fg::Dataset &db, const fs::path &path) {
    Json files = Json::array(), tables = Json::array();
    const auto names = table_names(path);
    for (auto &f : fs::directory_iterator(path)) {
        if (f.is_symlink() || !f.is_regular_file())
            continue;
        const auto ext = f.path().extension().u8string();
        if (ext == ".gdbtable" || ext == ".gdbtablx" || ext == ".gdbindexes" || ext == ".atx" ||
            ext == ".spx") {
            const auto filename = f.path().filename().u8string();
            const auto it = names.find(filename.substr(0, filename.find('.')));
            files.push_back({{"name", filename},
                             {"table", it == names.end() ? "" : it->second},
                             {"bytes", f.file_size()}});
        }
    }
    auto meta = db.metadata();
    if (meta) {
        for (auto &t : meta.value().system_table_audit.value)
            tables.push_back({t.table_name, t.row_count, t.status, t.diagnostic});
    }
    return {{"files", files}, {"system", tables}};
}

static Json cell(const fg::Field &field) {
    if (field.state == fg::ValueState::Null)
        return nullptr;
    if (!field.value)
        return {{"unset", true}};
    return std::visit(
        [](const auto &v) -> Json {
            using T = std::decay_t<decltype(v)>;
            if constexpr (std::is_same_v<T, std::int64_t>)
                return std::to_string(v);
            else if constexpr (std::is_same_v<T, std::vector<uint8_t>>)
                return {{"bytes", v.size()}};
            else if constexpr (std::is_same_v<T, fg::DateTimeValue>) {
                if (!v.utc_offset_minutes)
                    return v.iso8601;
                int m = *v.utc_offset_minutes;
                char suffix[16];
                std::snprintf(suffix, sizeof suffix, "%c%02d:%02d", m < 0 ? '-' : '+',
                              std::abs(m) / 60, std::abs(m) % 60);
                return v.iso8601 + suffix;
            } else if constexpr (std::is_same_v<T, fg::DateValue> ||
                                 std::is_same_v<T, fg::TimeValue>)
                return v.iso8601;
            else
                return v;
        },
        *field.value);
}

Json schema(const fg::Layer &layer) {
    const auto &s = layer.schema();
    static const char *types[] = {"Int32",  "Int64", "Real", "String",
                                  "Binary", "Date",  "Time", "DateTime"};
    Json fields = Json::array();
    for (const auto &f : s.fields)
        fields.push_back({f.name, types[static_cast<int>(f.type)], f.alias, f.nullable,
                          f.domain_name.value_or("")});
    return {{"fields", fields}, {"srs", s.srs_wkt}, {"geometryType", s.geometry_type}};
}

Json preview(const fg::Layer &layer, fg::Query query, size_t size) {
    if (!size || size > 100 || query.offset > UINT64_MAX - size - 1)
        throw std::runtime_error("无效的分页参数");
    Json rows = Json::array();
    bool more = false;
    query.limit = size + 1;
    auto plan = unwrap(layer.explain(query));
    auto cursor = unwrap(layer.open_cursor(query));
    while (auto feature = unwrap(cursor.next())) {
        if (rows.size() == size) {
            more = true;
            break;
        }
        Json row = Json::array({std::to_string(feature->fid)});
        for (auto &f : feature->fields)
            row.push_back(cell(f));
        rows.push_back(std::move(row));
    }
    const auto &r = cursor.query_report();
    return {{"rows", rows},
            {"more", more},
            {"offset", query.offset},
            {"count", rows.size()},
            {"plan", plan.execution_path},
            {"actual", r.execution_path},
            {"bytes", r.materialized_bytes},
            {"cacheHit", r.query_preparation_cache_hit}};
}
