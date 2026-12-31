#pragma once
#include <filesystem>
#include <nlohmann/json.hpp>
#include <stdexcept>
#include <unified.h>

namespace fg = fast_gdb::unified;
namespace fs = std::filesystem;
using Json = nlohmann::json;

template <class T> T unwrap(fg::Result<T> result) {
    if (!result)
        throw std::runtime_error(result.error().message);
    return std::move(result).value();
}
Json catalog(const fg::Dataset &db, const fs::path &path);
Json inventory(const fg::Dataset &db, const fs::path &path);
Json schema(const fg::Layer &layer);
Json preview(const fg::Layer &layer, fg::Query query, size_t size);
Json benchmark(const Json &request, const fg::Layer &layer, const fg::Query &query);
