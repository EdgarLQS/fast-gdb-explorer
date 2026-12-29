# fast-gdb Explorer

面向 macOS 和 Windows 的只读 FileGDB 探查与性能对比工具。独立于 [fast-gdb](https://github.com/EdgarLQS/fast-gdb) 构建，仅通过公开安装包接入 SDK。

**0.0.1 开发版**包含桌面窗口、离线界面、深浅主题、运行日志和构建环境检查。打开 GDB、数据预览及性能测试尚未启用。

## 启动

需要 Git、CMake 3.24+ 和 C++17 编译器。首次配置桌面构建需要联网获取 webview，运行时无需本地服务器。

macOS 安装 Xcode Command Line Tools 后执行

```sh
cmake --preset macos
cmake --build --preset macos
ctest --preset macos --output-on-failure
open build/macos/fast-gdb-explorer.app
```

Windows x64 安装 Visual Studio 2022 的 C++ 桌面开发组件和 WebView2 Runtime 后，在 PowerShell 中执行

```powershell
cmake --preset windows
cmake --build --preset windows
ctest --preset windows --output-on-failure
.\build\windows\Release\fast-gdb-explorer.exe
```

窗口底部应显示“已连接本机”。点击“检查运行环境”可重新调用 C++，在“环境信息”查看返回值。

[构建与 SDK 接入](docs/build.md) · [架构](docs/architecture.md) · [路线图](docs/roadmap.md)
