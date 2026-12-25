# NovaCode

**NovaCode** 是一款基于 **Electron + Vite + 原生 JavaScript** 构建的全功能桌面集成开发环境（IDE）。它集成 Monaco Editor、xterm.js、node-pty、Node.js Inspector、ssh2 与 VS Code 扩展兼容层，在统一的现代化界面中提供代码编辑、多语言运行、断点调试、Git 协作、全局搜索、集成终端、问题诊断、SSH 远程开发、VS Code 扩展（VSIX）安装、JSON 配置中心与 AI 编程助手等完整能力。

- 产品名称：NovaCode
- 当前版本：1.1.0
- 应用标识：`com.novacode.ide`
- 支持平台：Windows 10/11（x64）、Linux（x64）
- 界面语言：简体中文、English、日本語，并支持通过 `locales.json` 自定义语言与翻译覆盖

---

## 一、功能特性

### 1. 代码编辑

- 基于 **Monaco Editor**，具备语法高亮、语义高亮、括号配对、自动缩进、代码折叠、当前行高亮、选区匹配高亮、缩略图（Minimap）、粘性滚动与括号对着色。
- 内置约 80 种语言的语法定义，覆盖 JavaScript、TypeScript、JSON、HTML、CSS/SCSS/LESS、Python、C/C++、Go、Java、Rust、Shell、Markdown、SQL、XML、YAML、P-Lang，以及 Kotlin、Scala、F#、Clojure、Elixir、Julia、GraphQL、Protobuf、Solidity、VB、Pascal、Tcl、CoffeeScript、HCL、SystemVerilog、WGSL、Cypher、SPARQL、PGSQL、MySQL、Redis、reStructuredText、Pug、ABAP、Apex、Liquid、Twig、Handlebars、Razor、Scheme、Bicep、Azure CLI、MIPS、TypeSpec、DAX、Freemarker、M3、Q#、Pascaligo、Cameligo、Lexon、Flow9、Postiats、Sophia、ECL、CSP、SB、ST、PLA 等语言；安装 VSIX 扩展后可继续动态扩展语言集合。
- JavaScript / TypeScript 语言服务由 Monaco 内置 Worker 提供，实时给出语法与类型诊断，并汇总至“问题”面板。
- 多标签编辑：支持预览标签、未保存修改标记、右键菜单（关闭、关闭其他、关闭右侧、复制路径、在文件夹中显示等）。
- 双编辑组拆分：可在主区域与侧区域并排编辑，支持在编辑组之间聚焦与切换。
- 智能代码片段（Snippets）：内置 JavaScript、TypeScript、Python、CSS、HTML、Markdown 等常用前缀片段，支持通过 `snippets.json` 与 VSIX 扩展追加任意语言的片段。
- 智能配对与自动闭合：可在“扩展”中按需启用或停用。
- 撤销 / 重做、查找 / 替换、转到行、转到符号、添加下一个匹配项、格式化文档（JavaScript / TypeScript / JSON / CSS / HTML）。
- 未保存文件保护：关闭标签、关闭分组、关闭窗口前均会提示保存。

### 2. 文件与工作区

- 打开本地文件夹作为工作区，支持将文件夹直接拖入窗口打开。
- 资源管理器树形浏览：新建文件、新建文件夹、重命名、删除、刷新、折叠 / 展开全部、右键菜单、复制路径、在系统文件管理器中显示。
- 文件变更监听：外部创建、修改、删除文件后自动刷新资源管理器，并在编辑器中同步磁盘内容。
- 最近打开项目列表与上次工作区自动恢复。
- 文件读写均通过预加载脚本暴露的安全 IPC 通道完成，渲染进程不直接访问 Node.js 或文件系统。
- 支持打开 `ssh://` 远程工作区，资源管理器、搜索、源代码管理、集成终端与运行器对远程工作区透明可用（详见“SSH 远程开发”一节）。

### 3. 多语言运行与集成终端

- **运行当前文件**（`Ctrl+F5`）：根据扩展名自动选择运行时并执行，输出实时写入底部“输出”面板，支持停止运行与重新运行。

  | 语言 | 扩展名 | 运行方式 |
  | --- | --- | --- |
  | JavaScript | `.js` / `.mjs` / `.cjs` | `node` |
  | TypeScript | `.ts` | 优先使用本地 `typescript` 编译后交给 `node` |
  | Python | `.py` | `python3` / `python` |
  | C / C++ | `.c` / `.cpp` / `.cc` | `gcc` / `g++` 编译到临时目录后执行 |
  | Go | `.go` | `go run` |
  | Java | `.java` | `javac` + `java` |
  | Rust | `.rs` | `rustc` 编译到临时目录后执行 |
  | Shell | `.sh` | `bash` / `sh` |
  | P-Lang | `.p` | `pcc <file>` |

- **集成终端**：基于 xterm.js 与 node-pty，提供真实伪终端交互体验。支持新建、切换、终止、清空终端，支持面板拖动调整高度与最大化，终端标签会显示进程退出状态。
- 默认 Shell：Windows 使用 PowerShell，Linux / macOS 使用 `bash`，可在设置中指定自定义 Shell 路径。
- 扩展页提供“语言与工具链扫描”，自动探测本机 45 种常用语言工具链与命令行程序（Node.js、npm、pnpm、Yarn、Bun、Deno、tsc、Python、pip、GCC、G++、Clang、Make、CMake、GDB、Rust、Cargo、Go、Java、javac、Maven、Gradle、Kotlin、Scala、.NET、PHP、Ruby、Lua、Perl、R、Swift、Dart、Flutter、Zig、Julia、Elixir、GHC、pcc、Git、Bash、PowerShell、Docker、kubectl、Terraform、OpenSSH 等），显示安装状态与版本号，用于判断当前工作区支持的语言与工具链。

