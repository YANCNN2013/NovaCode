# Nova ADE

**Nova ADE（Agentic Development Environment，智能体开发环境）** 是一款以**任务与自主智能体**为核心的桌面开发环境，前身为 NovaCode IDE。用户只需给出目标，ADE 即调用真实大语言模型（本地轻量模型或在线 API）自主规划步骤，通过工具读取、检索、修改工作区文件，执行命令与测试进行验证，并实时展示任务时间线、文件变更 Diff 与最终汇报；所有写入均经过快照检查点保护，可一键回滚。代码编辑、终端、调试、Git、SSH 远程、VSIX 扩展与 JSON 配置中心保留为检查、审阅与兜底界面。

- 产品名称：Nova ADE
- 当前版本：2.0.0
- 应用标识：`com.novacode.ade`
- 支持平台：Windows 10/11（x64）、Linux（x64）
- 界面语言：简体中文、English、日本語，并支持在 `locales.json` 中自定义语言
- 开源地址：<https://github.com/YANCNN2013/NovaCode>

---

## 一、2.0.0 版本说明

NovaCode 1.1.0 是一款“IDE + 离线规则助手”产品。2.0.0 将其重构为 **Nova ADE**：

1. **产品核心转向自主任务**：移除 1.1 的离线规则问答引擎，新增 ADE 任务控制台、左侧任务列表与任务状态栏；欢迎页、设置页、扩展页与命令体系围绕“目标 → 规划 → 工具执行 → 验证 → 汇报 → 回滚”组织。
2. **真实大模型接入**：新增主进程 `LLMService`，支持本地轻量模型（Ollama / llama.cpp / LM Studio / OpenAI 兼容端点）与 11 类在线 API（OpenAI、Anthropic Claude、Google Gemini、DeepSeek、通义千问、Moonshot Kimi、智谱 GLM、SiliconFlow、OpenRouter、Groq 与自定义 OpenAI 兼容接口）。
3. **自主智能体引擎**：新增 `AgentManager`，提供 7 个受控工具、三种权限模式、危险命令拦截、步数与超时限制、会话持久化、文件快照与回滚、改动 Diff。
4. **保留并完善 1.1 的工程能力**：Monaco 编辑、运行与 Node.js 断点调试、集成终端、Git 暂存/提交/分支/合并/提交详情与 Diff、SSH 远程开发、声明式 VSIX 扩展、JSON 配置中心与备份同步、自定义主题/快捷键/片段/语言。

---

## 二、ADE 核心工作流

### 1. 使用步骤

1. 打开一个本地文件夹作为工作区。
2. 在“设置 → Nova ADE · 大模型”中配置本地轻量模型或在线 API（点击“连接测试”确认可用）。
3. 通过标题栏 **Nova ADE** 入口、活动栏机器人图标或快捷键 `Ctrl+Shift+A` 打开任务控制台；按 `Ctrl+Shift+T` 打开 ADE 任务列表。
4. 在输入框描述任务目标，选择权限模式后发送（`Enter` 发送，`Shift+Enter` 换行）。
5. 观察实时时间线：执行计划、思考摘要、工具调用参数与输出、命令退出码与日志，直至最终 Markdown 汇报。
6. 在文件变更列表中点击任意文件打开 Diff 标签，对比任务开始前与修改后的内容；确认无误后保留修改，或点击“回滚修改”恢复全部变更。

### 2. 智能体工具

| 工具 | 作用 | 说明 |
| --- | --- | --- |
| `list_files` | 列出工作区文件 | 忽略 `node_modules`、`.git`、`dist`、`release` 等目录，最多返回 400 项 |
| `read_file` | 读取文本文件 | 支持 `start_line` / `end_line` 行范围，单次最多 400 行 / 12000 字符，拒绝二进制文件 |
| `search_files` | 工作区全文检索 | 支持大小写敏感与结果上限，返回“路径:行号: 内容” |
| `write_file` | 创建或覆盖文件 | 单文件上限 800 KB |
| `replace_in_file` | 精确文本替换 | 先读取确认原文片段，支持 `replace_all`，避免整文件重写 |
| `run_command` | 执行 Shell 命令 | 默认超时 30 秒，最大 120 秒；输出截断；受危险命令策略约束 |
| `git_status` | 查看 Git 状态 | 执行 `git status --short --branch` |

所有文件路径均解析并限制在任务工作区内，越界路径会被拒绝。模型每轮按单一 JSON 协议输出 `{ "thought", "progress", "plan"?, "tool", "arguments" }` 或 `{ "thought", "progress", "final" }`；协议解析失败时最多进行 2 次纠正，仍失败则将文本作为最终回答。

### 3. 权限模式与安全策略

