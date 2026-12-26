# Nova ADE

**Agent Development Environment** — 把编码智能体当作真正的团队成员来管理的桌面工作台。

Nova ADE 不是又一个套壳 IDE。它不再试图复制 VS Code 的编辑器、扩展市场和 AI 聊天侧栏，而是围绕一个更实际的问题设计：**当你同时让 Claude Code、Codex、OpenCode 等 CLI 智能体改代码时，如何让它们互不干扰，并且让你能安心地把结果合并回主干？**

答案是隔离的 **git worktree**、随手可用的真实终端、逐行 Diff 审阅，以及一键合并回目标分支。

> 当前版本：`v3.0.0`，基于 **Tauri 2 + Rust** 从零重写。旧的 Electron 2.x 版本只保留在 git 历史中（tag `v2.0.0`）。

![Nova ADE Mission Control](docs/shots/home.png)

---

## 为什么是 ADE，而不是 IDE

| | 传统 IDE / AI IDE | Nova ADE |
|---|---|---|
| 核心对象 | 文件、扩展、聊天窗口 | 仓库、会话、分支、智能体 |
| 智能体工作区 | 和你的编辑共用同一个工作目录 | 每个会话独立 `git worktree` + 分支 |
| 并行任务 | 容易互相踩文件 | 互不干扰，结束后逐个合入主干 |
| 智能体来源 | 绑定某一家内置模型 | 你机器上已安装并登录的任意 CLI 智能体 |
| 审阅方式 | 在聊天记录里翻改动 | 结构化 Changes 页：暂存、丢弃、逐行 Diff、提交、审阅合并 |
| 内存与体积 | Electron + Chromium + 扩展宿主 | 系统 WebView2 + 单个 Rust 进程 |

Nova ADE 不内置大模型，也不绑定 API Key。它管理的是**你已经在用的智能体 CLI**：模型升级、额度切换、账号登录都由这些工具自己负责。

---

## 核心工作流

1. **添加仓库**：在 Mission Control 添加任意本地 git 仓库。
2. **新建会话**：写下任务说明（Brief），选择智能体，Nova 自动创建隔离 worktree 与分支 `nova/<slug>`。
3. **观察或接管**：在 Terminal 里直接运行智能体 CLI；支持 `stdin` 的智能体（如 Aider、OpenCode）会被自动喂入任务说明，支持参数模式的智能体（如 Claude Code、Codex）会自动沿对话继续发送。
4. **审阅**：Changes 页查看相对 `main` 的领先提交和逐文件 Diff，可以暂存、取消暂存、丢弃改动、提交，也可以直接在 Files 页用 CodeMirror 改代码。
5. **合并回主干**：点击「审阅并合并」，Nova 先确认主仓库干净，再执行 `git merge --no-ff`。遇到冲突会列出冲突文件并**自动 `merge --abort`**，不把仓库留在半合并状态。合并成功后清理 worktree 和临时分支。

### 内置的智能体探测

自动在 `PATH` 中查找以下 CLI，并展示就绪状态：

| 智能体 | 命令 | 任务说明注入方式 |
|---|---|---|
| Shell | `pwsh` / `powershell` | 手工输入 |
| Claude Code | `claude` | 启动参数 |
| Codex | `codex` | 启动参数 |
| OpenCode | `opencode` | stdin |
| Gemini CLI | `gemini` | 启动参数 |
| Aider | `aider` | stdin |
| Goose | `goose` | 启动参数 |
| Crush | `crush` | 启动参数 |
| Amp | `amp` | 启动参数 |

设置里可以修改任意智能体的程序名与参数，也可以添加自定义智能体。

---

## 界面

所有截图都来自浏览器演示模式（同一套前端代码，内置 Mock 后端），可复现生成。

### Terminal — 真实的 PTY 会话

每个会话拥有独立终端，Rust 后端通过 `portable-pty` 创建伪终端并流式回传输出；Windows 下自动处理 `.cmd` / `.bat` / `.ps1` 包装与 `PATHEXT`。

![Terminal](docs/shots/session-terminal.png)

### Changes — 暂存、提交、审阅、合并

左侧是会话 worktree 的全部变更与暂存切换；右侧是相对主干的分叉状态、领先提交和逐行 Diff。

![Changes](docs/shots/session-changes.png)

### Files — 隔离 worktree 上的代码编辑器

基于 CodeMirror 6，支持 JS/TS、Python、Rust、HTML、CSS、JSON、Markdown 语法高亮，`Ctrl+S` 直接写回当前会话的 worktree。

![Files](docs/shots/session-files.png)

### Brief — 任务说明与智能体交接

![Brief](docs/shots/session-brief.png)

### Settings — 主题、智能体、配置与快捷键

Carbon（深墨绿黑 + 朱橙）与 Porcelain（暖纸浅色）两套手写主题，不使用渐变、毛玻璃或紫色堆料。