### 4. 断点调试（JavaScript / TypeScript）

- 基于 **Node.js Inspector Protocol**（`--inspect-brk`）实现真实断点调试，由主进程 `electron/services/debugger.js` 统一管理调试会话。
- 在编辑器行号左侧点击或按 `F9` 即可切换断点；断点按文件持久化保存。
- 支持继续（`F5`）、暂停（`F6`）、单步跳过（`F10`）、单步进入（`F11`）、单步跳出（`Shift+F11`）、重新启动（`Ctrl+Shift+F5`）与停止（`Shift+F5`）。
- 调试侧栏提供调用栈、局部 / 闭包 / 模块作用域变量查看与表达式监视（Watch）。
- 调试控制台支持在当前暂停栈帧中执行表达式求值，实时查看输出并回显结果。
- 程序运行结束后自动断开调试连接，正确回收子进程并显示退出码。

### 5. 搜索与替换

- 工作区全文搜索（`Ctrl+Shift+F`）：支持区分大小写、全词匹配、正则表达式、包含 / 排除路径过滤。
- 搜索结果按文件分组，高亮匹配片段，点击结果直接跳转到对应文件与位置。
- 支持工作区替换与单条替换（保留大小写/正则捕获替换），替换前可预览结果。
- 编辑器内查找 / 替换由 Monaco 原生提供（`Ctrl+F` / `Ctrl+H`）。
- 远程工作区通过 SSH 在远端执行 `grep` 完成搜索，结果结构与本地一致。

### 6. 源代码管理（Git）

- 自动检测工作区 Git 仓库状态，未初始化时可一键初始化（`git init -b main`）。
- 查看工作区更改，按“暂存的更改 / 更改”分组；支持单文件暂存、取消暂存与全部暂存 / 取消暂存。
- 提交说明输入框，支持 `Ctrl+Enter` 快速提交；提交后自动刷新状态与历史。
- 提交历史时间线、分支列表、切换分支、新建分支、删除本地分支、拉取、推送、获取远程更新。
- **分支合并**：可将任意其他本地分支合并到当前分支；产生冲突时，顶部显示合并状态横幅与冲突文件数量，冲突文件在“更改”列表中以醒目标记展示，可中止合并（`git merge --abort`），也可解决冲突后暂存并提交完成合并。
- **提交详情**：点击历史中的任意提交，展开提交详情卡片，展示提交标题、短哈希、作者、日期、父提交、引用与提交说明，并列出该提交涉及的全部变更文件（对合并提交按第一父提交比较）。
- **提交文件对比**：点击提交详情中的文件，可在编辑器区域打开只读 Diff 标签，对比“父提交版本”与“该提交版本”，标签与面包屑显示提交哈希、提交标题与文件变更状态。
- 工作区文件差异（Diff）对比视图：点击更改文件可在编辑器区域打开双栏 Diff。
- 丢弃更改（Discard）与 Git 输出面板。
- 若本机未配置 Git 用户信息，将给出明确提示，需先执行 `git config --global user.name` 与 `user.email`。
- 对 `ssh://` 远程工作区，Git 操作通过 SSH 在远端执行，本地无需克隆仓库。

### 7. SSH 远程开发

- 位于活动栏的 **远程开发** 视图，支持添加、编辑、删除 SSH 主机档案；每台主机可配置名称、地址、端口、用户名、认证方式（密码 / 私钥 / ssh-agent）、私钥路径与默认远程目录。
- 连接时按需输入密码或私钥口令，**密码与口令仅保存在内存中用于本次连接，不会写入任何配置文件**。
- 连接成功后建立 SSH 与 SFTP 双通道：
  - 远程目录浏览器：浏览远程目录，点击远程文件直接在编辑器中打开并保存；
  - 打开远程文件夹：将 `ssh://<档案ID>/<绝对路径>` 作为远程工作区，资源管理器、编辑器读写、全局搜索、Git、集成终端与运行器全部切换到远端执行；
  - 远程终端：在远端申请 PTY 并启动登录 Shell（xterm.js 交互）；
  - 远程运行：通过 `/bin/sh -lc` 在远端执行当前文件，输出回传至“输出”面板；
  - 远程 Git：在远端执行 `git status / add / commit / merge / branch / log / diff` 等命令，并读取远端工作区文件生成差异；
  - 远程搜索：通过远端 `grep` 检索，结果可点击跳转。
- 远程路径统一采用 `ssh://<encodeURIComponent(档案ID)>/<绝对路径>` 形式，由主进程路由至 `RemoteManager` 处理。
- 应用退出时自动断开所有远程连接并关闭远程终端与运行进程。

### 8. VS Code 扩展（VSIX）兼容

- 扩展页面提供 **“安装 VSIX 扩展…”**：选择任意标准 `.vsix` 扩展包（ZIP 格式），由主进程纯 JavaScript 解包并解析 `extension/package.json` 的 `contributes` 字段，规范化后写入用户数据目录 `extensions/<发布者>.<扩展名>-<版本>/nova-extension.json`。
- 支持以下声明式贡献点，并在安装或启用后即时生效：
  - **语言（languages）**：注册新的语言 ID、别名、扩展名与文件名匹配规则，Monaco 语言服务与自动检测同步识别；
  - **语法（grammars）**：读取 TextMate `.tmLanguage.json` 语法，转换为 Monaco Monarch 词法规则（支持 `match`、`begin/end`、`repository`、`include` 等常用结构，并对无法转换的规则提供关键字/字符串/注释兜底高亮）；
  - **代码片段（snippets）**：兼容 VS Code 的 `{ prefix, body, description }` 数组格式与对象映射格式，合并进对应语言的补全建议；
  - **主题（themes）**：读取颜色主题 JSON 的 `colors` 与 `tokenColors`，转换为 Monaco 主题与界面配色，登记到主题列表；
  - **快捷键（keybindings）**：合并到快捷键系统并在命令面板与快捷键参考中显示；
  - **命令（commands）**：以声明方式注册到命令面板，执行时给出兼容性提示。
