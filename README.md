# Nova ADE

**Agent Development Environment** — 把编码智能体当作真正的团队成员来管理的桌面工作台。

Nova ADE 不是又一个套壳 IDE。它不再试图复制 VS Code 的编辑器、扩展市场和 AI 聊天侧栏，而是围绕一个更实际的问题设计：**当你同时让 Claude Code、Codex、OpenCode 等 CLI 智能体改代码时，如何让它们互不干扰，并且让你能安心地把结果合并回主干？**

v3.1.0 给出了更完整的答案：**同题多跑（Agent Race）** 让同一个任务分发给多个智能体并行实现，用事实数据与可配置的 **合并闸门（Merge Gate）** 对比候选，只有通过检查的结果才允许进入主干。

> 当前版本：`v3.1.0`，基于 **Tauri 2 + Rust** 从零重写。旧的 Electron 2.x 版本只保留在 git 历史中（tag `v2.0.0`）。

![Nova ADE Mission Control](docs/shots/home.png)

---

## 为什么是 ADE，而不是 IDE

| | 传统 IDE / AI IDE | Nova ADE |
|---|---|---|
| 核心对象 | 文件、扩展、聊天窗口 | 仓库、会话、分支、智能体、竞跑候选 |
| 智能体工作区 | 和你的编辑共用同一个工作目录 | 每个会话独立 `git worktree` + 分支 |
| 并行任务 | 容易互相踩文件 | 互不干扰，结束后逐个合入主干 |
| 多方案选择 | 重跑一次、凭感觉挑结果 | **同题多跑**：同一份 Brief 分发给 2–4 个 CLI 并行实现，结构化对比 |
| 合并安全 | 肉眼扫一眼聊天记录就合并 | **合并闸门**：提交/工作区/变更规模/禁止路径/同步状态/验证命令逐项检查 |
| 智能体来源 | 绑定某一家内置模型 | 你机器上已安装并登录的任意 CLI 智能体 |
| 审阅方式 | 在聊天记录里翻改动 | 结构化 Changes 页：暂存、丢弃、逐行 Diff、提交、审阅合并 |
| 内存与体积 | Electron + Chromium + 扩展宿主 | 系统 WebView2 + 单个 Rust 进程 |

Nova ADE 不内置大模型，也不绑定 API Key。它管理的是**你已经在用的智能体 CLI**：模型升级、额度切换、账号登录都由这些工具自己负责。

---

## v3.1.0 新增：同题多跑与合并闸门

这是 Nova ADE 3.1 的核心创新：把「让谁来做」从一次性押注，变成可对比、可验证、可回滚的工程流程。

### 同题多跑（Agent Race）

在 Mission Control 或侧栏进入「同题多跑」，写一份共享 Brief，选择目标仓库、基分支和 **2–4 个已就绪的 CLI 智能体**（不含纯 Shell）。Nova 会为每个候选创建独立的 worktree 与分支 `nova/race-<slug>-<salt>-<agentId>`，并在进入界面前就通过后台 PTY 启动所有候选，让它们真正并行工作。

- 所有候选共享同一份任务说明，保证对比公平；
- 每个候选有独立分支、独立工作区、独立终端会话，互不污染；
- 创建中途失败会回滚已经创建的 worktree 与分支，不在磁盘上留下半成品。

### 候选对比台

从竞跑列表点进去，是一个按候选并排的对比台：

- **Emoji-free 指标卡**：智能体、分支、HEAD、文件数、新增/删除行数、提交数、领先/落后主干；
- **变更比例条**：一眼看出哪个候选改动最小、哪个最激进；
- **提交与文件清单**：完整提交历史、逐文件状态与增删行数；
- **实时闸门报告**：每个候选的通过/注意/阻断状态独立计算；
- **同步主干**：当主干前进时，可对单个候选执行 `git rebase` 再比较；
- **手动重跑闸门 / 采纳并合并**：选择满意的候选，先在完整闸门下合并；成功后记录 winner、归档其余候选并清理对应 worktree。

![Agent Race 对比台](docs/shots/race.png)

### 合并闸门（Merge Gate）

闸门策略保存在 `config.json` 的 `settings.mergeGate`，也可以在创建竞跑时为单次 Race 覆盖验证命令。检查项全部由 Rust 后端基于真实 git 状态执行：

