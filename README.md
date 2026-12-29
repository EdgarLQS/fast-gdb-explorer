# fast-gdb Explorer

面向 macOS 和 Windows 的只读 FileGDB 探查与性能对比桌面工具。独立于 [fast-gdb](https://github.com/EdgarLQS/fast-gdb) 构建，使用公开 SDK 安装包。

## 0.4.0 开发版

- 打开本地 .gdb 文件夹，按数据集查看图层和独立表，预览前 100 条记录、字段定义与空间参考。
- 选择一个字段，按全表、属性、矩形范围或组合条件测试 fast-gdb 与官方 GDAL OpenFileGDB。
- 查看预计路径、实际执行路径、系统表检查和物理文件。双引擎模式通过系统目录将表名关联到数据与索引文件。
- 保存或导入 JSON 测试报告，比较不同 SDK 构建的中位耗时。

## 从这里开始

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