- 已安装的 VSIX 扩展以卡片形式展示语言、语法、主题、片段、快捷键、命令徽章，可随时启用 / 停用或移除。
- 兼容性说明：NovaCode 以**声明式**方式兼容 VSIX，不运行扩展包内的 Node.js 扩展宿主代码（不加载 `main` 入口），因此依赖扩展宿主、LSP 客户端库或 DAP 调试适配器的扩展插件不会启动其后台进程；纯语言定义、语法、片段、主题、快捷键类扩展可直接使用。

### 9. JSON 配置中心、主题、快捷键与代码片段自定义

- 菜单“文件 → JSON 配置中心…”或设置页“打开 JSON 配置中心”，打开内置的 JSON 配置中心对话框：
  - 左侧列出 6 个配置文件：`settings.json`、`keybindings.json`、`themes.json`、`snippets.json`、`locales.json`、`remote.json`；
  - 右侧使用 Monaco JSON 编辑器实时编辑，保存前校验 JSON 语法，出错时在编辑器内标注位置并在状态栏提示；
  - 提供“格式化”“恢复默认”“保存并应用”“打开配置文件夹”“导出配置备份…”“导入配置备份…”“同步到文件夹”“从文件夹恢复”与快速切换界面语言。
- 配置文件统一存放在用户数据目录的 `config/` 下，首次启动自动生成默认配置，并自动将 1.0.0 的 `userData/settings.json` 迁移至 `config/settings.json`。
- 所有修改可在不重启应用的情况下即时生效；批量修改后主进程通过 `config:changed` 事件通知渲染层重新加载全部配置。
- 备份文件为单个 JSON 文件（`format: novacode-config-backup`），包含全部 6 个配置文件的完整内容，便于备份、迁移与多设备同步。
- 文件夹同步：将配置写入同步文件夹下的 `NovaCode-config/` 目录，或从该目录恢复；可将同步目录设为 OneDrive、坚果云、iCloud 等任意云盘目录，实现多设备配置同步。

各配置文件格式如下（示例见下文“JSON 配置格式”一节）：

| 文件 | 内容 |
| --- | --- |
| `settings.json` | 主题、强调色、界面语言、编辑器、保存、终端、AI 接口与资源管理器排除项等全部设置 |
| `keybindings.json` | `{ "version": 1, "bindings": [ { "key": "ctrl+alt+k", "command": "app.configCenter", "when": "" } ] }` |
| `themes.json` | `{ "version": 1, "themes": [ { "id": "主题ID", "name": "显示名称", "base": "vs-dark 或 vs", "ui": { "--bg": "#..." }, "colors": {}, "rules": [] } ] }` |
| `snippets.json` | `{ "version": 1, "snippets": { "javascript": [ { "prefix": "log", "body": "console.log($1)", "description": "..." } ] } }` |
| `locales.json` | `{ "version": 1, "customLocales": [ ... ], "overrides": { "zh-CN": { "key": "文本" } } }` |
| `remote.json` | `{ "version": 1, "profiles": [ { "id": "...", "name": "...", "host": "...", "port": 22, "username": "...", "authType": "password" } ] }` |

自定义主题除 Monaco 的 `colors` 与 `rules`（或 VS Code 风格的 `tokenColors`）外，还可通过 `ui` 字段覆盖界面 CSS 变量（如 `--bg`、`--bg-sidebar`、`--bg-panel`、`--border`、`--text` 等），实现编辑器与界面配色的统一定制。

### 10. 界面语言与自定义语言

- 内置三种界面语言：简体中文（`zh-CN`，默认）、English（`en-US`）与日本語（`ja-JP`）。
- 可在“设置 → 界面语言”、配置中心的语言选择按钮，或菜单“文件 → 切换界面语言…”中即时切换，设置持久化到 `settings.json` 的 `uiLanguage`。
- 自定义语言：在 `locales.json` 的 `customLocales` 中声明新的语言（通过 `extends` 继承内置语言，再在 `strings` 中覆盖任意翻译键）；在 `overrides` 中按语言 ID 覆盖内置语言的单条文案。
- 可选语言列表会同时出现在设置页、配置中心与语言切换对话框中。

### 11. Nova AI 编程助手

- 右侧独立 AI 面板，提供上下文标签（当前文件、选区、诊断问题、项目文件列表），可点击开关每一项上下文引用。
- **内置离线规则引擎**（默认）：无需网络与 API Key，即可完成：
  - 解释当前文件 / 选中代码的结构与主要逻辑；
  - 审查代码并给出改进建议；
  - 生成单元测试与代码片段；
  - 为代码补充注释；
  - 诊断问题（结合“问题”面板）并给出修复建议。
- **在线模型（可选）**：在“设置 → Nova AI 助手”或 AI 面板设置中填写 OpenAI 兼容接口的 Base URL、API Key 与模型名称（如 `gpt-4o-mini`、`deepseek-chat` 等），请求由主进程直接发送，不经过第三方服务器；若在线请求失败，将自动回退到离线引擎并提示原因。
- Markdown 回答渲染、代码块复制、将回答插入当前编辑器、重新生成回答、新对话与历史消息保留（当前会话内）。

### 12. 内置扩展模块、主题与设置

