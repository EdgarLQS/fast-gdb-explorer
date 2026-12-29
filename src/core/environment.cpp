#include "environment.hpp"

namespace explorer {
std::string environment_json() {
    // Only compile-time constants cross the bridge. No file paths or user data.
    return R"({"version":")" EXPLORER_VERSION R"(","build":")" EXPLORER_BUILD
           R"(","platform":)"
#if defined(__APPLE__)
           R"("macOS")"
#elif defined(_WIN32)
           R"("Windows")"
#else
           R"("Linux")"
#endif
           R"(,"arch":)"
#if defined(__aarch64__) || defined(_M_ARM64)
           R"("arm64")"
#elif defined(__x86_64__) || defined(_M_X64)
           R"("x86_64")"
#else
           R"("other")"
#endif
           R"(,"fastGdb":)"
#ifdef WITH_FAST_GDB
           "true"
#else
           "false"
#endif
           R"(,"gdal":)"
#ifdef WITH_GDAL
           "true"
#else
           "false"
#endif
           "}";
}
}