![Settings](docs/shots/settings.png)

---

## 功能清单

- **Mission Control**：RUNNING / REVIEW / IDLE 三列看板，汇总运行中的智能体、worktree 数、待审阅变更数与已接入仓库数。
- **隔离工作区**：每个会话独立 `git worktree` 与分支，默认存放在 `~/.nova-ade/worktrees/<repo>/<sessionId>`。
- **真实终端**：xterm.js + `portable-pty`，多会话并存、可调整大小、可重复打开、可向智能体继续发消息。
- **Git 客户端**：
  - `git status --porcelain=v1 -z` 解析（含重命名）
  - 暂存 / 取消暂存 / 丢弃改动（未跟踪文件不会误删）
  - 提交、提交历史、与主干的领先 / 落后统计
  - 逐行 unified diff（新增、删除、hunk、新建文件）
  - 创建 / 移除 worktree，合并回主干，冲突自动中止
- **文件编辑**：懒加载文件树 + CodeMirror 6 编辑器，拒绝打开超过 2MB 或非 UTF-8 的二进制文件。
- **单文件 JSON 配置**：所有仓库、会话、设置保存在 `~/.nova-ade/config.json`，可直接备份、放进 dotfiles 或跨设备同步。写入前校验 JSON 并自动保留 `.bak`。
- **主题**：Carbon / Porcelain，一键切换，编辑器与终端配色同步。
- **命令面板**：`Ctrl+K` 快速跳转看板、仓库、会话、设置，执行新建、合并、刷新等操作。
- **键盘快捷键**：见下表。
- **环境可迁移**：`NOVA_ADE_HOME` 环境变量可覆盖配置与 worktree 根目录。

---

## 快捷键

| 快捷键 | 动作 |
|---|---|
| `Ctrl+N` | 新建会话 |
| `Ctrl+K` | 打开命令面板 |
| `Ctrl+,` | 设置 |
| `Ctrl+Enter` | 在提交框中提交暂存改动 |
| `Ctrl+S` | 保存当前编辑的文件（Files 页） |
| `Alt+1` / `Alt+2` / `Alt+3` / `Alt+4` | 在会话内切换 Terminal / Changes / Files / Brief |
| `Esc` | 关闭弹窗或命令面板 |

---

## 架构

```
NovaCode/
├─ src/                      前端（TypeScript + Vite，无框架运行时）
│  ├─ main.ts / app.ts       入口、路由与全局状态
│  ├─ bridge.ts              Tauri invoke 封装（浏览器自动降级到 Mock）
│  ├─ mock.ts                演示后端，用于 UI 冒烟测试与截图
│  ├─ store.ts / agents.ts   状态持久化、智能体定义
│  ├─ styles.css             手写设计系统（Carbon / Porcelain）
│  └─ ui/                    titlebar、sidebar、home、session、terminal、
│                            changes、explorer、brief、settings、modals、palette
├─ src-tauri/                Rust 后端（Tauri 2）
│  ├─ src/lib.rs             全部命令注册、应用状态与持久化
│  ├─ src/fsops.rs           路径、目录、文本文件、资源管理器
│  ├─ src/git.rs             status / diff / stage / commit / worktree / merge
│  ├─ src/pty.rs             portable-pty 会话管理与输出线程
│  └─ icons/                 make-icons.mjs 生成的全套图标
├─ scripts/
│  ├─ make-icons.mjs         纯 Node 生成 PNG/ICO 图标
│  └─ verify-ui.mjs          headless Edge 截图冒烟测试
└─ docs/shots/               README 截图
```

### 多线程与响应性

旧的 Electron 版本把 git 解析、终端、文件读取全塞在主进程和渲染进程里，这是卡顿的根源之一。新版本：

- **UI 渲染**运行在系统 WebView2 中，与 Rust 逻辑进程分离；
- 所有 `git` 子进程通过 `tokio::process::Command` 异步执行，不阻塞主线程；
- 每个 PTY 会话有独立的读取线程，输出以 `pty-output` 事件增量推送，不会因一个终端刷屏卡住整个应用；
- 文件读取、配置写入都是轻量同步调用，并通过 `spawn_blocking` 隔离重操作（见 `lib.rs` 命令实现）。

### 数据与配置

默认位置：

```
~/.nova-ade/
├─ config.json               仓库、会话、设置
├─ config.json.bak           上一次成功写入的备份
└─ worktrees/<repo>/<id>/    每个会话的隔离工作区
```

`config.json` 结构（节选）：