- 扩展页面集中管理所有内置模块：Nova AI 编程助手、智能代码片段、实时语法诊断、代码格式化、智能配对、P-Lang 语言支持等，可随时启用或停用；停用 AI 模块后 AI 面板与标题栏入口将同步隐藏。
- 内置三套主题：**Nova Dark**（深邃暗夜）、**Nova Light**（明亮清爽）、**Synthwave**（霓虹暗紫），并动态加载 `themes.json` 与 VSIX 扩展提供的自定义主题。
- 支持 7 种强调色预设与自定义颜色选择器。
- 设置页面：界面语言、外观、主题（含自定义主题标记）、强调色、界面缩放（80%–130%）、紧凑模式、编辑器字体大小、缩进宽度、自动换行、缩略图、行号、自动保存（关闭 / 延迟后保存 / 切换焦点时保存）、保存时格式化、括号对着色、粘性滚动、空白字符显示、终端字体与 Shell 路径、资源管理器排除项、AI 接口配置、JSON 配置中心入口、同步目录以及恢复默认设置。
- 所有设置与工作区状态自动持久化，重启后自动恢复。

### 13. 命令面板与快捷键

- 命令面板（`Ctrl+Shift+P` / `F1`）：统一搜索并执行全部命令，按分类展示。
- 快速打开（`Ctrl+P` / `Ctrl+E`）：按文件名搜索工作区文件；输入 `>` 切换命令模式，输入 `:` 跳转到指定行，输入 `@` 跳转到文件符号。
- 快捷键可通过 `keybindings.json` 自定义：配置项由 `key`（如 `ctrl+alt+k`、`shift+f6`、`ctrl+shift+p`）、`command`（命令 ID）与可选的 `when` 组成；`when` 为空或为 `global` 时全局生效，包含 `editor` / `textFocus` / `terminal` / `inputFocus` 时仅在对应上下文生效。自定义键位优先于内置键位，并实时显示在命令面板与“键盘快捷键参考”中。
- 常用快捷键：

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl+Shift+P` / `F1` | 打开命令面板 |
| `Ctrl+P` / `Ctrl+E` | 快速打开文件（支持 `:行号`、`@符号`、`>`命令） |
| `Ctrl+S` / `Ctrl+Shift+S` / `Ctrl+Alt+S` | 保存 / 另存为 / 全部保存 |
| `Ctrl+N` / `Ctrl+O` / `Ctrl+W` | 新建文件 / 打开文件 / 关闭当前标签 |
| `Ctrl+B` / `Ctrl+J` / `Ctrl+\`` | 切换侧边栏 / 面板 / 集成终端 |
| `Ctrl+Shift+E` / `F` / `G` / `D` / `X` | 资源管理器 / 搜索 / 源代码管理 / 运行和调试 / 扩展 |
| `Ctrl+Shift+A` | 切换 Nova AI 助手 |
| `Ctrl+\` | 拆分 / 取消拆分编辑器 |
| `Ctrl+1` / `Ctrl+2` / `Ctrl+Tab` | 聚焦主编辑组 / 侧编辑组 / 下一个标签 |
| `Ctrl+,` / `Ctrl+Shift+O` / `Ctrl+G` | 设置 / 打开文件夹 / 转到行 |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | 放大 / 缩小 / 重置界面缩放 |
| `F5` / `Shift+F5` / `Ctrl+Shift+F5` | 开始或继续调试 / 停止调试 / 重新启动调试 |
| `Ctrl+F5` / `F6` | 运行当前文件 / 暂停调试 |
| `F9` / `F10` / `F11` / `Shift+F11` | 切换断点 / 单步跳过 / 单步进入 / 单步跳出 |
| `F8` / `Shift+F8` | 下一个 / 上一个问题 |
| `Ctrl+F` / `Ctrl+H` / `Ctrl+/` | 编辑器内查找 / 替换 / 切换行注释 |
| `Shift+Alt+F` | 格式化文档 |
| `Ctrl+Shift+\`` | 新建终端 |
| `Ctrl+Shift+I` | 切换开发者工具 |
| `Ctrl+Alt+N` / `Ctrl+Alt+O` | 新建文件 / 打开文件夹（`keybindings.json` 默认自定义示例） |

> 菜单栏“帮助 → 键盘快捷键参考”可在应用内查看完整快捷键列表（含自定义与扩展提供的快捷键）。

### 14. 界面与交互细节

- 自定义无边框标题栏：品牌标识、菜单栏、命令中心、Nova AI 快捷入口、窗口最小化 / 最大化 / 关闭按钮；菜单文本随界面语言切换。
- 活动栏：资源管理器、搜索、源代码管理、运行和调试、远程开发、扩展、Nova AI 开关与设置入口。
- 底部状态栏：Git 分支、问题统计（错误 / 警告）、光标行列、缩进、换行符、语言模式、界面缩放、AI 状态、通知中心。
- 底部面板：问题、输出（按通道分流）、调试控制台、终端，支持调整大小与最大化。
- 全局消息提示（Toast）与通知中心；对话框、确认框支持键盘操作。
- 支持浅色、深色、霓虹及任意自定义主题间即时切换，CSS 变量驱动。

---

## 二、技术架构

```
┌──────────────────────────────────────────────────────────────────┐
│                      Electron 主进程 (Node.js)                    │
│  electron/main.js                                                │
│  ├─ 窗口 / 应用生命周期 / 单实例锁 / 无边框标题栏控制              │
│  ├─ IPC 处理器（文件、搜索、Git、终端 PTY、运行器、调试器、AI、     │
│  │              配置、扩展、远程开发）                             │
│  └─ 服务层 electron/services/                                     │
│      store · files · search · git · terminal · runner ·          │
│      debugger · ai · config · extensions · remote                │
│                         ▲  contextBridge (preload.js)             │
│                         │  window.nova 安全 API（含 config /      │
│                         │  extensions / remote 扩展）              │
├─────────────────────────┼────────────────────────────────────────┤
│                  渲染进程 (Chromium / 原生 JS)                    │
│  src/main.js  — 应用装配、状态管理、事件总线、配置加载与应用       │
│  ├─ core/     icons · utils · theme · files · workspace ·        │
│  │            commands · i18n · extensions-runtime               │
│  ├─ editor/   monaco · editor · palette · snippets               │
│  ├─ ui/       logo · overlays · sidebar · activitybar ·          │
│  │            titlebar · statusbar                               │
│  ├─ views/    welcome · explorer · search · scm · run ·          │
│  │            extensions · settings · config-center · remote    │
│  ├─ panel/    terminal (xterm.js) · panel                        │
│  ├─ ai/       offline (规则引擎) · ai (面板控制器)                 │
│  └─ styles/   base · layout · editor · views · config-center     │
└──────────────────────────────────────────────────────────────────┘
```

