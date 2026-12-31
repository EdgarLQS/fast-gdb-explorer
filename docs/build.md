# 构建与验证

使用 README 中的 macos-sdk 或 windows-sdk 预设运行完整桌面程序。macOS 使用 WKWebView，Windows 使用 WebView2。当前 SDK 发布包包含 GDAL 动态依赖，Windows 需将 SDK 和 GDAL 的 bin 加入 PATH。使用匹配平台、架构和运行库的包。编译不同 SDK 时分别用 -B 指定新目录，并通过 cmake --build 直接构建该目录。

| 构建开关 | 默认 | 作用 |
|---|---|---|
| EXPLORER_BUILD_GUI | ON | 编译桌面应用 |
| EXPLORER_WITH_FAST_GDB | OFF | 查找 fast_gdb 1.0.1 兼容包及 fast_gdb::unified，启用独立 Runner |
| EXPLORER_WITH_GDAL | OFF | Runner 中启用原生 OpenFileGDB 基准与系统目录关联 |
| EXPLORER_SAMPLE | 空 | 指向验收样本时增加 Runner 集成测试 |

桌面程序与 explorer-runner 必须位于同一目录。默认构建会将 Runner 复制到 macOS 应用包的 Contents/MacOS。手动构建依赖本机 SDK 和 GDAL。CI 另行运行 scripts/pack.py 收集动态库与数据，在独立目录执行查询后上传便携包。

## 无窗口验证

```sh
cmake --preset headless
cmake --build --preset headless
ctest --preset headless --output-on-failure
```

上述预设只验证环境 JSON 和嵌入页面。集成测试需指定 [SDK v1.0.1 验收样本](https://github.com/EdgarLQS/fast-gdb/tree/v1.0.1/test_data/gdb/acceptance_metadata.gdb) 的本地路径。

```sh
cmake --preset headless -B build/test-sdk -DEXPLORER_WITH_FAST_GDB=ON -DEXPLORER_WITH_GDAL=ON \
  "-DCMAKE_PREFIX_PATH=/path/to/fast-gdb;/path/to/gdal" \
  -DEXPLORER_SAMPLE=/path/to/acceptance_metadata.gdb
cmake --build build/test-sdk --config Release
ctest --test-dir build/test-sdk -C Release --output-on-failure
```

集成测试通过子进程发送真实请求，覆盖 8 个图层和表、文件映射、属性筛选、空结果、空间及复合查询。CI 配置见 .github/workflows/sdk.yml。

## 桌面验收

1. 打开样本，展开 TransportFD，单击 roads 检查表结构，再点属性数据核对 6 行和 FID。
2. 在性能测试中选 name，输入 `status = 'OPEN'`，应命中 4 条。
3. 导出 JSON，在历史对比中重新导入同一文件，设置基准，耗时变化应为 0%。
4. 在文件结构页查找 roads，对应前缀应为 a0000000d。切换主题后检查日志与错误提示。

## 工作区验证

安装 Python Playwright 和 Chromium 后，设置 SAMPLE 为验收库路径、EXPLORER_BUILD 为带 Runner 和 page.html 的构建目录，运行 `python tests/workspace.py`。可通过 CHROMIUM 指定浏览器路径。该测试使用真实 Runner，模拟文件对话框、工作区配置和 JS 桥接，覆盖双库、同名表、延迟读取、搜索、性能测试、关闭与恢复。原生窗口、拖放及系统剪贴板仍需要桌面验收。
