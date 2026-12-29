# E00–E01 架构

- src/core 生成环境 JSON，数据只包含编译时信息。
- src/app 创建原生窗口并绑定 explorerEnvironment()。页面发起异步请求，C++ 返回 JSON，页面显示连接状态和构建信息。
- web 下的模板、样式和脚本在配置时嵌入 C++ 头文件。无 HTTP 服务、CDN 或外部脚本。
- SDK 和 GDAL 各自通过 CMake 开关接入。读取适配器从 E02 开始实现。

后续基准测试用独立进程隔离引擎。测试计时排除界面渲染，分别报告打开、扫描和校验。原生 GDAL 基线限定 OpenFileGDB 默认配置，fast-gdb 使用 FastOnly 并记录实际后端。禁用索引的实验单列。返回结果不一致时不计算加速比。
