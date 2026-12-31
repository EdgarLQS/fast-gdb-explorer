cmake_minimum_required(VERSION 3.24)
project(fast_gdb_explorer VERSION 0.5.0 LANGUAGES C CXX)
include(CTest)
option(EXPLORER_BUILD_GUI "Build the desktop window" ON)
option(EXPLORER_WITH_FAST_GDB "Link installed fast-gdb SDK" OFF)
option(EXPLORER_WITH_GDAL "Link installed GDAL" OFF)
if(APPLE AND EXPLORER_BUILD_GUI AND EXPLORER_WITH_FAST_GDB)
    enable_language(OBJCXX)
endif()

add_library(explorer_core src/core/environment.cpp)
target_compile_features(explorer_core PUBLIC cxx_std_17)
target_include_directories(explorer_core PUBLIC src/core)
target_compile_definitions(explorer_core PRIVATE
    EXPLORER_VERSION="${PROJECT_VERSION}"
    EXPLORER_BUILD="$<CONFIG>")
if(MSVC)
    add_compile_options(/utf-8 /bigobj)
endif()
include(FetchContent)
if(EXPLORER_WITH_FAST_GDB)
    FetchContent_Declare(json GIT_REPOSITORY https://github.com/nlohmann/json.git
        GIT_TAG 55f93686c01528224f448c19128836e7df245f72)
    set(REPROC++ ON CACHE BOOL "" FORCE)
    FetchContent_Declare(reproc GIT_REPOSITORY https://github.com/DaanDeMeyer/reproc.git
        GIT_TAG 3179928ae7b085e41dfb846d987519fa7c12ffb3)
    FetchContent_MakeAvailable(json reproc)
    find_package(fast_gdb 1.0.1 CONFIG REQUIRED)
    add_executable(explorer-runner src/runner/main.cpp src/runner/catalog.cpp src/runner/benchmark.cpp)
    target_compile_features(explorer-runner PRIVATE cxx_std_17)
    target_compile_definitions(explorer-runner PRIVATE SDK_VERSION="${fast_gdb_VERSION}")
    target_link_libraries(explorer-runner PRIVATE explorer_core fast_gdb::unified nlohmann_json::nlohmann_json)
    add_library(explorer_process src/core/process.cpp)
    target_include_directories(explorer_process PUBLIC src/core)
    target_compile_features(explorer_process PUBLIC cxx_std_17)
    target_link_libraries(explorer_process PRIVATE reproc++)
    target_compile_definitions(explorer_core PRIVATE WITH_FAST_GDB)
endif()
if(EXPLORER_WITH_GDAL)
    find_package(GDAL REQUIRED)
    if(TARGET explorer-runner)
        target_link_libraries(explorer-runner PRIVATE GDAL::GDAL)
        target_compile_definitions(explorer-runner PRIVATE WITH_GDAL)
    endif()
    target_compile_definitions(explorer_core PRIVATE WITH_GDAL)
endif()

# Embed the same page for headless checks and the desktop app.
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS web/style.css web/app.js)
file(READ web/style.css STYLE)
file(READ web/app.js SCRIPT)
configure_file(web/index.html.in page.html @ONLY)
file(READ "${CMAKE_CURRENT_BINARY_DIR}/page.html" PAGE)
# Split literals at line boundaries for MSVC's 16 KiB token limit.
string(REPLACE "\n" "\n)explorer\"\nR\"explorer(" PAGE "${PAGE}")
configure_file(cmake/page.hpp.in generated/page.hpp @ONLY)
if(EXPLORER_BUILD_GUI)
    include(FetchContent)
    set(WEBVIEW_MSWEBVIEW2_VERSION "1.0.2903.40" CACHE STRING "WebView2 SDK" FORCE)
    set(WEBVIEW_BUILD_SHARED_LIBRARY OFF)
    set(WEBVIEW_BUILD_STATIC_LIBRARY OFF)
    FetchContent_Declare(webview
        GIT_REPOSITORY https://github.com/webview/webview.git
        GIT_TAG 3ab4b5d722438fc8a13e6ca830c5e2372d19a01d) # 0.12.0
    FetchContent_MakeAvailable(webview)
    add_executable(fast-gdb-explorer WIN32 MACOSX_BUNDLE src/app/main.cpp)
    target_include_directories(fast-gdb-explorer PRIVATE "${CMAKE_CURRENT_BINARY_DIR}/generated")
    target_link_libraries(fast-gdb-explorer PRIVATE explorer_core webview::core)
    if(TARGET explorer-runner)
        FetchContent_Declare(nfd GIT_REPOSITORY https://github.com/btzy/nativefiledialog-extended.git
            GIT_TAG 86d5f2005fe1c00747348a12070fec493ea2407e)
        FetchContent_MakeAvailable(nfd)
        target_compile_definitions(fast-gdb-explorer PRIVATE ENABLE_RUNNER)
        target_link_libraries(fast-gdb-explorer PRIVATE explorer_process nfd::nfd nlohmann_json::nlohmann_json)
        add_dependencies(fast-gdb-explorer explorer-runner)
        if(APPLE)
            target_sources(fast-gdb-explorer PRIVATE src/app/drop.mm)
            set_source_files_properties(src/app/drop.mm PROPERTIES COMPILE_OPTIONS "-fobjc-arc")
            target_link_libraries(fast-gdb-explorer PRIVATE "-framework AppKit")
            add_custom_target(bundle_runner ALL
                COMMAND ${CMAKE_COMMAND} -E copy_if_different $<TARGET_FILE:explorer-runner>
                    $<TARGET_FILE_DIR:fast-gdb-explorer>
                DEPENDS fast-gdb-explorer explorer-runner)
        endif()
    endif()
    set_target_properties(fast-gdb-explorer PROPERTIES
        MACOSX_BUNDLE_GUI_IDENTIFIER org.fast-gdb.explorer
        MACOSX_BUNDLE_BUNDLE_VERSION "${PROJECT_VERSION}")
endif()
if(BUILD_TESTING)
    add_executable(check-environment tests/check.cpp)
    target_link_libraries(check-environment PRIVATE explorer_core)
    target_include_directories(check-environment PRIVATE "${CMAKE_CURRENT_BINARY_DIR}/generated")
    if(MSVC)
        target_compile_options(check-environment PRIVATE /utf-8)
    endif()
    add_test(NAME environment COMMAND ${CMAKE_COMMAND}
        -DPROGRAM=$<TARGET_FILE:check-environment>
        -DVERSION=${PROJECT_VERSION} -DFAST=${EXPLORER_WITH_FAST_GDB}
        -DGDAL_ENABLED=${EXPLORER_WITH_GDAL} -P ${CMAKE_CURRENT_SOURCE_DIR}/tests/check.cmake)
endif()
set(EXPLORER_SAMPLE "" CACHE PATH "Path to v1.0.1 acceptance_metadata.gdb")
if(BUILD_TESTING AND TARGET explorer-runner AND EXPLORER_SAMPLE)
    add_executable(check-integration tests/integration.cpp)
    target_link_libraries(check-integration PRIVATE explorer_process nlohmann_json::nlohmann_json)
    add_test(NAME integration COMMAND check-integration $<TARGET_FILE:explorer-runner>
        "${EXPLORER_SAMPLE}" "${EXPLORER_WITH_GDAL}")
endif()