| 检查项 | 判定规则 |
|---|---|
| `commits` | 候选必须已有已提交产出，否则阻断 |
| `workspace` | worktree 必须干净，未提交改动会被阻断（强制合并也不会带上未提交内容） |
| `files` | 变更文件数不得超过 `maxChangedFiles` |
| `lines` | 新增 + 删除行数不得超过 `maxChangedLines` |
| `forbidden` | 匹配禁止路径 glob（gitignore 风格，如 `.github/workflows/**`、`.env`、`*.pem`）即阻断 |
| `sync` | 落后主干时给「注意」级提示，建议先同步主干 |
| `verification` | 配置了验证命令时执行测试/构建，退出码为 0 才通过；超时按失败处理 |

默认策略：

```json
{
  "verifyCommand": "",
  "maxChangedFiles": 20,
  "maxChangedLines": 1200,
  "forbiddenPaths": [".github/workflows/**", ".env", ".env.*", "*.pem", "*.key"],
  "timeoutSecs": 120
}
```

- 有任意 `fail` → **BLOCKED**；否则有 `warn` / `skip` → **PASS · NOTES**；全部通过 → **PASS**；
- 验证命令运行时设置环境变量 `NOVA_ADE_GATE=1`，Windows 使用 `cmd /C`，其他平台使用 `sh -c`，超时会终止子进程；
- 设置页「03 合并闸门」可调整所有策略；会话的「审阅并合并」弹窗与竞跑采纳都会先展示闸门结果；
- 闸门失败时默认拒绝合并，必须再次点击变为红色的「仍然合并（跳过闸门）」才能强制绕过，并且仍然只合并已提交内容。

---

## 核心工作流

1. **添加仓库**：在 Mission Control 添加任意本地 git 仓库。
2. **新建会话**：写下任务说明（Brief），选择智能体，Nova 自动创建隔离 worktree 与分支 `nova/<slug>`。
3. **同题多跑（可选）**：同一份 Brief 发给 2–4 个 CLI 智能体，各自在独立 worktree 中并行完成。
4. **观察或接管**：在 Terminal 里直接运行智能体 CLI；支持 `stdin` 的智能体（如 Aider、OpenCode）会被自动喂入任务说明，支持参数模式的智能体（如 Claude Code、Codex）会自动沿对话继续发送。
5. **审阅**：Changes 页查看相对 `main` 的领先提交和逐文件 Diff，可以暂存、取消暂存、丢弃改动、提交，也可以直接在 Files 页用 CodeMirror 改代码。
6. **过闸门并合并**：点击「审阅并合并」，先运行合并闸门；通过后执行 `git merge --no-ff`。遇到冲突会列出冲突文件并**自动 `merge --abort`**，不把仓库留在半合并状态。合并成功后清理 worktree 和临时分支。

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

### Settings — 主题、智能体、合并闸门、配置与快捷键

Carbon（深墨绿黑 + 朱橙）与 Porcelain（暖纸浅色）两套手写主题，不使用渐变、毛玻璃或紫色堆料。设置页新增「合并闸门」策略配置：验证命令、文件/行数上限、超时和禁止路径。

![Settings](docs/shots/settings.png)

---

## 功能清单

- **Mission Control**：RUNNING / REVIEW / IDLE 三列看板，汇总运行中的智能体、worktree 数、待审阅变更数与已接入仓库数；右侧展示进行中的同题多跑。
- **同题多跑（Agent Race）**：共享 Brief + 2–4 个已就绪 CLI 并行实现；独立分支与 worktree；后台预先启动 PTY；失败自动回滚。
- **候选对比台**：并排指标、变更比例条、提交/文件清单、闸门状态、同步主干、手动重跑、采纳并合并；自动记录 winner 并归档其余候选。
- **合并闸门（Merge Gate）**：7 项真实 git/命令检查；PASS / PASS · NOTES / BLOCKED；设置页全局策略 + 单次 Race 验证命令；失败需二次确认才能绕过。
- **隔离工作区**：每个会话独立 `git worktree` 与分支，默认存放在 `~/.nova-ade/worktrees/<repo>/<sessionId>`。
- **真实终端**：xterm.js + `portable-pty`，多会话并存、可调整大小、可重复打开、可向智能体继续发消息。
- **Git 客户端**：
  - `git status --porcelain=v1 -z` 解析（含重命名）
  - 暂存 / 取消暂存 / 丢弃改动（未跟踪文件不会误删）
  - 提交、提交历史、与主干的领先 / 落后统计
  - 逐行 unified diff（新增、删除、hunk、新建文件）
  - 创建 / 移除 worktree，受闸门保护的合并回主干，冲突自动中止，候选 rebase 同步
