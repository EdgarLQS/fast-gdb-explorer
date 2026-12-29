#include "api.hpp"
#include "environment.hpp"
#include <algorithm>
#include <chrono>
#include <cmath>
#ifdef WITH_GDAL
#include <ogrsf_frmts.h>
#endif

namespace {
using Clock = std::chrono::steady_clock;
using Value = std::variant<std::monostate, int64_t, double, std::string>;
using Rows = std::vector<std::pair<int64_t, Value>>;

struct Run {
    Rows rows;
    double ms = 0;
    std::string actual;
};

Run fast(const fg::Layer &layer, const fg::Query &q, bool automatic) {
    const auto &fields = layer.schema().fields;
    auto selected = std::find_if(fields.begin(), fields.end(), [&](const auto &f) {
        return f.name == q.projected_fields.front();
    });
    if (selected == fields.end())
        throw std::runtime_error("字段不存在");
    auto position = static_cast<size_t>(selected - fields.begin());
    Run r;
    fg::SpatialWhereOptionsV1 hints;
    hints.auto_order = automatic;
    auto start = Clock::now();
    auto cursor = unwrap(layer.open_cursor_with_options(q, hints));
    if (cursor.backend_report().selected != fg::Backend::FastGdb)
        throw std::runtime_error("Unexpected fast-gdb backend");
    while (auto item = unwrap(cursor.next())) {
        const auto &field = item->fields.at(position);
        Value value;
        if (field.state == fg::ValueState::Value && field.value) {
            value = std::visit(
                [](const auto &v) -> Value {
                    using T = std::decay_t<decltype(v)>;
                    if constexpr (std::is_integral_v<T>)
                        return int64_t(v);
                    else if constexpr (std::is_same_v<T, double> || std::is_same_v<T, std::string>)
                        return v;
                    else
                        throw std::runtime_error("不支持此字段类型");
                },
                *field.value);
        } else if (field.state != fg::ValueState::Null)
            throw std::runtime_error("字段状态未设置");
        r.rows.emplace_back(item->fid, std::move(value));
    }
    r.ms = std::chrono::duration<double, std::milli>(Clock::now() - start).count();
    r.actual = cursor.query_report().execution_path;
    return r;
}

#ifdef WITH_GDAL
Run baseline(OGRLayer *layer, const fg::Query &q) {
    layer->ResetReading();
    auto *def = layer->GetLayerDefn();
    const auto &field = q.projected_fields.front();
    const int index = def->GetFieldIndex(field.c_str());
    if (index < 0)
        throw std::runtime_error("GDAL 未找到对比字段");
    auto type = def->GetFieldDefn(index)->GetType();
    Run r;
    CPLErrorReset();
    auto start = Clock::now();
    if (!q.attribute_filter.empty() &&
        layer->SetAttributeFilter(q.attribute_filter.c_str()) != OGRERR_NONE)
        throw std::runtime_error("GDAL 无法执行属性条件");
    if (q.spatial_filter) {
        auto b = *q.spatial_filter;
        layer->SetSpatialFilterRect(b.xmin, b.ymin, b.xmax, b.ymax);
    }
    // Keep predicate inputs available when OGR evaluates filters after decoding.
    std::vector<const char *> ignored;
    if (q.attribute_filter.empty())
        for (int i = 0; i < def->GetFieldCount(); ++i)
            if (i != index)
                ignored.push_back(def->GetFieldDefn(i)->GetNameRef());
    if (!q.spatial_filter)
        ignored.push_back("OGR_GEOMETRY");
    ignored.push_back(nullptr);
    if (layer->SetIgnoredFields(ignored.data()) != OGRERR_NONE)
        throw std::runtime_error("GDAL 无法设置字段投影");
    while (auto *item = layer->GetNextFeature()) {
        std::unique_ptr<OGRFeature> feature(item);
        Value value;
        if (feature->IsFieldSetAndNotNull(index)) {
            if (type == OFTInteger || type == OFTInteger64)
                value = int64_t(feature->GetFieldAsInteger64(index));
            else if (type == OFTReal)
                value = feature->GetFieldAsDouble(index);
            else
                value = std::string(feature->GetFieldAsString(index));
        }
        r.rows.emplace_back(feature->GetFID(), std::move(value));
    }
    r.ms = std::chrono::duration<double, std::milli>(Clock::now() - start).count();
    if (CPLGetLastErrorType() >= CE_Failure)
        throw std::runtime_error(CPLGetLastErrorMsg());
    r.actual = "OpenFileGDB";
    return r;
}
#endif

// A non-security checksum for comparing sorted results between saved runs.
std::string result_key(const Rows &rows) {
    uint64_t hash = 14695981039346656037ULL;
    auto append = [&](const std::string &str) {
        for (unsigned char c : str)
            hash = (hash ^ c) * 1099511628211ULL;
        hash = (hash ^ 255) * 1099511628211ULL;
    };
    for (const auto &[fid, value] : rows) {
        append(std::to_string(fid));
        append(std::to_string(value.index()));
        std::visit(
            [&](const auto &v) {
                using T = std::decay_t<decltype(v)>;
                if constexpr (!std::is_same_v<T, std::monostate>)
                    append(Json(v).dump());
            },
            value);
    }
    return std::to_string(hash);
}

void record_difference(Json &report, const Rows &a, const Rows &b, const char *engine) {
    if (report.contains("difference"))
        return;
    const auto diff = std::mismatch(a.begin(), a.end(), b.begin(), b.end());
    report["difference"] = {
        {"engine", engine},
        {"referenceFid", diff.first == a.end() ? "end" : std::to_string(diff.first->first)},
        {"observedFid", diff.second == b.end() ? "end" : std::to_string(diff.second->first)}};
}

Json summary(std::vector<double> times, const std::string &actual) {
    Json result = {{"samples", times}, {"actual", actual}};
    std::sort(times.begin(), times.end());
    size_t n = times.size();
    result["median"] = (times[n / 2] + times[(n - 1) / 2]) / 2;
    result["p95"] = times[static_cast<size_t>(std::ceil(n * 0.95)) - 1];
    return result;
}
} // namespace