| 模式 | 文件写入 / 修改 | 执行命令 | 适用场景 |
| --- | --- | --- | --- |
| `ask`（默认） | 每次弹窗确认 | 每次弹窗确认 | 首次使用或处理不熟悉的仓库 |
| `auto-edit` | 自动执行并记录快照 | 每次弹窗确认 | 允许智能体自主改代码，但命令需人工把关 |
| `full-auto` | 自动执行并记录快照 | 自动执行 | 隔离仓库、测试项目或可信任务 |

- 权限请求通过主进程 IPC 推送至渲染层弹窗，用户可选择“允许”或“拒绝”；120 秒未响应视为拒绝。
- 危险命令黑名单始终生效，拦截 `rm -rf /`、`format`、`shutdown`、`reboot`、`mkfs`、`dd` 写 `/dev`、fork 炸弹、`del /s /q` 磁盘根目录等破坏性命令。
- 本地模型推理进程与在线 LLM 请求均在独立进程 / 主进程后台执行，不阻塞编辑器界面与终端交互。

### 4. 检查点、Diff 与回滚

- 首次修改某个文件前，ADE 会把原文件复制到 `<userData>/ade-checkpoints/<任务ID>/` 并记录清单 `manifest.json`；新建文件记录为“原本不存在”。
- 任务完成后，变更列表按文件展示“新增 / 删除行数”与状态（新增 / 修改）。
- 点击变更文件打开只读双栏 Diff：左侧为任务开始前版本，右侧为智能体修改后的版本，标签带有“ADE 变更”标识。
- “回滚修改”会恢复所有被修改文件并删除任务期间新建的文件，同时通知编辑器与资源管理器刷新；回滚结果持久化在任务记录中。

### 5. 任务管理与取消

- 任务会话保存在 `<userData>/ade-sessions.json`，最多保留最近 50 条；应用异常退出时，遗留的 `running` / `queued` 任务会在下次启动时标记为失败。
- 左侧 ADE 任务列表支持“全部 / 运行中 / 已完成 / 异常”筛选、任务新建、切换与删除；任务卡片显示状态、时间、工作区、变更文件数、权限模式与删除按钮。
- 运行中的任务可随时取消：取消后不再发起新的模型请求或工具调用，状态变为 `cancelled`，已完成的部分修改仍保留检查点，可继续审阅或回滚。
- 单任务最大模型轮数由 `settings.json` 的 `adeMaxSteps` 控制（4–24，默认 12）。

---

## 三、大模型配置

### 1. 本地轻量模型

在“设置 → Nova ADE · 大模型”将“模型来源”设为 **本地轻量模型**。本地推理引擎会从独立进程运行，适合低配电脑：

| 项目 | 说明 |
| --- | --- |
| 推理引擎 | 自动检测 Ollama（`127.0.0.1:11434`）、llama.cpp server（`127.0.0.1:8080`）、LM Studio（`127.0.0.1:1234`）与自定义本地服务地址 |
| 托管启动 | 检测到已安装的 Ollama 或 `llama-server` 后，可点击“启动本地模型”由 Nova ADE 启动并托管子进程（llama.cpp 默认端口 11435） |
| 停止托管 | 点击“停止托管服务”结束由应用启动的推理进程 |
| 模型下载 | 支持下载 GGUF 模型到 `<userData>/models/`，官方 HuggingFace 源失败时自动尝试 `hf-mirror.com` 镜像 |
| Ollama 拉取 | 检测到 Ollama 后可一键执行模型拉取 |

内置轻量模型目录：

| 模型 | 体积 | 最低内存建议 | 适用场景 |
| --- | --- | --- | --- |
| SmolLM2 135M Instruct | 约 105 MB | 1 GB | 超低配设备、简单任务与对话 |
| Qwen2.5-Coder 0.5B Instruct | 约 490 MB | 2 GB | 轻量推荐，代码能力较好 |
| Qwen2.5-Coder 1.5B Instruct | 约 1.1 GB | 4 GB | 4 GB 以上内存的均衡选择 |

相关配置项：`llmLocalEngine`（`auto` / `ollama` / `llamacpp` / `lmstudio` / `custom`）、`llmLocalUrl`、`llmLocalModel`、`llmLocalModelPath`、`llmLocalServerPath`、`llmLocalPort`（默认 11435）、`llmLocalContext`（默认 4096）、`llmLocalGpuLayers`（默认 0，纯 CPU）、`llmLocalAutoStart`。

> 说明：应用负责下载 GGUF 模型文件并托管启动推理服务，但不会自动安装 `llama-server` 可执行文件；使用 llama.cpp 路线前需自行安装 llama.cpp 并在设置中填写路径（或加入 `PATH`），或直接使用 Ollama（推荐）。

### 2. 在线 API

将“模型来源”切换为任一在线供应商，填写 Base URL（已预置默认值）、API Key 与模型名称即可。所有请求由主进程直接发往服务商，不经过第三方中转，渲染层不接触 API Key。