- **文件编辑**：懒加载文件树 + CodeMirror 6 编辑器，拒绝打开超过 2MB 或非 UTF-8 的二进制文件。
- **单文件 JSON 配置**：所有仓库、会话、竞跑记录与设置保存在 `~/.nova-ade/config.json`（数据版本 4），可直接备份、放进 dotfiles 或跨设备同步。写入前校验 JSON 并自动保留 `.bak`。
- **主题**：Carbon / Porcelain，一键切换，编辑器与终端配色同步。
- **命令面板**：`Ctrl+K` 快速跳转看板、竞跑中心、仓库、会话、设置，执行新建、发起同题多跑、合并、刷新等操作。
- **键盘快捷键**：见下表。
- **环境可迁移**：`NOVA_ADE_HOME` 环境变量可覆盖配置与 worktree 根目录。

---

## 快捷键

| 快捷键 | 动作 |
|---|---|
| `Ctrl+N` | 新建会话 |
| `Ctrl+Shift+R` | 发起同题多跑 |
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
│  └─ ui/                    titlebar、sidebar、home、race、gate、session、
│                            terminal、changes、explorer、brief、settings、modals、palette
├─ src-tauri/                Rust 后端（Tauri 2）
│  ├─ src/lib.rs             全部命令注册、应用状态与持久化
│  ├─ src/fsops.rs           路径、目录、文本文件、资源管理器
│  ├─ src/git.rs             status / diff / stage / commit / worktree / merge / log
│  ├─ src/gate.rs            候选报告 / glob 匹配 / 闸门评估 / 验证命令 / 受保护合并 / rebase
│  ├─ src/pty.rs             portable-pty 会话管理与输出线程
│  └─ icons/                 make-icons.mjs 生成的全套图标
├─ scripts/
│  ├─ make-icons.mjs         纯 Node 生成 PNG/ICO 图标
│  └─ verify-ui.mjs          headless Edge 截图冒烟测试（含 Agent Race 视图）
└─ docs/shots/               README 截图
```

### 多线程与响应性

旧的 Electron 版本把 git 解析、终端、文件读取全塞在主进程和渲染进程里，这是卡顿的根源之一。新版本：

- **UI 渲染**运行在系统 WebView2 中，与 Rust 逻辑进程分离；
- 所有 `git` 子进程与合并闸门验证命令都通过 `tauri::async_runtime::spawn_blocking` 在阻塞线程池中执行，不阻塞 WebView UI 线程；
- 每个 PTY 会话有独立的读取线程，输出以 `pty-output` 事件增量推送，不会因一个终端刷屏卡住整个应用；
- 文件读取、配置写入都是轻量同步调用，同样通过后台任务隔离重操作（见 `lib.rs` 的 `blocking` 辅助函数）；
- 同题多跑创建候选时，后端执行 worktree 创建，前端随即在后台为每个候选启动 PTY，多个智能体并行运行；对比台的数据加载与闸门验证按候选独立执行；验证命令超时会连同子进程树一起终止。

### 数据与配置

默认位置：

```
~/.nova-ade/
├─ config.json               仓库、会话、竞跑记录、设置
├─ config.json.bak           上一次成功写入的备份
└─ worktrees/<repo>/<id>/    每个会话的隔离工作区
```

`config.json` 结构（节选，schema version 4）：

```json
{
  "version": 4,
  "settings": {
    "theme": "carbon",
    "terminalFontSize": 13,
    "editorFontSize": 13,
    "worktreeRoot": "",
    "autoSendBrief": true,
    "customAgents": [],
    "mergeGate": {
      "verifyCommand": "",
      "maxChangedFiles": 20,
      "maxChangedLines": 1200,
      "forbiddenPaths": [".github/workflows/**", ".env", ".env.*", "*.pem", "*.key"],
      "timeoutSecs": 120
    }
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
      "branch": "nova/race-add-rate-limiting-ab12-claude",
      "worktreePath": "C:\\Users\\you\\.nova-ade\\worktrees\\my-repo\\s-abc",
      "agentId": "claude",
      "agentName": "Claude Code",
      "program": "claude",
      "args": [],
      "promptMode": "arg",
      "status": "running",
      "raceId": "race-abc",
      "createdAt": 1790000000000,
      "updatedAt": 1790000000000
    }
  ],
  "races": [
    {
      "id": "race-abc",
      "title": "为 API 增加令牌桶限流",
      "brief": "实现按 API Key 的令牌桶限流中间件…",
      "repoId": "…",
      "repoPath": "E:\\code\\my-repo",
      "baseBranch": "main",
      "verifyCommand": "npm test -- --run",
      "candidateIds": ["s-abc", "s-def", "s-ghi"],
      "winnerId": null,
      "createdAt": 1790000000000
    }
  ]
}
```

设置 `NOVA_ADE_HOME` 可以让整个目录跟随同步盘或自定义位置。读取旧版 config 时会自动补齐默认 `mergeGate` 与 `races: []`。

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
npm run test:ui        # 可选：headless Edge 生成 docs/shots 下八张界面截图并校验 PNG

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

产物位于 `$env:CARGO_TARGET_DIR\release\bundle\nsis\Nova ADE_3.1.0_x64-setup.exe`；不设置 `CARGO_TARGET_DIR` 时位于 `src-tauri\target\release\bundle\nsis\`。

> **GNU 工具链提示**：Cargo 运行构建脚本时会把 `rustlib\x86_64-pc-windows-gnu\lib` 前置到 `PATH`，若其中带有与 MSYS2 不匹配的运行时 DLL，`windres` 可能出现 `windres: preprocessing failed.`。将 `D:\msys64\mingw64\bin` 放在 `PATH` 中靠前位置（或使用一个只调整 PATH 再调用真实 `windres` 的包装器）即可避免。

### 运行 Rust 单元测试

```powershell
rustup run stable-x86_64-pc-windows-gnu cargo test --manifest-path src-tauri/Cargo.toml
```

测试覆盖：porcelain 解析、worktree 创建/合并/清理生命周期、丢弃改动、配置 JSON 校验与路径处理，以及 3.1.0 新增的 glob 匹配、候选报告与闸门判定、验证命令成功/失败/超时、闸门阻断与放行合并、rebase 同步主干。

> 发布验证说明：v3.1.0 在 Windows 上使用 MinGW-w64 GNU 工具链完成 `cargo check`、release 编译、NSIS 打包、portable 启动冒烟与界面截图冒烟验证；新增闸门单元测试见 `src-tauri/src/gate.rs`。
>
> **GNU 构建产物注意**：GNU 目标会动态链接 `WebView2Loader.dll`。NSIS 安装包已经自带该 DLL；分发免安装版时必须把 `WebView2Loader.dll` 和 `nova-ade.exe` 放在同一目录（不要单独复制 exe），否则 Windows 会报「找不到 WebView2Loader.dll」。

---

## 与 Electron 2.x 的关系

- `v2.0.0` 及更早版本是基于 Electron 的 IDE，包含 VS Code 风格编辑器、VSIX 扩展、SSH、自定义 AI 等，已停止维护。
- `v3.0.0` 是同一仓库的全新实现：删除 Electron 全部源码，改为 Tauri 2 + Rust；产品定义从「全能 IDE」改为 **ADE（Agent Development Environment）**。
- `v3.1.0` 在 3.0 之上加入同题多跑、候选对比台与合并闸门，把 ADE 从「隔离工作区管理器」推进为「多智能体合并控制平面」。
- 想回看旧版：`git checkout v2.0.0` 或 `git checkout v3.0.0`。

---

## 已知边界

- 需要本机已安装并登录相应的智能体 CLI；Nova ADE 不负责它们的账号与额度。
- 合并采用 `git merge --no-ff`，不会自动解决冲突；冲突时安全回滚并提示冲突文件。
- 闸门是确定性的本地工程检查（git 状态、变更规模、禁止路径、验证命令退出码），不包含 LLM 评审；默认不配置验证命令时 `verification` 为 `skip`，整体结论为 `PASS · NOTES`。
- 竞跑候选之间不会共享上下文，每个候选都从同一个基分支出发；如果某个候选落后主干，可在对比台里手动同步主干（rebase）。
- 目前安装包只配置了 Windows NSIS 目标；源码层面 Tauri 2 支持 macOS / Linux，但尚未在对应平台验证。
- 编辑器聚焦常见语言，不追求复制完整的 `files.associations` / LSP 生态；如果需要在会话里跑任意工具链，直接使用终端。

## License

MIT © NovaCode