- **渲染层**：使用原生 JavaScript（ES Modules）编写，无前端框架；Vite 负责开发服务器与生产构建（`base: './'`，输出 `dist/`）。
- **编辑器**：Monaco Editor 及其 JSON / CSS / HTML / TypeScript Worker 以 `?worker` 方式打包；动态注册的语言通过 Monarch 提供词法高亮。
- **终端**：xterm.js + `@xterm/addon-fit`、`@xterm/addon-search`、`@xterm/addon-web-links`，主进程使用 `node-pty` 创建本地伪终端，远程终端通过 `ssh2` 的 shell 通道提供。
- **调试**：主进程通过 `ws` 连接 Node.js Inspector WebSocket，转发 `Debugger.*` 与 `Runtime.*` 协议事件到渲染进程。
- **SSH 远程**：`ssh2`（纯 JavaScript 实现，无需本地编译）提供 SSH 连接、SFTP 文件读写与远程命令执行；远程工作区路径以 `ssh://` 开头，由主进程统一分发至 `RemoteManager`，Git 服务通过注入的远程适配器在远端执行命令。
- **VSIX 解析**：`electron/services/extensions.js` 内置纯 JavaScript ZIP 读取器（支持 stored 与 deflate 压缩），无需系统 `unzip` 或额外原生模块；`src/core/extensions-runtime.js` 负责将 TextMate 语法、主题、片段、快捷键与命令贡献点应用到 Monaco 与渲染层。
- **配置管理**：`electron/services/config.js` 的 `ConfigManager` 统一管理 `userData/config/` 下的 6 个 JSON 文件，提供默认值生成、原子写入（临时文件 + 重命名）、校验、备份导入导出与文件夹同步。
- **国际化**：`src/core/i18n.js` 内置中 / 英 / 日三语字符串表，支持自定义语言继承与覆盖，并为界面元素提供 `data-i18n` 声明式翻译。
- **安全边界**：`contextIsolation: true`、`nodeIntegration: false`；`preload.js` 仅暴露白名单 API；生产环境下渲染层通过自定义 `nova://` 协议加载 `dist/` 静态资源；SSH 密码与私钥口令不落盘。
- **持久化**：`userData/config/*.json` 保存全部配置；`userData/extensions/` 保存已安装的 VSIX 扩展与启停状态；`userData/workspace-store.json` 保存窗口、最近项目与上次工作区；AI 配置仅保存在 `config/settings.json` 的本机用户数据目录中。

### 目录结构

```
novacode/
├─ build/                   打包图标（icon.png、icon.ico）
├─ demo-workspace/          内置示例项目（任务管理面板）
│  ├─ src/{app,store,utils}.js
│  ├─ tests/store.test.js
│  ├─ styles/dashboard.css
│  ├─ examples/{hello.py,stats.c}
│  ├─ index.html
│  ├─ package.json
│  ├─ README.md
│  └─ .gitignore
├─ dist/                    Vite 生产构建产物
├─ electron/
│  ├─ main.js               主进程入口
│  ├─ preload.js            预加载脚本（window.nova）
│  └─ services/             store · files · search · git · terminal · runner · debugger · ai
│                           · config · extensions · remote
├─ scripts/
│  ├─ make-icon.py          由品牌 SVG 生成 PNG / ICO 图标
│  └─ smoke-test.mjs        无头端到端冒烟测试（26 项）
├─ src/                     渲染进程源码（core / editor / ui / views / panel / ai / styles）
│  ├─ core/i18n.js          三语字符串表、自定义语言与 DOM 翻译
│  ├─ core/extensions-runtime.js  VSIX 贡献点应用（语言/语法/片段/主题/快捷键/命令）
│  ├─ views/config-center.js     JSON 配置中心
│  ├─ views/remote.js            SSH 远程开发视图
│  └─ styles/config-center.css   1.1 新增界面样式
├─ index.html
├─ vite.config.js
├─ package.json
└─ README.md
```

---

## 三、环境要求

- **Node.js**：建议 20.19+ 或 22.12+（Vite 8 要求）
- **npm**：9 及以上
- **操作系统**：Windows 10/11 x64 或主流 Linux 桌面发行版（x64）
- **可选运行时**（用于运行非 JavaScript 文件）：Python 3、GCC / G++、Go、JDK、Rust、pcc 等，按需安装；可在“扩展”页查看工具链扫描结果
- **Git**：使用源代码管理功能时需要系统已安装 Git（建议 2.30+）
- **SSH 远程开发**：远端主机需运行 SSH 服务并支持 SFTP 子系统；认证支持密码、私钥（含口令）与 ssh-agent
- **Linux 打包 / 运行**：AppImage 运行可能需要 `libfuse2`；无头冒烟测试需要 `xvfb-run`

---

## 四、快速开始

### 1. 安装依赖

```bash
cd novacode
npm install
```