| 供应商 | 协议 | 默认 Base URL | 常用模型示例 |
| --- | --- | --- | --- |
| OpenAI | OpenAI 兼容 | `https://api.openai.com/v1` | `gpt-4o-mini`、`gpt-4.1-mini` |
| Anthropic Claude | Anthropic Messages | `https://api.anthropic.com` | `claude-sonnet-4-5` |
| Google Gemini | Gemini API | `https://generativelanguage.googleapis.com` | `gemini-2.5-flash` |
| DeepSeek | OpenAI 兼容 | `https://api.deepseek.com/v1` | `deepseek-chat`、`deepseek-reasoner` |
| 通义千问（DashScope） | OpenAI 兼容 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus`、`qwen2.5-coder-plus` |
| Moonshot Kimi | OpenAI 兼容 | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| 智谱 GLM | OpenAI 兼容 | `https://open.bigmodel.cn/api/paas/v4` | `glm-4-flash` |
| SiliconFlow 硅基流动 | OpenAI 兼容 | `https://api.siliconflow.cn/v1` | `Qwen/Qwen2.5-Coder-7B-Instruct` |
| OpenRouter | OpenAI 兼容 | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` |
| Groq | OpenAI 兼容 | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` |
| 自定义 | OpenAI 兼容 | 用户填写（支持到 `/v1` 或完整 `/chat/completions`） | 任意兼容服务 |

- 点击“连接测试”会先请求模型列表；若自定义服务未实现 `/models`，则自动以一次极小的对话请求探测连通性。
- 常用参数：`aiProvider`、`aiBaseUrl`、`aiApiKey`、`aiModel`、`aiTemperature`（默认 0.3）、`aiMaxTokens`（默认 2048）。
- 说明：由于本地小模型的上下文窗口有限，ADE 在历史消息超过 16 条时仅保留开头 2 条与末尾 12 条。

---

## 四、保留的 IDE 能力

### 1. 代码编辑

- Monaco Editor：语法高亮、括号配对与着色、自动缩进、代码折叠、当前行与选区匹配高亮、缩略图、粘性滚动。
- 约 80 种内置语言语法；JavaScript / TypeScript 语言服务由 Monaco Worker 提供并汇总到“问题”面板。
- 多标签、预览标签、未保存标记、右键菜单、双编辑组拆分、查找替换、转到行、转到符号、格式化文档。
- 智能代码片段、自动闭合配对、未保存文件保护。

### 2. 文件与工作区

- 打开本地文件夹、拖放打开；资源管理器树支持新建、重命名、删除、刷新、折叠、右键复制路径与系统文件管理器中显示。
- 外部文件变更监听与最近项目列表；`ssh://` 远程工作区对资源管理器、搜索、Git、终端与运行器透明可用。

### 3. 运行、调试与终端

| 语言 | 扩展名 | 运行方式 |
| --- | --- | --- |
| JavaScript | `.js` / `.mjs` / `.cjs` | `node` |
| TypeScript | `.ts` | 本地 `typescript` 编译后交给 `node` |
| Python | `.py` | `python3` / `python` |
| C / C++ | `.c` / `.cpp` / `.cc` | `gcc` / `g++` 编译后执行 |
| Go | `.go` | `go run` |
| Java | `.java` | `javac` + `java` |
| Rust | `.rs` | `rustc` 编译后执行 |
| Shell | `.sh` | `bash` / `sh` |

- 运行当前文件（`Ctrl+F5`）输出至底部“输出”面板；扩展页可扫描 44 种本机语言与工具链状态。
- JavaScript / TypeScript 断点调试基于 Node.js Inspector 协议：支持断点、单步、调用栈、作用域变量、监视与调试控制台求值。
- 集成终端基于 xterm.js + node-pty，支持多终端、清空、终止、调整高度与最大化；Windows 优先使用 ConPTY（不可用时回退 WinPTY）。

### 4. 搜索、Git 与 SSH 远程开发

- 工作区全文搜索与替换：区分大小写、全词、正则、包含 / 排除路径。
- Git：初始化仓库、查看更改、单文件/全部暂存与取消暂存、提交、提交历史、分支创建/切换/删除、合并与冲突检测/中止、丢弃更改、提交详情卡片、提交文件只读 Diff、工作区文件双栏 Diff、拉取、推送与获取远程。
- SSH 远程开发：支持密码、私钥（含口令）与 ssh-agent；密码与口令仅保存在本次会话内存中，不写入配置文件；提供远程目录浏览、远程工作区、远程终端、远程运行、远程 Git 与远程搜索。

### 5. VS Code VSIX 扩展兼容

