# Nova ADE 3.1.0

**同题多跑 + 候选结果对比 + 合并闸门：从隔离工作区管理器，进化为多智能体合并控制平面。**

v3.0 解决了「让每个智能体在独立 worktree 里干活」；v3.1 解决下一步：**同一个任务交给多个 CLI 智能体并行实现，拿事实数据对比，只有通过可配置闸门的候选才能进入主干。**

## 本版内容

- **同题多跑（Agent Race）**：写一份共享 Brief，选择 2–4 个已就绪的 CLI 智能体（排除 Shell），Nova 为每个候选创建独立分支 `nova/race-<slug>-<salt>-<agentId>` 与 worktree，并在打开界面前后台启动各自 PTY，真正并行开工；中途失败自动回滚已创建的 worktree。
- **候选对比台**：候选并排展示智能体/分支/HEAD、文件数、新增/删除行数、提交数、领先/落后主干、Diff 比例条、提交与文件清单；支持打开对应会话、手动同步主干（rebase）、运行/重跑闸门、采纳并合并。采纳成功后记录 winner，其余候选归档并清理 worktree。
- **合并闸门（Merge Gate）**：由 Rust 后端基于真实 git 状态逐项检查并给出 `PASS` / `PASS · NOTES` / `BLOCKED`：
  - `commits`：必须有领先主干的已提交产出
  - `workspace`：worktree 必须干净，未提交改动会被阻断
  - `files` / `lines`：变更文件数与总增删行数上限
  - `forbidden`：禁止路径 glob（gitignore 风格，如 `.github/workflows/**`、`.env`、`.env.*`、`*.pem`、`*.key`）
  - `sync`：落后主干时给出注意提示，建议先 rebase
  - `verification`：执行验证命令（Windows `cmd /C`，Unix `sh -c`，环境变量 `NOVA_ADE_GATE=1`），退出码 0 才通过；超时终止整个子进程树
- **设置页「03 合并闸门」**：可配置验证命令、最大文件数、最大行数、超时和禁止路径，保存在 `config.json` 的 `settings.mergeGate`。
- **失败需二次确认**：合并弹窗与竞跑采纳都会先展示闸门结果；闸门失败默认拒绝合并，再次点击变为红色的「仍然合并（跳过闸门）」才会绕过，并且仍然只合并已提交内容。
- **界面与导航**：Mission Control 新增「同题多跑」入口与侧栏面板；侧栏新增竞跑中心与 RACE 标记；会话头部新增「返回同题对比」；标题栏面包屑同步支持竞跑路由；命令面板新增「发起同题多跑」「打开同题多跑中心」。
- **快捷键**：新增 `Ctrl+Shift+R` 发起同题多跑。
- **配置升级**：`config.json` 数据版本升到 4，新增 `races` 与 `settings.mergeGate`，会话新增可选 `raceId`；读取旧版配置时自动补齐默认值。
- **后端命令**：新增 `git_candidate_report`、`git_gate_check`、`git_ship_candidate`、`git_rebase_onto`。
- **稳定性细节**：修复标题栏面包屑多余分隔符；后台终端支持在进入会话前预启动；闸门验证超时会终止子进程树，避免子进程占住管道导致界面卡住。

## 下载

| 文件 | 说明 |
|---|---|
| `NovaADE-3.1.0-setup.exe` | 推荐。NSIS 安装包（当前用户安装，无需管理员权限），已内置 `WebView2Loader.dll` |
| `NovaADE-3.1.0-portable-win-x64.zip` | 免安装版。解压后运行 `NovaADE.exe`；必须保留同目录的 `WebView2Loader.dll`，不要单独复制 exe |
| `NovaADE-3.1.0-SHA256SUMS.txt` | 文件校验值 |

## 从 3.0.0 升级

- 直接覆盖安装即可；旧的 `~/.nova-ade/config.json`（version 3）会被自动迁移为 version 4，并为现有设置补齐默认闸门策略。
- 默认 `verifyCommand` 为空，此时闸门不运行验证命令，整体结论为 `PASS · NOTES`；建议在设置页按仓库填写测试命令，或在发起同题多跑时覆盖验证命令。
- 旧的仓库与会话数据保持不变。

## 系统要求

- Windows 10 / 11 x64
- Microsoft Edge WebView2 Runtime（Windows 11 通常已自带；缺失时 NSIS 安装程序会自动下载）

## 说明

- 本版本使用 MinGW-w64 GNU 工具链构建，因此免安装版需要同目录的 `WebView2Loader.dll`；安装包没有这个问题。
- 需要本机已安装并登录相应智能体 CLI；Nova ADE 不内置模型、不管理账号额度。
- 闸门是确定性的本地工程检查，不包含 LLM 评审；竞跑候选之间不共享上下文。
- 详细架构与构建说明见仓库 [README](https://github.com/YANCNN2013/NovaCode#readme)。

## SHA-256

```text
913923BCAAC5B362AD1FB7366AAB40474D07FD967642EFB3845B5EA8FBD3E11D  NovaADE-3.1.0-setup.exe
4D38C78FBE9ED712DD5BA52A442D105267D7E5AD5F0DBE8521CAD5CC6EDABF0F  NovaADE-3.1.0-portable-win-x64.zip
```