安装过程由 `scripts/postinstall.cjs` 处理 `node-pty` 原生模块：Linux / macOS 上执行 `electron-rebuild -f -w node-pty`，为当前 Electron 版本重建原生模块；Windows 上 `node-pty` 1.1.0 已自带 `prebuilds/win32-x64` 预编译二进制（含 ConPTY 与 WinPTY），脚本检测到后自动跳过重建，无需安装 Visual Studio。打包配置中 `build.npmRebuild` 设为 `false`，打包阶段同样不会重新编译原生模块。`ssh2` 为纯 JavaScript 实现，无需编译步骤。

若 Electron 二进制未自动下载成功（常见于网络受限环境），可手动执行：

```bash
# Linux / macOS（使用 npmmirror 镜像）
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js

# Windows PowerShell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"; node node_modules/electron/install.js
```

### 2. 开发模式

```bash
npm run dev
```

该命令同时启动 Vite 开发服务器（`http://localhost:5173`）与 Electron，渲染层支持热更新。

### 3. 构建并启动

```bash
npm start
```

等价于先执行 `npm run build` 生成 `dist/`，再启动 `electron .`。

### 4. 运行冒烟测试（Linux）

```bash
npm run smoke
```

脚本会使用隔离的临时用户数据目录无头启动真实 Electron 应用（无 `DISPLAY` 时自动通过 `xvfb-run` 启动），依次验证 26 项端到端流程：

1. 启动与渲染初始化、欢迎页显示；
2. 打开内置示例项目；
3. Monaco 加载 `src/app.js`；
4. Nova AI 离线解释当前文件；
5. 命令面板快速打开文件；
6. 工作区搜索（4 文件 / 15 结果）；
7. 运行当前文件并输出到面板；
8. 断点调试：命中暂停、单步与表达式求值、继续运行并干净退出（3 项）；
9. 集成终端通过 node-pty 启动真实 PTY 并校验命令回显；
10. JSON 配置中心窗口（6 个标签页）；
11. 通过 JSON 自定义快捷键、主题、片段即时生效；
12. 远程主机档案与远程开发视图卡片；
13. 配置备份同步到文件夹（push）→ 清空 → 从文件夹恢复（pull）；
14. 界面语言切换：中文 → English → 日本語 → 自定义语言 → 中文；
15. VSIX 安装与解析（语言 / 语法 / 片段 / 主题 / 快捷键 / 命令）；
16. VSIX 运行时生效（新扩展名识别为新语言、片段、主题、快捷键与命令）；
17. VSIX 启用列表、移除与工具链扫描（45 项）；
18. Git 暂存、提交与分支切换；
19. Git 合并冲突检测、冲突标记与中止合并；
20. Git 提交详情与提交文件 Diff 内容；
21. Git 干净合并（Fast-forward）与删除分支；
22. Git 界面：SCM 提交详情卡片 → 点击文件 → 打开提交 Diff 标签；
23. 运行期无未捕获脚本错误。

> 其中 VSIX 测试使用脚本内置的纯 JavaScript ZIP 生成器动态构造一个最小可用扩展包（包含语言、TextMate 语法、代码片段、主题、快捷键、命令各一项），不依赖网络与额外文件；Git 测试在临时目录中创建独立仓库，不影响示例项目。可使用 `NOVACODE_KEEP_TMP=1` 保留临时目录与日志以便排查。

在 Windows 上，可进一步用 `NOVACODE_SMOKE_EXE` 指向已打包的可执行文件，验证安装包内的 asar 与原生模块是否完好：

```powershell
$env:NOVACODE_SMOKE_EXE = "release\win-unpacked\NovaCode.exe"
npm run smoke
```

---

## 五、打包桌面应用

打包配置位于 `package.json` 的 `build` 字段，使用 **electron-builder 26**。图标资源位于 `build/icon.png`（512×512，Linux）与 `build/icon.ico`（多尺寸，Windows）。

### 1. Linux 打包

```bash
npm run dist:linux
```

在 `release/` 下生成：

- `NovaCode-1.1.0.AppImage`（单文件可执行程序）
- `novacode-ide-1.1.0.tar.gz`（解压即用目录，入口 `novacode`）
- `linux-unpacked/`（未打包的调试目录）