- 扩展页支持安装标准 `.vsix` 包，由主进程纯 JavaScript 解包并解析 `contributes`；安装后即时生效并可启用 / 停用 / 移除。
- 支持的声明式贡献点：`languages`（语言与扩展名）、`grammars`（TextMate 语法转 Monaco Monarch 规则）、`snippets`、`themes`、`keybindings`、`commands`（注册到命令面板并给出兼容提示）。
- **兼容边界**：Nova ADE 2.0 仍采用声明式兼容方式，不加载 VSIX 内的 Node.js 扩展宿主代码，也不启动外部 LSP 服务器或 DAP 调试适配器。纯语言定义、语法高亮、片段、主题、快捷键类扩展可直接使用；依赖扩展宿主进程的智能补全或调试类扩展仅提供语言注册与静态高亮。

### 6. JSON 配置中心、主题、快捷键与代码片段

通过“文件 → JSON 配置中心…”或设置页入口打开，左侧列出 6 个配置文件并用 Monaco JSON 编辑器实时编辑，保存前进行语法校验：

| 文件 | 内容 |
| --- | --- |
| `settings.json` | 外观、编辑器、终端、ADE 模型与步数等全部设置 |
| `keybindings.json` | 自定义快捷键 |
| `themes.json` | 自定义主题（Monaco 配色 + 界面 CSS 变量） |
| `snippets.json` | 自定义代码片段 |
| `locales.json` | 自定义界面语言与翻译覆盖 |
| `remote.json` | SSH 主机档案（不含密码与私钥口令） |

- 配置文件统一存放于 `<userData>/config/`，首次启动自动生成默认文件，并可将 1.0 的用户数据迁移至新结构；修改即时生效，无需重启。
- 配置中心支持“格式化”“恢复默认”“保存并应用”“打开配置文件夹”“导出配置备份…”“导入配置备份…”“同步到文件夹”“从文件夹恢复”。
- 备份文件为单个 JSON（`format: nova-ade-config-backup`），包含全部 6 个配置文件；文件夹同步写入同步目录下的 `NovaADE-config/`（读取时兼容旧 `NovaCode-config/` 目录），可将同步目录指向 OneDrive、坚果云、iCloud 等云盘目录。

### 7. 界面语言与自定义语言

- 内置简体中文（`zh-CN`，默认）、English（`en-US`）与日本語（`ja-JP`），可在“设置 → 界面语言”或“文件 → 切换界面语言…”即时切换。
- 自定义语言：在 `locales.json` 的 `customLocales` 中通过 `extends` 继承任一内置语言并覆盖 `strings`；在 `overrides` 中按语言 ID 覆盖内置或自定义语言的任意文案。

