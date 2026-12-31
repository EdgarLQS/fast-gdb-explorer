# fast-gdb Explorer

面向 macOS 和 Windows 的只读 FileGDB 探查与性能对比桌面工具。独立于 [fast-gdb](https://github.com/EdgarLQS/fast-gdb) 构建，使用公开 SDK 安装包。

## 0.5.0 开发版 · 直接使用

从 [SDK integration](https://github.com/EdgarLQS/fast-gdb-explorer/actions/workflows/sdk.yml) 选择最近一次成功的构建。登录 GitHub 下载页面底部的 macos-sdk 或 windows-sdk 产物。解开外层和内层 ZIP，保留整个目录。

- **Apple Silicon Mac** 打开 fast-gdb-explorer.app。开发包使用临时签名，未经 Apple 公证。受系统策略限制时可从源码启动。
- **Windows x64** 双击 fast-gdb-explorer.exe。需要 WebView2 Runtime。

## 从仓库一键启动

| 平台 | 日常启动 | 直接运行已有构建 |
|---|---|---|
| macOS arm64 | `./run.sh` | `./run.sh --run-only` |
| Windows x64 | `.\run.bat` | `.\run.bat --run-only` |

Mac 上 `./run.sh` 优先打开 `build/launch`，其次尝试 `build/macos-sdk`，两者都不可用时才构建。脚本会检查 Runner 能否加载依赖。若缺少 x265，会尝试本机 Homebrew 的 x265 库路径，仅对本次启动生效。

- 更新源码后执行 `./run.sh --build` 增量构建并启动。默认启动不会自动更新旧程序。
- `./run.sh --clean` 重置 CMake 配置并清理目标后重新构建、启动，保留依赖缓存和手动构建的目录。
- `./run.sh --run-only` 找不到可用程序时直接报错，不会触发编译。

首次源码构建需要 Git 和系统编译工具。Mac 使用 Xcode Command Line Tools，Windows 使用 Visual Studio 2022 的 C++ 桌面开发组件。脚本下载并校验 micromamba 和 fast-gdb Unified 1.0.1，使用 conda-forge 在 build/bootstrap 内安装 GDAL 与 CMake。首次配置需联网，构建保存在 build/launch。只编译可加 `--build-only`。

## 工作区

1. 点「打开 GDB」或拖入文件夹。左侧可搜索、折叠、刷新和单独关闭数据库。刷新时会关闭对应库的标签。
2. 单击表预览结构，双击固定标签。打开其他表时仅替换未固定的预览。索引、文件信息和属性数据分别按需读取。
3. 属性页每页 100 条，支持前后翻页、页内搜索、复制。切换固定标签保留本次会话中的页面和搜索状态。
4. 右键图层或点「性能测试」，按需展开执行计划和历史对比。测试消费全部匹配行，结果不一致时不显示加速比。
5. 重启恢复打开的库和固定表的结构。历史路径、固定标签和主题保存在用户目录的 workspace.json，不保存属性记录。需要清理时先关闭所有数据库，再在「最近打开」中清空记录。

## 手动构建（可选）

准备 Git、CMake 3.24+、C++17 编译器以及 [fast-gdb 1.0.1 Unified 发布包](https://github.com/EdgarLQS/fast-gdb/releases/tag/v1.0.1) 和匹配的 GDAL 开发环境。请将示例路径替换为含有 lib/cmake 的安装根目录。

### macOS Apple Silicon

安装 Xcode Command Line Tools。在 GDAL 环境已激活的终端执行

```sh
cmake --preset macos-sdk "-DCMAKE_PREFIX_PATH=/path/to/fast-gdb;/path/to/gdal"
cmake --build --preset macos-sdk
ctest --preset macos-sdk --output-on-failure
open build/macos-sdk/fast-gdb-explorer.app
```

### Windows x64

安装 Visual Studio 2022 的 C++ 桌面开发组件及 WebView2 Runtime。以下 PowerShell 命令假设 GDAL 来自已激活的 conda-forge 环境。

```powershell
$sdk = "C:/sdk/fast-gdb-1.0.1-unified-Windows-AMD64"
$gdal = "$env:CONDA_PREFIX/Library"
$env:PATH = "$sdk/bin;$gdal/bin;$env:PATH"
cmake --preset windows-sdk "-DCMAKE_PREFIX_PATH=$sdk;$gdal"
cmake --build --preset windows-sdk
ctest --preset windows-sdk --output-on-failure
.\build\windows-sdk\Release\fast-gdb-explorer.exe
```

没有 SDK 时可以用 macos 或 windows 预设启动界面、检查环境及导入已有报告。首次配置下载依赖，运行期间无需 HTTP 服务或 CDN。

[构建与测试](docs/build.md) · [测量与报告说明](docs/architecture.md) · [版本规划](docs/roadmap.md)