> 若下载 Electron 或 app-builder 二进制较慢，可在命令前设置镜像环境变量：
> `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 与 `ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`。

### 2. Windows 打包

请在 **Windows x64** 环境下执行（`node-pty` 等原生模块需与 Windows 平台的 Electron ABI 匹配，不建议跨平台交叉打包）：

```powershell
npm install
npm run dist:win
```

在 `release/` 下生成：

- `NovaCode Setup 1.1.0.exe`（NSIS 安装程序，支持选择安装目录、创建桌面与开始菜单快捷方式）
- `NovaCode-1.1.0-portable.exe`（免安装便携版）
- `win-unpacked/`（未打包的调试目录）

打包时会自动将 `demo-workspace/` 复制到安装包的 `resources/demo-workspace`，作为“打开示例项目”的内置来源。

Windows 终端默认优先使用 ConPTY；若当前系统会话无法启动 ConPTY（部分受限的桌面会话或服务会话），终端服务会自动改用 `node-pty` 自带的 WinPTY 预编译后端重试，并在主进程日志中记录提示，无需用户手动干预。

### 3. 仅生成未打包目录

```bash
npm run pack:dir
```

---

## 六、JSON 配置格式

以下示例均位于用户数据目录的 `config/` 下，可直接在 JSON 配置中心中编辑，或通过“导出配置备份…” / “同步到文件夹”在多台设备之间迁移。

### 1. `settings.json`

包含界面与编辑器设置，常用字段：

```json
{
  "theme": "nova-dark",
  "accent": "#7c6cff",
  "uiLanguage": "zh-CN",
  "fontSize": 14,
  "tabSize": 2,
  "wordWrap": "off",
  "minimap": true,
  "autoSave": "off",
  "formatOnSave": false,
  "uiCompact": false,
  "terminalShell": "",
  "explorerExclude": ["node_modules", ".git", ".DS_Store"],
  "aiBaseUrl": "",
  "aiApiKey": "",
  "aiModel": "",
  "zoomFactor": 1,
  "configSyncDir": ""
}
```

### 2. `keybindings.json`

```json
{
  "version": 1,
  "bindings": [
    { "key": "ctrl+alt+k", "command": "app.configCenter", "when": "" },
    { "key": "ctrl+alt+n", "command": "file.new", "when": "" },
    { "key": "ctrl+alt+o", "command": "workspace.openFolderDialog", "when": "" }
  ]
}
```

- `key` 不区分大小写，支持 `ctrl` / `shift` / `alt` / `meta` 与字母、数字、功能键（`f1`–`f12`）及常用符号；在 macOS 上 `ctrl` 映射为 `Cmd`。
- `command` 为命令 ID，可在命令面板中查看或参考 `src/core/commands.js`。
- `when` 留空或填写 `global` 表示全局生效；包含 `editor`、`textFocus`、`terminal`、`inputFocus` 时仅在对应焦点上下文生效。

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

- `id` 会规范化为小写字母、数字、连字符与下划线；不能与内置主题 `nova-dark` / `nova-light` / `synthwave` 重名。
- `base` 可填 `vs-dark`（深色）或 `vs`（浅色）。
- `rules` 使用 Monaco 令牌规则格式；也可使用 VS Code 风格的 `tokenColors`（`scope` + `settings.foreground`），NovaCode 会自动转换为 Monaco 规则。
- 保存并应用后，主题会立即出现在“设置 → 主题”、标题栏“查看”菜单及命令面板的切换主题命令中。

### 4. `snippets.json`

```json
{
  "version": 1,
  "snippets": {
    "javascript": [
      { "prefix": "nlog", "body": "console.log(${1:value});", "description": "打印调试日志" }
    ],
    "python": [
      { "prefix": "pdbg", "body": ["print(f\"${1:name} = {${1:name}}\")"], "description": "快速打印变量" }
    ]
  }
}
```

- 键名为语言 ID（如 `javascript`、`typescript`、`python`、`go`、`rust` 等，兼容常用别名）。
- 同时兼容 Nova 旧式格式 `{ "label": "log", "detail": "说明", "insertText": "console.log($1)" }`。
- 在对应语言的编辑器中输入前缀后，补全列表会出现对应片段，按 Tab 插入并按占位符顺序跳转。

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
        "menu.edit": "Édition",
        "menu.view": "Affichage"
      }
    }
  ],
  "overrides": {
    "zh-CN": {
      "menu.configCenter": "JSON 配置中心…"
    }
  }
}
```

- `customLocales` 中每一项通过 `extends` 继承某个内置语言（`zh-CN` / `en-US` / `ja-JP`），仅需填写需要定制的键；其余文案自动继承。
- `overrides` 按语言 ID 覆盖任意内置或自定义语言的单条文案。
- 配置保存后，新语言会出现在设置页与配置中心的语言选择列表中。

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
    },
    {
      "id": "remote-e5f6g7h8",
      "name": "构建服务器",
      "host": "build.example.com",
      "port": 22,
      "username": "builder",
      "authType": "privateKey",
      "privateKeyPath": "~/.ssh/id_ed25519",
      "remotePath": ""
    }
  ]
}
```

- `authType` 可选 `password`、`privateKey` 或 `agent`。
- 为安全起见，`remote.json` 仅保存连接参数，**不会保存密码或私钥口令**；每次连接时由用户在弹窗中输入，仅保存在本次会话内存中。
- 通常建议通过“远程开发”视图的表单增删主机，配置会自动写回 `remote.json`。

### 7. 配置备份与多设备同步

- **导出备份**：在配置中心点击“导出配置备份…”，选择保存位置，生成一个包含 6 个配置文件的 JSON 文件。
- **导入备份**：在配置中心或设置页点击“导入配置备份…”，选择备份文件，确认后覆盖当前配置并即时生效。
- **同步到文件夹**：在配置中心点击“同步到文件夹”，选择同步目录（如 OneDrive、坚果云、iCloud 目录）；配置会写入该目录下的 `NovaCode-config/`。首次选择后同步目录会记录在 `settings.json` 的 `configSyncDir` 中。
- **从文件夹恢复**：在另一台设备的配置中心点击“从文件夹恢复”，选择同一同步目录，即可拉取全部配置；也可在配置中心直接点击同步按钮使用已记录的目录。

---

## 七、内置示例项目

首次启动后，在欢迎页点击 **“打开示例”**（或命令面板执行 `工作区：打开示例项目`）即可将内置示例复制到“文档”目录下的 `NovaCode-Demo` 并自动打开：

```
NovaCode-Demo/
├─ src/
│  ├─ app.js           入口：创建任务仓库、查询、冲刺计划与统计报告
│  ├─ store.js         TaskStore：增删改查、完成状态、统计、查询解析、排序
│  └─ utils.js         颜色、时长、优先级标签等工具函数
├─ tests/store.test.js 基于 node:test 的 7 个单元测试用例
├─ styles/dashboard.css
├─ index.html
├─ examples/hello.py   Python 示例
├─ examples/stats.c    C 语言示例
└─ package.json
```

示例项目专为体验 IDE 全流程设计：

- 运行 `src/app.js`：`Ctrl+F5` 或点击右上角“运行”按钮，在“输出”面板查看任务统计报告。
- 断点调试：在 `src/app.js` 第 99 行左侧点击设置断点，按 `F5` 启动调试，程序会精确暂停在 `store.toggle(...)`；可在侧栏查看作用域变量（`store`、`budget` 等），在调试控制台输入 `store.tasks.length` 或 `budget` 求值，按 `F10` 单步执行，按 `F5` 继续运行直至退出。
- 运行测试：在集成终端执行 `node --test tests/store.test.js`，7 个用例全部通过。
- Git 协作：初始化仓库 → 全部暂存 → 填写提交说明 → 提交；修改 `src/app.js` 后可在源代码管理面板查看更改并打开 Diff；新建分支并提交后，可通过分支菜单合并、切换、删除分支；点击历史提交可查看提交详情及文件对比。
- 搜索：`Ctrl+Shift+F` 搜索 `TaskStore`，可得到 4 个文件共 15 处匹配。
- Nova AI：打开 `src/app.js` 后点击 AI 面板中的“解释当前代码”“诊断并修复问题”等快捷建议。
- 远程开发：在“远程开发”视图添加主机并连接后，可直接浏览远程文件或打开远程文件夹；远程终端与远程 Git 自动在远端执行。

---

## 八、AI 助手配置

NovaCode 默认使用**内置离线引擎**，不依赖网络。若需使用大语言模型，请在“设置 → Nova AI 助手”中填写：

| 配置项 | 说明 | 示例 |
| --- | --- | --- |
| API Base URL | OpenAI 兼容接口地址，可填写到 `/v1` 或完整的 `/chat/completions` | `https://api.openai.com/v1` |
| API Key | 接口密钥，仅保存在本机用户数据目录的 `config/settings.json` | `sk-...` |
| 模型名称 | 服务端模型 ID | `gpt-4o-mini`、`deepseek-chat` |