### 8. 常用快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl+Shift+A` | 打开 / 切换 Nova ADE 任务控制台 |
| `Ctrl+Shift+T` | 打开 ADE 任务列表 |
| `Ctrl+Shift+P` / `F1` | 命令面板 |
| `Ctrl+P` / `Ctrl+E` | 快速打开文件（支持 `:行号`、`@符号`、`>`命令） |
| `Ctrl+S` / `Ctrl+Shift+S` / `Ctrl+Alt+S` | 保存 / 另存为 / 全部保存 |
| `Ctrl+N` / `Ctrl+O` / `Ctrl+W` | 新建文件 / 打开文件 / 关闭当前标签 |
| `Ctrl+B` / `Ctrl+J` / `` Ctrl+` `` | 切换侧边栏 / 面板 / 集成终端 |
| `Ctrl+Shift+E` / `F` / `G` / `D` / `X` | 资源管理器 / 搜索 / 源代码管理 / 运行和调试 / 扩展 |
| `Ctrl+\` | 拆分 / 取消拆分编辑器 |
| `Ctrl+1` / `Ctrl+2` / `Ctrl+Tab` | 聚焦主编辑组 / 侧编辑组 / 下一个标签 |
| `Ctrl+,` / `Ctrl+Shift+O` / `Ctrl+G` | 设置 / 打开文件夹 / 转到行 |
| `F5` / `Shift+F5` / `Ctrl+Shift+F5` | 开始或继续调试 / 停止调试 / 重新启动调试 |
| `Ctrl+F5` / `F6` | 运行当前文件 / 暂停调试 |
| `F9` / `F10` / `F11` / `Shift+F11` | 切换断点 / 单步跳过 / 单步进入 / 单步跳出 |
| `F8` / `Shift+F8` | 下一个 / 上一个问题 |
| `Ctrl+F` / `Ctrl+H` / `Ctrl+/` | 编辑器内查找 / 替换 / 切换行注释 |
| `Shift+Alt+F` | 格式化文档 |

快捷键可在 `keybindings.json` 中自定义，格式为 `{ "key": "ctrl+alt+k", "command": "app.configCenter", "when": "" }`；自定义键位优先于内置键位，并即时显示在命令面板与“帮助 → 键盘快捷键参考”中。

---

## 五、JSON 配置示例

以下示例位于 `<userData>/config/`。

### 1. `settings.json`（节选）

```json
{
  "theme": "nova-dark",
  "accent": "#7c6cff",
  "uiLanguage": "zh-CN",
  "fontSize": 14,
  "tabSize": 2,
  "autoSave": "off",
  "terminalShell": "",
  "explorerExclude": ["node_modules", ".git", ".DS_Store"],
  "aiProvider": "local",
  "aiBaseUrl": "",
  "aiApiKey": "",
  "aiModel": "",
  "aiTemperature": 0.3,
  "aiMaxTokens": 2048,
  "llmLocalEngine": "auto",
  "llmLocalUrl": "",
  "llmLocalModel": "qwen2.5-coder:0.5b",
  "llmLocalModelPath": "",
  "llmLocalServerPath": "",
  "llmLocalPort": 11435,
  "llmLocalContext": 4096,
  "llmLocalGpuLayers": 0,
  "llmLocalAutoStart": true,
  "adeMaxSteps": 12,
  "configSyncDir": ""
}
```

使用在线 API 时，`aiProvider` 可设为 `openai`、`anthropic`、`gemini`、`deepseek`、`qwen`、`moonshot`、`zhipu`、`siliconflow`、`openrouter`、`groq` 或 `custom`，并填写 `aiBaseUrl`、`aiApiKey`、`aiModel`。

### 2. `keybindings.json`

```json
{
  "version": 1,
  "bindings": [
    { "key": "ctrl+alt+k", "command": "app.configCenter", "when": "" },
    { "key": "ctrl+alt+n", "command": "file.new", "when": "" }
  ]
}
```

### 3. `themes.json`

```json
{
  "version": 1,
  "themes": [
    {
      "id": "ocean-night",
      "name": "Ocean Night",
      "base": "vs-dark",
      "ui": {
        "--bg": "#0b1f2a",
        "--bg-sidebar": "#091821",
        "--bg-panel": "#0d2430",
        "--border": "#16384a",
        "--text": "#d6e6ef"
      },
      "colors": {
        "editor.background": "#0b1f2a",
        "editor.foreground": "#d6e6ef",
        "editorCursor.foreground": "#33d6ff"
      },
      "rules": [
        { "token": "keyword", "foreground": "7fd1ff" },
        { "token": "string", "foreground": "ffd27f" }
      ]
    }
  ]
}
```

`base` 可填 `vs-dark` 或 `vs`；也兼容 VS Code 风格 `tokenColors`。

### 4. `snippets.json`

```json
{
  "version": 1,
  "snippets": {
    "javascript": [
      { "prefix": "nlog", "body": "console.log(${1:value});", "description": "打印调试日志" }
    ]
  }
}
```

### 5. `locales.json`

```json
{
  "version": 1,
  "customLocales": [
    {
      "id": "fr-FR",
      "label": "Français",
      "extends": "en-US",
      "strings": {
        "menu.file": "Fichier",
        "menu.edit": "Édition"
      }
    }
  ],
  "overrides": {
    "zh-CN": { "menu.configCenter": "JSON 配置中心…" }
  }
}
```

### 6. `remote.json`

```json
{
  "version": 1,
  "profiles": [
    {
      "id": "remote-a1b2c3d4",
      "name": "开发机",
      "host": "192.168.1.20",
      "port": 22,
      "username": "dev",
      "authType": "password",
      "privateKeyPath": "",
      "remotePath": "/home/dev/project"
    }
  ]
}
```

`authType` 可选 `password`、`privateKey`、`agent`；密码与私钥口令不落盘。

---

## 六、技术架构

```
┌───────────────────────────────────────────────────────────────────────┐
│                     Electron 主进程 (Node.js)                          │
│  electron/main.js                                                     │
│  ├─ 窗口 / 生命周期 / 单实例锁 / 无边框标题栏 / IPC 路由                │
│  ├─ AgentManager (electron/services/agent.js)                         │
│  │   ├─ 自主任务循环、7 个工具、JSON 协议解析与纠正                     │
│  │   ├─ 权限请求 / 危险命令拦截 / 路径沙箱                              │
│  │   └─ 检查点快照、Diff、回滚、会话持久化 (ade-sessions.json)          │
│  ├─ LLMService (electron/services/llm.js)                             │
│  │   ├─ 12 个供应商目录、连接测试、模型列表、流式输出                    │
│  │   ├─ 本地引擎检测、GGUF 下载、托管启动 Ollama / llama-server         │
│  │   └─ 独立子进程运行推理，主进程异步转发事件与日志                     │
│  └─ 服务层：store · files · search · git · terminal · runner ·        │
│      debugger · config · extensions · remote                          │
│                         ▲ contextBridge (preload.js)                  │
│                         │ window.nova 安全 API（含 api.ade / llm）      │
├─────────────────────────┼─────────────────────────────────────────────┤
│                  渲染进程 (Chromium / 原生 JavaScript)                  │
│  src/main.js  — 应用装配、状态管理、事件总线、配置加载与应用             │
│  ├─ ade/ade.js         Nova ADE 任务控制台、时间线、计划、变更、Diff     │
│  ├─ views/ade-tasks.js 左侧 ADE 任务列表                               │
│  ├─ ai/providers.js    供应商元数据与渲染层状态解析                     │
│  ├─ core/              icons · utils · theme · files · workspace ·    │
│  │                     commands · i18n · extensions-runtime            │
│  ├─ editor/            monaco · editor · palette · snippets           │
│  ├─ ui/                logo · overlays · sidebar · activitybar ·      │
│  │                     titlebar · statusbar                           │
│  ├─ views/             welcome · explorer · search · scm · run ·      │
│  │                     extensions · settings · config-center · remote │
│  ├─ panel/             terminal (xterm.js) · panel                    │
│  └─ styles/            base · layout · editor · views · ade · …       │
└───────────────────────────────────────────────────────────────────────┘
```

- **渲染层**：原生 JavaScript（ES Modules），无前端框架；Vite 负责开发服务器与生产构建（`base: './'`，输出 `dist/`）。
- **ADE 与 UI 分离**：智能体循环、工具执行、权限等待、LLM 网络请求和本地推理进程全部运行在 Electron 主进程及其子进程中，渲染层只负责展示与交互；主进程通过 `ade:event`、`ade:state`、`ade:list`、`ade:permission`、`fs:changed` 推送状态。
- **编辑器**：Monaco Editor 及 JSON / CSS / HTML / TypeScript Worker 以 `?worker` 打包；VSIX 动态注册语言通过 Monarch 提供词法高亮。
- **终端**：xterm.js + `@xterm/addon-fit` / `search` / `web-links`；主进程使用 `node-pty` 创建本地 PTY，远程终端通过 `ssh2` Shell 通道。
- **调试**：主进程通过 `ws` 连接 Node.js Inspector WebSocket，转发 `Debugger.*` 与 `Runtime.*` 协议事件。
- **SSH 远程**：`ssh2` 提供连接、SFTP 读写与远程命令；`ssh://` 工作区由 `RemoteManager` 统一分发。
- **VSIX 解析**：`electron/services/extensions.js` 内置纯 JavaScript ZIP 读取器（stored / deflate），`src/core/extensions-runtime.js` 应用贡献点。
- **配置管理**：`ConfigManager` 统一管理 `config/` 下 6 个 JSON 文件，提供默认值生成、原子写入、校验、备份导入导出与文件夹同步。
- **安全边界**：`contextIsolation: true`、`nodeIntegration: false`；`preload.js` 仅暴露白名单 API；生产环境通过自定义 `nova://` 协议加载 `dist/`；SSH 密码与私钥口令不落盘；API Key 只保存在本机 `config/settings.json`。

