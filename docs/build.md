# 构建与验证

默认打开 EXPLORER_BUILD_GUI。macOS 使用 WKWebView，Windows 使用 WebView2。webview 固定在 0.12.0，首次配置 Windows 时可能还会下载 NuGet SDK。可用 FETCHCONTENT_SOURCE_DIR_WEBVIEW 指向本地对应版本源码。

## 独立验证

没有桌面依赖时，在仓库根目录运行

```sh
cmake --preset headless
cmake --build --preset headless
ctest --preset headless --output-on-failure
```

该预设只验证内嵌页面和环境 JSON，不启动窗口。build/headless/page.html 可离线查看布局，直接打开时会提示未连接桌面程序。

## 可选安装包

EXPLORER_WITH_FAST_GDB 和 EXPLORER_WITH_GDAL 默认关闭。打开选项后，CMake 必须找到对应包及导出目标。以下示例使用独立目录，替换为本机安装前缀。

```sh
cmake -S . -B build/sdk -DCMAKE_BUILD_TYPE=Release -DEXPLORER_WITH_FAST_GDB=ON -DEXPLORER_WITH_GDAL=ON "-DCMAKE_PREFIX_PATH=/path/to/fast-gdb;/path/to/gdal"
cmake --build build/sdk --config Release
ctest --test-dir build/sdk -C Release --output-on-failure
```

使用 fast_gdb 1.0.1 兼容包和 GDAL::GDAL。不同版本和架构应使用不同构建目录。Windows 需匹配编译器、运行库及位数。界面中的启用状态仅反映构建配置，尚未调用引擎 API 或检测运行时驱动。

## 桌面验收

断网启动，检查平台、架构和版本。重复检查应新增日志，清空后可再次检查。切换主题、打开和关闭关于窗口，确认未实现的功能无法操作。CI 仅编译和执行无窗口测试。