- 请求由主进程 `electron/services/ai.js` 通过 `fetch` 发送（非流式，超时 90 秒）。
- 在线请求失败时自动回退离线引擎，并在回答中标注失败原因。
- 渲染层不会直接接触 API Key。

---

## 九、数据目录与环境变量

| 平台 | 用户数据目录（默认） |
| --- | --- |
| Windows | `%APPDATA%\NovaCode` |
| Linux | `~/.config/NovaCode` |

目录结构：

```
<userData>/
├─ config/
│  ├─ settings.json       全部设置（含界面语言、主题、AI 配置）
│  ├─ keybindings.json    自定义快捷键
│  ├─ themes.json         自定义主题
│  ├─ snippets.json       自定义代码片段
│  ├─ locales.json        自定义语言与翻译覆盖
│  └─ remote.json         SSH 主机档案（不含密码）
├─ extensions/
│  └─ <publisher>.<name>-<version>/
│     ├─ nova-extension.json   规范化后的扩展清单与语法/主题/片段内容
│     └─ ...                   扩展包原始文件
└─ workspace-store.json   窗口、最近项目与上次工作区状态
```

1.0.0 版本位于用户数据目录根部的 `settings.json` 会在首次启动 1.1.0 时自动迁移至 `config/settings.json`。示例项目默认复制到系统“文档”目录下的 `NovaCode-Demo`。

调试 / 自动化测试可用的环境变量：

| 变量 | 作用 |
| --- | --- |
| `NOVACODE_USER_DATA` | 指定用户数据目录（隔离测试） |
| `NOVACODE_DEMO_DIR` | 指定“打开示例项目”的复制目标目录 |
| `NOVACODE_ALLOW_MULTI` | 允许同一用户数据目录启动多个实例 |
| `NOVACODE_SMOKE_EXE` | 指定冒烟测试驱动的已打包可执行文件 |
| `VITE_DEV_SERVER_URL` | 开发模式下加载 Vite 开发服务器地址 |

---

## 十、已知边界与说明

- **断点调试**目前支持 JavaScript 与 TypeScript 文件（基于 Node.js Inspector）；其他语言可通过“运行当前文件”执行并查看输出，但不支持断点与单步。
- **TypeScript 运行**依赖工作区或全局可用的 `typescript` 编译器（`tsc`）；未安装时会给出明确错误提示。
- **VSIX 兼容范围**为声明式贡献点（语言、TextMate 语法、代码片段、主题、快捷键、命令提示），不执行扩展宿主 Node.js 代码，也不启动外部 LSP 服务器或 DAP 调试适配器；因此语法高亮、片段补全、主题与快捷键类扩展可以正常使用，而依赖扩展宿主进程的智能补全 / 调试扩展仅提供语言注册与静态高亮。
- **TextMate 语法转换**覆盖常用的 `match`、`begin/end`、`repository`、`include` 与捕获组着色规则；对高度依赖外部注入或复杂嵌套状态的语法，未识别部分会按关键字、字符串、注释、数字等通用规则兜底高亮。
- **SSH 远程开发**的远程工作区批量替换暂未支持（可使用集成终端或编辑器内单文件替换）；远程终端交互式全屏程序（如 `vim`、`htop`）的体验取决于远端终端类型与网络延迟；连接依赖远端启用 SFTP 子系统。
- **Git 拉取 / 推送**需要工作区已配置远程仓库与凭据；未配置远程时会给出提示。SSH 远程工作区中的 Git 使用远端主机的凭据与配置。
- **集成终端**需要系统存在可用 Shell；Windows 优先使用 PowerShell，Linux 使用 `bash`（可在设置中覆盖 Shell 路径）。
- **自定义语言覆盖范围**：界面语言覆盖标题栏菜单、活动栏、面板标签、状态栏、欢迎页、设置页、扩展页、配置中心、远程开发视图及主要命令标题；部分内置视图中的动态提示文本仍以中文显示，可在 `locales.json` 的 `overrides` 中按需补充。
- **打包体积**：Electron 与 Monaco 会显著增大安装包体积，Linux AppImage 约 140 MB，属正常现象。

---

## 十一、许可证

本项目采用 **MIT License**，可自由用于学习、修改与分发。