### 目录结构

```
NovaCode/
├─ build/                   打包图标（icon.png、icon.ico）
├─ demo-workspace/          内置示例项目（任务管理面板）
├─ dist/                    Vite 生产构建产物
├─ electron/
│  ├─ main.js               主进程入口、ADE 与 LLM 服务装配、IPC
│  ├─ preload.js            预加载脚本（window.nova，含 api.ade / llm）
│  └─ services/
│     ├─ agent.js           ADE 自主智能体引擎（工具、权限、检查点、会话）
│     ├─ llm.js             本地/在线 LLM 服务（12 供应商、下载、托管）
│     └─ store · files · search · git · terminal · runner · debugger
│        · config · extensions · remote
├─ scripts/
│  ├─ smoke-test.mjs        端到端冒烟测试（30 项，含 mock LLM）
│  ├─ ade-engine-check.cjs  AgentManager 独立回归检查（mock LLM）
│  ├─ postinstall.cjs       node-pty 原生模块安装处理
│  └─ make-icon.py          由品牌 SVG 生成图标
├─ src/
│  ├─ main.js               渲染层应用装配
│  ├─ ade/ade.js            Nova ADE 任务控制台
│  ├─ ai/providers.js       LLM 供应商元数据
│  ├─ views/ade-tasks.js    左侧 ADE 任务列表
│  ├─ core/ · editor/ · ui/ · views/ · panel/ · styles/
├─ index.html
├─ vite.config.js
├─ package.json
└─ README.md
```

---

## 七、环境要求与快速开始

### 1. 环境要求

- **Node.js**：20.19+ 或 22.12+（Vite 8 要求）
- **npm**：9 及以上
- **操作系统**：Windows 10/11 x64 或主流 Linux 桌面发行版（x64）
- **可选工具链**：Python 3、GCC / G++、Go、JDK、Rust 等，可在“扩展”页查看工具链扫描结果
- **Git**：使用源代码管理功能时需要（建议 2.30+）
- **SSH 远程开发**：远端需运行 SSH 服务并支持 SFTP
- **本地模型（可选）**：安装 Ollama（推荐）或 llama.cpp 的 `llama-server`；在线 API 无需本地推理环境