```json
{
  "version": 3,
  "settings": {
    "theme": "carbon",
    "terminalFontSize": 13,
    "editorFontSize": 13,
    "worktreeRoot": "",
    "autoSendBrief": true,
    "customAgents": []
  },
  "repos": [
    { "id": "…", "name": "my-repo", "path": "E:\\code\\my-repo", "addedAt": 1790000000000 }
  ],
  "sessions": [
    {
      "id": "s-abc",
      "title": "Add rate limiting",
      "brief": "实现按 API Key 的令牌桶限流…",
      "repoId": "…",
      "repoPath": "E:\\code\\my-repo",
      "baseBranch": "main",
      "branch": "nova/add-rate-limiting",
      "worktreePath": "C:\\Users\\you\\.nova-ade\\worktrees\\my-repo\\s-abc",
      "agentId": "claude",
      "agentName": "Claude Code",
      "program": "claude",
      "args": [],
      "promptMode": "arg",
      "status": "running",
      "createdAt": 1790000000000,
      "updatedAt": 1790000000000
    }
  ]
}
```

设置 `NOVA_ADE_HOME` 可以让整个目录跟随同步盘或自定义位置。

---

## 从源码构建

### 前置要求

- Node.js 20+（开发时使用 22）
- Rust stable（`rustup`，edition 2021，MSRV 1.77.2）
- 一个 C 链接器：
  - **MSVC**：Visual Studio Build Tools 的「使用 C++ 的桌面开发」；或
  - **MinGW-w64（GNU 目标）**：`rustup target add x86_64-pc-windows-gnu`，并保证 `gcc` 在 `PATH` 中
- Windows 10/11 自带的 WebView2 Runtime

### 命令

```bash
npm install
npm run build          # tsc --noEmit && vite build
npm run test:ui        # 可选：headless Edge 生成 docs/shots 下六张界面截图并校验 PNG

# 开发模式（需要先启动 npm run dev 或直接让 Tauri 启动）
npm run tauri dev

# 打包 Windows 安装程序（NSIS，当前用户安装，无需管理员）
npm run tauri build
```

如果本机没有 MSVC，可以用 MinGW-w64（GNU 工具链）构建。先安装 MSYS2 的 `mingw-w64-x86_64-gcc`，并安装 GNU 宿主的 Rust 工具链：

```powershell
rustup toolchain install stable-x86_64-pc-windows-gnu --profile minimal
$env:RUSTUP_TOOLCHAIN = 'stable-x86_64-pc-windows-gnu'
$env:PATH = "D:\msys64\mingw64\bin;$env:PATH"
$env:CARGO_TARGET_DIR = 'F:\NovaADE\target-gnu'   # 任选空间充足的非系统盘

cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri build -- --bundles nsis
```

产物位于 `$env:CARGO_TARGET_DIR\release\bundle\nsis\Nova ADE_3.0.0_x64-setup.exe`；不设置 `CARGO_TARGET_DIR` 时位于 `src-tauri\target\release\bundle\nsis\`。

### 运行 Rust 单元测试

```powershell
rustup run stable-x86_64-pc-windows-gnu cargo test --manifest-path src-tauri/Cargo.toml
```

测试覆盖：porcelain 解析、worktree 创建/合并/清理生命周期、丢弃改动、配置 JSON 校验与路径处理。

> 发布验证说明：v3.0.0 在 Windows 上使用 MinGW-w64 GNU 工具链完成 `cargo check`、release 编译、NSIS 打包，并实际启动 `nova-ade.exe` 验证窗口与配置目录创建；`cargo test` 因测试 harness 会触发全量依赖重编译，未纳入本次发布前验证。
>
> **GNU 构建产物注意**：GNU 目标会动态链接 `WebView2Loader.dll`。NSIS 安装包已经自带该 DLL；分发免安装版时必须把 `WebView2Loader.dll` 和 `nova-ade.exe` 放在同一目录（不要单独复制 exe），否则 Windows 会报「找不到 WebView2Loader.dll」。

---

## 与 Electron 2.x 的关系

- `v2.0.0` 及更早版本是基于 Electron 的 IDE，包含 VS Code 风格编辑器、VSIX 扩展、SSH、自定义 AI 等，已停止维护。
- `v3.0.0` 是同一仓库的全新实现：删除 Electron 全部源码，改为 Tauri 2 + Rust；产品定义从「全能 IDE」改为 **ADE（Agent Development Environment）**。
- 因此 3.0 **不包含** VS Code 扩展宿主、内置 LLM 聊天、SSH 远程开发、多语言界面切换——这些不是 ADE 的核心，且 Electron 版本的重实现已被证明既卡顿又缺乏价值。
- 想回看旧版：`git checkout v2.0.0`。

---

## 已知边界

- 需要本机已安装并登录相应的智能体 CLI；Nova ADE 不负责它们的账号与额度。
- 合并采用 `git merge --no-ff`，不会自动解决冲突；冲突时安全回滚并提示冲突文件。
- 目前安装包只配置了 Windows NSIS 目标；源码层面 Tauri 2 支持 macOS / Linux，但尚未在对应平台验证。
- 编辑器聚焦常见语言，不追求复制完整的 `files.associations` / LSP 生态；如果需要在会话里跑任意工具链，直接使用终端。

## License

MIT © NovaCode