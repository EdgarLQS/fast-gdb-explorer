# fast-gdb Explorer

- 使用 C++17、CMake 和离线原生 Web 资源，优先兼容 macOS 与 Windows。
- 只读访问 GDB。通过安装包和公开 API 接入 SDK，避免引入核心仓库私有头文件。
- 变更后执行 README 对应平台的构建和 CTest。无桌面环境时使用 docs/build.md 的 headless 预设并说明验证范围。
- 性能结果需注明引擎、版本、查询和校验状态，避免模拟数据混入实测。