### 2. 安装与启动

```bash
cd NovaCode
npm install
npm run dev      # Vite 开发服务器 + Electron，支持热更新
# 或
npm start        # 构建生产资源并启动 Electron
```

若 Electron 二进制下载受限，可设置 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 后执行 `node node_modules/electron/install.js`。

### 3. 测试

```bash
npm run smoke                    # 完整冒烟测试：mock LLM 驱动真实 Electron
node scripts/ade-engine-check.cjs  # AgentManager 独立检查
```

冒烟测试使用隔离的临时用户数据目录，并在本地启动一个 OpenAI 兼容的 mock LLM 服务（默认端口 19433），自动驱动真实界面完成 30 项检查：

1. Electron 启动并建立调试连接；
2. 渲染进程初始化完成与欢迎页显示；
3. 打开内置示例项目；
4. Monaco 打开并加载 `src/app.js`；
5. LLM 服务：本地/在线供应商目录与连接测试；
6. ADE 控制台与任务列表界面；
7. ADE 自主任务：规划 → 读取 → 修改 → 写入 → 执行命令 → 最终汇报（包含 `ask` 模式权限弹窗确认、文件改动与工具卡验证）；
8. ADE 变更 Diff 视图与检查点回滚（含删除新建文件）；
9. ADE 任务取消；
10. 快速打开（命令面板 → 文件）；
11. 工作区搜索；
12. 运行当前文件并输出到面板；
13. 调试：命中断点并暂停；
14. 调试：单步并求值；
15. 调试：继续运行并干净退出；
16. 集成终端真实 PTY 回显；
17. JSON 配置中心窗口（6 个配置文件）；
18. 自定义快捷键 / 主题 / 片段即时生效；
19. 远程主机配置与侧栏视图；
20. 配置备份同步到 `NovaADE-config` 并恢复；
21. 界面语言切换：中文 / English / 日本語 / 自定义语言；
22. VSIX 安装与解析（语言 / 语法 / 片段 / 主题 / 快捷键 / 命令）；
23. VSIX 运行时生效；
24. VSIX 移除与工具链扫描；
25. Git 暂存、提交与分支切换；
26. Git 合并冲突检测与中止合并；
27. Git 提交详情与提交文件对比；
28. Git 干净合并与删除分支；
29. Git 界面：提交详情卡片与文件对比标签；
30. 运行期无未捕获脚本错误。

> 说明：VSIX 测试使用脚本内置的纯 JavaScript ZIP 生成器动态构造最小扩展包，不依赖网络与额外文件；Git 测试在临时目录创建独立仓库，不影响示例项目。可使用 `NOVACODE_KEEP_TMP=1` 保留临时目录与日志。

在 Windows 上可用 `NOVACODE_SMOKE_EXE` 指向打包后的可执行文件进行验证：

```powershell
$env:NOVACODE_SMOKE_EXE = "release\win-unpacked\Nova ADE.exe"
npm run smoke
```

---

## 八、打包桌面应用

打包配置位于 `package.json` 的 `build` 字段，使用 **electron-builder 26**；图标资源位于 `build/icon.png` 与 `build/icon.ico`。

### 1. Windows 打包

在 Windows x64 环境下执行：

```powershell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
$env:npm_config_registry="https://registry.npmmirror.com"
$env:CSC_IDENTITY_AUTO_DISCOVERY="false"
npm run dist:win
```

在 `release/` 下生成：

- `NovaADE-2.0.0-setup.exe`（NSIS 安装程序，支持选择安装目录、创建桌面与开始菜单快捷方式）
- `NovaADE-2.0.0-portable.exe`（免安装便携版）
- `win-unpacked/`（未打包的调试目录）

### 2. Linux 打包

```bash
npm run dist:linux
```

在 `release/` 下生成 AppImage 与 `tar.gz` 便携包（可执行文件名 `nova-ade`）。

### 3. 仅生成未打包目录

```bash
npm run pack:dir
```

打包时会自动将 `demo-workspace/` 复制到安装包的 `resources/demo-workspace`，作为“打开示例项目”的内置来源。Windows 终端默认优先使用 ConPTY；受限会话无法启动 ConPTY 时自动改用 `node-pty` 自带的 WinPTY 预编译后端。

---

## 九、内置示例项目

首次启动后，在欢迎页点击“打开示例”或将示例复制到系统“文档”目录下的 `NovaCode-Demo` 并打开。示例项目包含 `src/app.js`、`src/store.js`、`src/utils.js`、`tests/store.test.js`、`styles/dashboard.css`、`examples/hello.py`、`examples/stats.c` 等文件，可用于体验：

