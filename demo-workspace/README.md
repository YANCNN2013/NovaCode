# NovaCode 示例项目

这是一个零依赖的「任务冲刺规划」示例项目，用于体验 NovaCode 的完整开发流程：

- **编辑**：打开 `src/app.js`，体验语法高亮、IntelliSense、大纲、多光标、代码片段与格式化。
- **运行**：按 `Ctrl+F5` 运行当前文件，或按 `` Ctrl+` `` 打开终端执行 `node src/app.js`。
- **调试**：在 `src/app.js` 的 `main()` 中任意一行左侧点击设置断点，按 `F5` 启动 Node.js Inspector 调试，查看变量、调用栈、监视表达式与调试控制台。
- **测试**：在终端运行 `node --test tests/store.test.js`，7 个用例覆盖工具函数、仓库操作与冲刺规划。
- **Git**：切换左侧「源代码管理」，点击「初始化仓库」，即可暂存、提交、创建分支与查看差异。
- **AI 助手**：打开右侧 Nova AI，点击「解释当前代码」「生成单元测试」或「诊断并修复问题」，体验离线规则引擎（也可在设置中接入 OpenAI 兼容模型）。
- **多语言**：`examples/hello.py` 与 `examples/stats.c` 可直接运行，演示 Python 与 C 的运行器支持。

## 项目结构

```
demo-workspace/
├── index.html              静态看板页面（HTML / CSS 演示）
├── package.json            脚本：npm start / npm test
├── README.md
├── src/
│   ├── app.js              入口：示例数据、报告生成、冲刺计划
│   ├── store.js            TaskStore、排序与贪心规划
│   └── utils.js            通用工具函数
├── styles/
│   └── dashboard.css       看板样式
├── tests/
│   └── store.test.js       node:test 单元测试
└── examples/
    ├── hello.py            Python 示例
    └── stats.c             C 语言示例
```

## 快速命令

```bash
node src/app.js                    # 运行主程序
node --test tests/store.test.js    # 运行单元测试
python3 examples/hello.py          # 运行 Python 示例
gcc examples/stats.c -o stats && ./stats   # 编译并运行 C 示例
```