Json benchmark(const Json &req, const fg::Layer &layer, const fg::Query &query) {
    const int repeats = req.value("repeats", 3);
    if (repeats < 1 || repeats > 30)
        throw std::runtime_error("重复次数应为 1–30");
    auto field = req.at("field").get<std::string>();
    auto q = query;
    q.projected_fields = {field};
    bool automatic = req.value("autoOrder", false);
    fg::SpatialWhereOptionsV1 hints;
    hints.auto_order = automatic;
    auto plan = unwrap(layer.explain_with_options(q, hints));
    Json report = {{"format", 1},
                   {"environment", Json::parse(explorer::environment_json())},
                   {"sdk", SDK_VERSION},
                   {"request", req},
                   {"plan", plan.plan.execution_path},
                   {"autoOrder", plan.native_auto_order}};
    std::vector<double> a, b;
    Rows reference;
    bool equal = true;
    std::string actual;
#ifdef WITH_GDAL
    GDALAllRegister();
    const char *drivers[] = {"OpenFileGDB", nullptr};
    std::unique_ptr<GDALDataset, decltype(&GDALClose)> db(
        static_cast<GDALDataset *>(GDALOpenEx(req.at("path").get_ref<const std::string &>().c_str(),
                                              GDAL_OF_VECTOR | GDAL_OF_READONLY, drivers, nullptr,
                                              nullptr)),
        GDALClose);
    if (!db)
        throw std::runtime_error("GDAL OpenFileGDB 打开失败");
    auto *ogr = db->GetLayerByName(layer.schema().name.c_str());
    if (!ogr)
        throw std::runtime_error("GDAL 未找到对应图层");

    report["gdalVersion"] = GDALVersionInfo("RELEASE_NAME");
#endif
    // Warm up both engines. Sort and compare outside the measured interval.
    for (int i = 0; i <= repeats; ++i) {
        Run x, y;
#ifdef WITH_GDAL
        auto gdal = [&] { return baseline(ogr, q); };
        if (i % 2)
            y = gdal();
#endif
        x = fast(layer, q, automatic);
#ifdef WITH_GDAL
        if (!(i % 2))
            y = gdal();
        std::sort(y.rows.begin(), y.rows.end());
        report["gdalCount"] = y.rows.size();
        if (i)
            b.push_back(y.ms);
#endif
        std::sort(x.rows.begin(), x.rows.end());
        if (i == 0)
            reference = std::move(x.rows);
        else {
            a.push_back(x.ms);
            if (x.rows != reference) {
                equal = false;
                record_difference(report, reference, x.rows, "fast-gdb");
            }
        }
#ifdef WITH_GDAL
        if (y.rows != reference) {
            equal = false;
            record_difference(report, reference, y.rows, "OpenFileGDB");
        }
#endif
        actual = x.actual;
    }
    report["count"] = reference.size();
    report["resultKey"] = result_key(reference);
    report["fast"] = summary(a, actual);
    report["consistent"] = equal;
#ifdef WITH_GDAL
    report["gdal"] = summary(b, "OpenFileGDB");
    if (equal && report["fast"]["median"] > 0)
        report["speedup"] =
            report["gdal"]["median"].get<double>() / report["fast"]["median"].get<double>();
#endif
    return report;
}