- **ADE 任务**：在任务控制台输入“审查 `src/store.js` 并补齐边界测试”，或“把 `hello.py` 增加命令行参数并运行验证”，观察计划、工具、命令与最终汇报；在变更列表中查看 Diff 并测试回滚。
- **运行与调试**：`Ctrl+F5` 运行 `src/app.js`；在第 99 行设置断点后按 `F5` 调试，查看 `budget`、`store` 等作用域变量。
- **测试与 Git**：在终端执行 `node --test tests/store.test.js`；在源代码管理面板完成暂存、提交、分支、合并与提交 Diff。
- **搜索**：`Ctrl+Shift+F` 搜索 `TaskStore` 可得到 4 个文件共 15 处匹配。

---

## 十、数据目录与环境变量

| 平台 | 用户数据目录（默认） |
| --- | --- |
| Windows | `%APPDATA%\Nova ADE` |
| Linux | `~/.config/Nova ADE` |

```
<userData>/
├─ config/
│  ├─ settings.json       全部设置（含界面语言、主题、LLM 配置、ADE 步数）
│  ├─ keybindings.json    自定义快捷键
│  ├─ themes.json         自定义主题
│  ├─ snippets.json       自定义代码片段
│  ├─ locales.json        自定义语言与翻译覆盖
│  └─ remote.json         SSH 主机档案（不含密码）
├─ ade-sessions.json      ADE 任务会话、计划、事件、变更与汇报（最近 50 条）
├─ ade-checkpoints/       每个任务的检查点快照与 manifest.json
├─ models/                已下载的 GGUF 本地模型
├─ logs/local-llm.log     本地托管模型服务日志
├─ extensions/            已安装的 VSIX 扩展与规范化清单
├─ workspace-store.json   窗口、最近项目与上次工作区状态
└─ workspace/             默认工作区数据
```

调试 / 自动化测试可用的环境变量：

| 变量 | 作用 |
| --- | --- |
| `NOVACODE_USER_DATA` | 指定用户数据目录（隔离测试） |
| `NOVACODE_DEMO_DIR` | 指定“打开示例项目”的复制目标目录 |
| `NOVACODE_ALLOW_MULTI` | 允许同一用户数据目录启动多个实例 |
| `NOVACODE_SMOKE_EXE` | 指定冒烟测试驱动的已打包可执行文件 |
| `NOVACODE_MOCK_LLM_PORT` | 冒烟测试 mock LLM 服务端口（默认 19433） |
| `VITE_DEV_SERVER_URL` | 开发模式下加载 Vite 开发服务器地址 |

---

## 十一、已知边界与说明

- **ADE 依赖模型能力**：本地 0.5B / 1.5B 级轻量模型适合简单文件操作与短任务，复杂多文件重构建议使用在线 API 或更大参数模型；模型输出不符合 JSON 协议时 ADE 会纠正 2 次，仍失败则将文本作为最终回答。
- **ADE 权限与回滚范围**：`full-auto` 会跳过文件与命令的交互确认（危险命令黑名单仍生效），请仅在可信工作区使用；回滚仅作用于 ADE 记录并修改过的文件，不撤销任务之外由用户、终端或外部程序产生的改动。
- **本地模型运行前提**：应用可下载 GGUF 模型并托管启动 Ollama / `llama-server`，但需用户预先安装对应推理引擎；本地推理的实际速度取决于 CPU、内存与 GPU 层数配置。
- **在线 API**：Anthropic 与 Gemini 走各自原生接口，其余供应商走 OpenAI 兼容接口；实际可用模型以服务商账号权限为准。
- **断点调试**目前支持 JavaScript 与 TypeScript（基于 Node.js Inspector）；其他语言可通过“运行当前文件”执行并查看输出。
- **VSIX 兼容范围**为声明式贡献点，不执行扩展宿主代码，也不启动外部 LSP / DAP 进程；依赖扩展宿主的扩展仅提供语言注册与静态高亮。
- **SSH 远程开发**的远程工作区批量替换暂未支持（可使用集成终端或编辑器单文件替换）；连接依赖远端启用 SFTP 子系统。
- **Git 拉取 / 推送**需要工作区配置远程仓库与凭据；SSH 远程工作区使用远端主机的凭据与配置。
- **自定义语言覆盖范围**：界面语言覆盖标题栏菜单、活动栏、面板标签、状态栏、欢迎页、设置页、扩展页、配置中心、远程开发视图及主要命令标题；部分动态提示文本仍以中文显示，可在 `locales.json` 的 `overrides` 中补充。
- **打包体积**：Electron 与 Monaco 会显著增大安装包体积，属正常现象。

---

## 十二、许可证

本项目采用 **MIT License**，可自由用于学习、修改与分发。