cmake_minimum_required(VERSION 3.24)
project(fast_gdb_explorer VERSION 0.0.1 LANGUAGES CXX)
include(CTest)
option(EXPLORER_BUILD_GUI "Build the desktop window" ON)
option(EXPLORER_WITH_FAST_GDB "Link installed fast-gdb SDK" OFF)
option(EXPLORER_WITH_GDAL "Link installed GDAL" OFF)

add_library(explorer_core src/core/environment.cpp)
target_compile_features(explorer_core PUBLIC cxx_std_17)
target_include_directories(explorer_core PUBLIC src/core)
target_compile_definitions(explorer_core PRIVATE
    EXPLORER_VERSION="${PROJECT_VERSION}"
    EXPLORER_BUILD="$<CONFIG>")
if(EXPLORER_WITH_FAST_GDB)
    find_package(fast_gdb 1.0.1 CONFIG REQUIRED)
    target_link_libraries(explorer_core PRIVATE fast_gdb::unified)
    target_compile_definitions(explorer_core PRIVATE WITH_FAST_GDB)
endif()
if(EXPLORER_WITH_GDAL)
    find_package(GDAL REQUIRED)
    target_link_libraries(explorer_core PRIVATE GDAL::GDAL)
    target_compile_definitions(explorer_core PRIVATE WITH_GDAL)
endif()

# Embed the same page for headless checks and the desktop app.
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS web/style.css web/app.js)
file(READ web/style.css STYLE)
file(READ web/app.js SCRIPT)
configure_file(web/index.html.in page.html @ONLY)
file(READ "${CMAKE_CURRENT_BINARY_DIR}/page.html" PAGE)
configure_file(cmake/page.hpp.in generated/page.hpp @ONLY)
if(EXPLORER_BUILD_GUI)
    include(FetchContent)
    set(WEBVIEW_BUILD_SHARED_LIBRARY OFF)
    set(WEBVIEW_BUILD_STATIC_LIBRARY OFF)
    FetchContent_Declare(webview
        GIT_REPOSITORY https://github.com/webview/webview.git
        GIT_TAG 3ab4b5d722438fc8a13e6ca830c5e2372d19a01d) # 0.12.0
    FetchContent_MakeAvailable(webview)
    add_executable(fast-gdb-explorer WIN32 MACOSX_BUNDLE src/app/main.cpp)
    target_include_directories(fast-gdb-explorer PRIVATE "${CMAKE_CURRENT_BINARY_DIR}/generated")
    target_link_libraries(fast-gdb-explorer PRIVATE explorer_core webview::core)
    if(MSVC)
        target_compile_options(fast-gdb-explorer PRIVATE /utf-8)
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
