/* NovaCode i18n — built-in 简体中文 / English / 日本語 + custom locales from config/locales.json */

export const BUILTIN_LOCALES = [
  { id: 'zh-CN', label: '简体中文' },
  { id: 'en-US', label: 'English' },
  { id: 'ja-JP', label: '日本語' }
];

// Each entry: [zh-CN, en-US, ja-JP]
const TABLE = {
  // Menus
  'menu.file': ['文件', 'File', 'ファイル'],
  'menu.edit': ['编辑', 'Edit', '編集'],
  'menu.selection': ['选择', 'Selection', '選択'],
  'menu.view': ['查看', 'View', '表示'],
  'menu.run': ['运行', 'Run', '実行'],
  'menu.terminal': ['终端', 'Terminal', 'ターミナル'],
  'menu.help': ['帮助', 'Help', 'ヘルプ'],
  'menu.newFile': ['新建文件', 'New File', '新規ファイル'],
  'menu.openFile': ['打开文件…', 'Open File…', 'ファイルを開く…'],
  'menu.openFolder': ['打开文件夹…', 'Open Folder…', 'フォルダーを開く…'],
  'menu.openDemo': ['打开示例项目', 'Open Demo Project', 'デモプロジェクトを開く'],
  'menu.closeFolder': ['关闭文件夹', 'Close Folder', 'フォルダーを閉じる'],
  'menu.save': ['保存', 'Save', '保存'],
  'menu.saveAs': ['另存为…', 'Save As…', '名前を付けて保存…'],
  'menu.saveAll': ['全部保存', 'Save All', 'すべて保存'],
  'menu.closeEditor': ['关闭编辑器', 'Close Editor', 'エディターを閉じる'],
  'menu.closeAll': ['关闭所有编辑器', 'Close All Editors', 'すべてのエディターを閉じる'],
  'menu.settings': ['设置', 'Settings', '設定'],
  'menu.configCenter': ['JSON 配置中心…', 'JSON Config Center…', 'JSON 設定センター…'],
  'menu.exit': ['退出 Nova ADE', 'Exit Nova ADE', 'Nova ADE を終了'],
  'menu.undo': ['撤销', 'Undo', '元に戻す'],
  'menu.redo': ['重做', 'Redo', 'やり直し'],
  'menu.cut': ['剪切', 'Cut', '切り取り'],
  'menu.copy': ['复制', 'Copy', 'コピー'],
  'menu.paste': ['粘贴', 'Paste', '貼り付け'],
  'menu.selectAll': ['全选', 'Select All', 'すべて選択'],
  'menu.find': ['查找', 'Find', '検索'],
  'menu.replace': ['替换', 'Replace', '置換'],
  'menu.toggleComment': ['切换行注释', 'Toggle Line Comment', '行コメントを切り替え'],
  'menu.format': ['格式化文档', 'Format Document', 'ドキュメントのフォーマット'],
  'menu.cursorUp': ['向上添加光标', 'Add Cursor Above', '上にカーソルを追加'],
  'menu.cursorDown': ['向下添加光标', 'Add Cursor Below', '下にカーソルを追加'],
  'menu.addNextMatch': ['添加下一个匹配项', 'Add Next Occurrence', '次の一致を追加'],
  'menu.selectAllMatches': ['选择所有匹配项', 'Select All Occurrences', 'すべての一致を選択'],
  'menu.gotoLine': ['转到行/列…', 'Go to Line/Column…', '行/列へ移動…'],
  'menu.commandPalette': ['命令面板…', 'Command Palette…', 'コマンド パレット…'],
  'menu.quickOpen': ['快速打开文件…', 'Quick Open File…', 'ファイルをクイック オープン…'],
  'menu.explorer': ['资源管理器', 'Explorer', 'エクスプローラー'],
  'menu.search': ['搜索', 'Search', '検索'],
  'menu.scm': ['源代码管理', 'Source Control', 'ソース管理'],
  'menu.runView': ['运行和调试', 'Run and Debug', '実行とデバッグ'],
  'menu.extensions': ['扩展', 'Extensions', '拡張機能'],
  'menu.remote': ['远程开发', 'Remote Development', 'リモート開発'],
  'menu.sidebar': ['侧边栏', 'Sidebar', 'サイド バー'],
  'menu.panel': ['面板', 'Panel', 'パネル'],
  'menu.terminalPanel': ['终端', 'Terminal', 'ターミナル'],
  'menu.aiPanel': ['Nova ADE 智能体控制台', 'Nova ADE Mission Console', 'Nova ADE ミッション コンソール'],
  'menu.splitRight': ['向右拆分编辑器', 'Split Editor Right', 'エディターを右に分割'],
  'menu.maximizePanel': ['最大化面板 / 还原', 'Maximize Panel / Restore', 'パネルの最大化 / 復元'],
  'menu.themePrefix': ['主题：', 'Theme: ', 'テーマ: '],
  'menu.runFile': ['运行当前文件', 'Run Current File', '現在のファイルを実行'],
  'menu.startDebug': ['开始调试', 'Start Debugging', 'デバッグの開始'],
  'menu.continueDebug': ['继续调试', 'Continue Debugging', 'デバッグを続行'],
  'menu.stop': ['停止', 'Stop', '停止'],
  'menu.restartDebug': ['重新启动调试', 'Restart Debugging', 'デバッグを再起動'],
  'menu.toggleBreakpoint': ['切换断点', 'Toggle Breakpoint', 'ブレークポイントの切り替え'],
  'menu.runCustom': ['运行自定义命令…', 'Run Custom Command…', 'カスタム コマンドを実行…'],
  'menu.newTerminal': ['新建终端', 'New Terminal', '新しいターミナル'],
  'menu.toggleTerminal': ['切换终端面板', 'Toggle Terminal Panel', 'ターミナル パネルの切り替え'],
  'menu.killTerminal': ['终止当前终端', 'Kill Active Terminal', '現在のターミナルを終了'],
  'menu.showOutput': ['显示输出面板', 'Show Output Panel', '出力パネルを表示'],
  'menu.showProblems': ['显示问题面板', 'Show Problems Panel', '問題パネルを表示'],
  'menu.showDebugConsole': ['显示调试控制台', 'Show Debug Console', 'デバッグ コンソールを表示'],
  'menu.shortcuts': ['键盘快捷键参考', 'Keyboard Shortcuts Reference', 'キーボード ショートカット一覧'],
  'menu.toggleDevTools': ['切换开发者工具', 'Toggle Developer Tools', '開発者ツールの切り替え'],
  'menu.about': ['关于 Nova ADE', 'About Nova ADE', 'Nova ADE について'],

  // Activity bar
  'activity.tasks': ['ADE 任务 (Ctrl+Shift+T)', 'ADE Tasks (Ctrl+Shift+T)', 'ADE タスク (Ctrl+Shift+T)'],
  'activity.explorer': ['资源管理器 (Ctrl+Shift+E)', 'Explorer (Ctrl+Shift+E)', 'エクスプローラー (Ctrl+Shift+E)'],
  'activity.search': ['搜索 (Ctrl+Shift+F)', 'Search (Ctrl+Shift+F)', '検索 (Ctrl+Shift+F)'],
  'activity.scm': ['源代码管理 (Ctrl+Shift+G)', 'Source Control (Ctrl+Shift+G)', 'ソース管理 (Ctrl+Shift+G)'],
  'activity.run': ['运行和调试 (Ctrl+Shift+D)', 'Run and Debug (Ctrl+Shift+D)', '実行とデバッグ (Ctrl+Shift+D)'],
  'activity.extensions': ['扩展 (Ctrl+Shift+X)', 'Extensions (Ctrl+Shift+X)', '拡張機能 (Ctrl+Shift+X)'],
  'activity.remote': ['远程开发 (SSH)', 'Remote Development (SSH)', 'リモート開発 (SSH)'],
  'activity.ai': ['Nova ADE 智能体控制台 (Ctrl+Shift+A)', 'Nova ADE Mission Console (Ctrl+Shift+A)', 'Nova ADE ミッション コンソール (Ctrl+Shift+A)'],
  'activity.settings': ['设置 (Ctrl+,)', 'Settings (Ctrl+,)', '設定 (Ctrl+,)'],

  // Views
  'view.explorer': ['资源管理器', 'Explorer', 'エクスプローラー'],
  'view.search': ['搜索', 'Search', '検索'],
  'view.scm': ['源代码管理', 'Source Control', 'ソース管理'],
  'view.run': ['运行和调试', 'Run and Debug', '実行とデバッグ'],
  'view.extensions': ['扩展', 'Extensions', '拡張機能'],
  'view.remote': ['远程开发', 'Remote Development', 'リモート開発'],
  'view.settings': ['设置', 'Settings', '設定'],

  // Panel
  'panel.problems': ['问题', 'Problems', '問題'],
  'panel.output': ['输出', 'Output', '出力'],
  'panel.debug': ['调试控制台', 'Debug Console', 'デバッグ コンソール'],
  'panel.terminal': ['终端', 'Terminal', 'ターミナル'],
  'panel.title': ['面板', 'Panel', 'パネル'],

  // Titlebar
  'titlebar.commandCenter': ['搜索文件、运行命令（Ctrl+P / Ctrl+Shift+P）', 'Search files, run commands (Ctrl+P / Ctrl+Shift+P)', 'ファイル検索・コマンド実行 (Ctrl+P / Ctrl+Shift+P)'],
  'titlebar.brand': ['Nova ADE · Agentic Development Environment · 点击打开命令面板', 'Nova ADE · Agentic Development Environment · Click to open command palette', 'Nova ADE · エージェンティック開発環境 · クリックでコマンド パレットを開く'],

  // Common
  'common.save': ['保存', 'Save', '保存'],
  'common.apply': ['应用', 'Apply', '適用'],
  'common.saveApply': ['保存并应用', 'Save & Apply', '保存して適用'],
  'common.reset': ['恢复默认', 'Reset to Default', 'デフォルトに戻す'],
  'common.reload': ['重新载入', 'Reload', '再読み込み'],
  'common.cancel': ['取消', 'Cancel', 'キャンセル'],
  'common.close': ['关闭', 'Close', '閉じる'],
  'common.confirm': ['确定', 'OK', 'OK'],
  'common.delete': ['删除', 'Delete', '削除'],
  'common.edit': ['编辑', 'Edit', '編集'],
  'common.add': ['添加', 'Add', '追加'],
  'common.refresh': ['刷新', 'Refresh', '更新'],
  'common.copy': ['复制', 'Copy', 'コピー'],
  'common.export': ['导出备份', 'Export Backup', 'バックアップをエクスポート'],
  'common.import': ['导入备份', 'Import Backup', 'バックアップをインポート'],
  'common.openFolder': ['打开配置文件夹', 'Open Config Folder', '設定フォルダーを開く'],
  'common.syncing': ['同步', 'Sync', '同期'],

  // Settings
  'settings.title': ['设置', 'Settings', '設定'],
  'settings.desc': ['个性化 Nova ADE 的外观、编辑器、语言、保存行为、终端与 ADE 智能体模型。所有修改都会立即生效并自动保存为 JSON。', 'Personalize Nova ADE appearance, editor, language, saving, terminal and ADE agent model. Changes apply instantly and are saved as JSON.', 'Nova ADE の外観、エディター、言語、保存、ターミナル、ADE エージェント モデルをカスタマイズします。変更は即時反映され JSON に保存されます。'],
  'settings.appearance': ['外观', 'Appearance', '外観'],
  'settings.editor': ['编辑器', 'Editor', 'エディター'],
  'settings.files': ['文件与保存', 'Files & Saving', 'ファイルと保存'],
  'settings.terminal': ['终端', 'Terminal', 'ターミナル'],
  'settings.ai': ['Nova ADE · 大模型', 'Nova ADE · Model', 'Nova ADE · 大規模モデル'],
  'settings.language': ['界面语言', 'Display Language', '表示言語'],
  'settings.languageDesc': ['切换 Nova ADE 界面语言；也可以在 config/locales.json 中自定义语言与翻译覆盖。', 'Switch the Nova ADE UI language; you can also define custom locales and overrides in config/locales.json.', 'Nova ADE の表示言語を切り替えます。config/locales.json でカスタム言語や翻訳の上書きも可能です。'],
  'settings.configCenter': ['JSON 配置中心', 'JSON Config Center', 'JSON 設定センター'],
  'settings.configCenterDesc': ['在 JSON 中自定义主题、快捷键、代码片段、语言与远程主机，并导出/导入备份或在多设备间同步。', 'Customize themes, keybindings, snippets, languages and remote hosts in JSON; export/import backups or sync across devices.', 'テーマ、キーバインド、スニペット、言語、リモート ホストを JSON でカスタマイズし、バックアップの入出力や複数端末間の同期ができます。'],
  'settings.configCenterBtn': ['打开 JSON 配置中心', 'Open JSON Config Center', 'JSON 設定センターを開く'],
  'settings.about': ['关于 Nova ADE', 'About Nova ADE', 'Nova ADE について'],
  'settings.compact': ['紧凑模式', 'Compact Mode', 'コンパクト モード'],
  'settings.accent': ['强调色', 'Accent Color', 'アクセント カラー'],
  'settings.zoom': ['界面缩放', 'UI Zoom', 'UI ズーム'],
  'settings.fontSize': ['字体大小', 'Font Size', 'フォント サイズ'],
  'settings.fontFamily': ['字体', 'Font Family', 'フォント ファミリー'],
  'settings.tabSize': ['缩进宽度', 'Tab Size', 'タブ サイズ'],
  'settings.wordWrap': ['自动换行', 'Word Wrap', '折り返し'],
  'settings.minimap': ['显示小地图', 'Show Minimap', 'ミニマップを表示'],
  'settings.lineNumbers': ['行号', 'Line Numbers', '行番号'],
  'settings.autoSave': ['自动保存', 'Auto Save', '自動保存'],
  'settings.formatOnSave': ['保存时格式化', 'Format On Save', '保存時にフォーマット'],
  'settings.bracketColor': ['括号对着色', 'Bracket Pair Colorization', '括弧のペア色分け'],
  'settings.stickyScroll': ['粘性滚动', 'Sticky Scroll', 'スティッキー スクロール'],
  'settings.renderWhitespace': ['空白字符渲染', 'Render Whitespace', '空白文字の表示'],
  'settings.terminalFontSize': ['终端字体大小', 'Terminal Font Size', 'ターミナル フォント サイズ'],
  'settings.terminalShell': ['Shell 路径', 'Shell Path', 'シェル パス'],
  'settings.explorerExclude': ['资源管理器排除项', 'Explorer Exclude', 'エクスプローラーの除外'],

  // Config center
  'config.title': ['JSON 配置中心', 'JSON Config Center', 'JSON 設定センター'],
  'config.subtitle': ['所有自定义项都保存在用户数据目录的 config/ 文件夹中，每个文件都是标准 JSON，可直接备份、版本管理或在多设备间同步。', 'All customizations live as standard JSON files in config/ inside the user data folder — easy to back up, version, or sync across devices.', 'すべてのカスタマイズはユーザー データの config/ に標準 JSON として保存されます。バックアップ、バージョン管理、複数端末間の同期が簡単です。'],
  'config.tabSettings': ['settings.json · 用户设置', 'settings.json · User Settings', 'settings.json · ユーザー設定'],
  'config.tabKeybindings': ['keybindings.json · 快捷键', 'keybindings.json · Keybindings', 'keybindings.json · キーバインド'],
  'config.tabThemes': ['themes.json · 自定义主题', 'themes.json · Custom Themes', 'themes.json · カスタム テーマ'],
  'config.tabSnippets': ['snippets.json · 代码片段', 'snippets.json · Snippets', 'snippets.json · スニペット'],
  'config.tabLocales': ['locales.json · 多语言', 'locales.json · Locales', 'locales.json · ロケール'],
  'config.tabRemote': ['remote.json · 远程主机', 'remote.json · Remote Hosts', 'remote.json · リモート ホスト'],
  'config.export': ['导出配置备份…', 'Export Config Backup…', '設定バックアップをエクスポート…'],
  'config.import': ['导入配置备份…', 'Import Config Backup…', '設定バックアップをインポート…'],
  'config.openDir': ['打开配置文件夹', 'Open Config Folder', '設定フォルダーを開く'],
  'config.syncPush': ['同步到文件夹', 'Sync to Folder', 'フォルダーへ同期'],
  'config.syncPull': ['从文件夹恢复', 'Restore from Folder', 'フォルダーから復元'],
  'config.syncDesc': ['选择一个云盘同步目录（OneDrive、iCloud、坚果云等），即可在多台设备间同步全部 JSON 配置。', 'Pick a cloud-synced folder (OneDrive, iCloud, Dropbox…) to sync all JSON configs across devices.', 'クラウド同期フォルダー（OneDrive、iCloud など）を選ぶと、すべての JSON 設定を複数端末で同期できます。'],
  'config.formatTitle': ['JSON 格式说明', 'JSON Format Reference', 'JSON 形式リファレンス'],
  'config.unsaved': ['有未保存的修改', 'Unsaved changes', '未保存の変更があります'],
  'config.saved': ['已保存并应用', 'Saved and applied', '保存して適用しました'],
  'config.loaded': ['配置已载入', 'Config loaded', '設定を読み込みました'],

  // Remote
  'remote.title': ['远程开发（SSH）', 'Remote Development (SSH)', 'リモート開発 (SSH)'],
  'remote.desc': ['通过 SSH 连接远程主机，直接浏览并编辑远程文件夹，使用远程终端、搜索、运行与 Git。', 'Connect to a remote host over SSH to browse and edit remote folders with remote terminal, search, run and Git.', 'SSH でリモート ホストに接続し、リモート フォルダーの閲覧・編集、ターミナル、検索、実行、Git を利用します。'],
  'remote.addHost': ['添加主机', 'Add Host', 'ホストを追加'],
  'remote.connect': ['连接', 'Connect', '接続'],
  'remote.disconnect': ['断开', 'Disconnect', '切断'],
  'remote.openFolder': ['打开远程文件夹', 'Open Remote Folder', 'リモート フォルダーを開く'],
  'remote.noProfiles': ['还没有远程主机', 'No remote hosts yet', 'リモート ホストはまだありません'],
  'remote.noProfilesDesc': ['添加一个 SSH 主机（地址、端口、用户名，密码或私钥）即可开始远程开发。', 'Add an SSH host (host, port, username, password or private key) to start remote development.', 'SSH ホスト（アドレス、ポート、ユーザー名、パスワードまたは秘密鍵）を追加してリモート開発を開始しましょう。'],

  // Git
  'git.branches': ['分支', 'Branches', 'ブランチ'],
  'git.newBranch': ['新建分支', 'New Branch', '新しいブランチ'],
  'git.merge': ['合并到当前分支', 'Merge into Current Branch', '現在のブランチにマージ'],
  'git.deleteBranch': ['删除分支', 'Delete Branch', 'ブランチを削除'],
  'git.abortMerge': ['中止合并', 'Abort Merge', 'マージを中止'],
  'git.merging': ['正在合并中', 'Merge in progress', 'マージ中'],
  'git.compare': ['查看提交与对比', 'View Commit & Compare', 'コミットを表示して比較'],
  'git.commitDetail': ['提交详情', 'Commit Details', 'コミットの詳細'],
  'git.changedFiles': ['变更文件', 'Changed Files', '変更されたファイル'],
  'git.viewFileDiff': ['查看此提交中的文件对比', 'View file diff in this commit', 'このコミットのファイル差分を表示'],
  'git.current': ['当前', 'current', '現在'],

  // Extensions
  'ext.installVsix': ['安装 VSIX…', 'Install VSIX…', 'VSIX をインストール…'],
  'ext.vsixSection': ['VS Code 兼容扩展（VSIX）', 'VS Code Compatible Extensions (VSIX)', 'VS Code 互換拡張機能 (VSIX)'],
  'ext.toolchains': ['语言与工具链', 'Languages & Toolchains', '言語とツールチェーン'],
  'ext.rescan': ['重新扫描', 'Rescan', '再スキャン'],
  'ext.vsixDesc': ['支持安装 .vsix 扩展包中的声明式能力：语言注册与语法高亮、代码片段、主题、快捷键、命令清单与配置项；纯 Node 扩展宿主（任意 API 调用）不在兼容范围内。', 'Supports declarative features from .vsix packages: language registration & syntax highlighting, snippets, themes, keybindings, command manifests and settings. Arbitrary Node extension-host APIs are outside the compatibility scope.', '.vsix の宣言的な機能（言語登録と構文ハイライト、スニペット、テーマ、キーバインド、コマンド一覧、設定項目）に対応します。任意の Node 拡張ホスト API は対象外です。'],

  // Welcome
  'welcome.title': ['Nova ADE', 'Nova ADE', 'Nova ADE'],
  'welcome.eyebrow': ['Nova ADE · 智能体开发环境', 'Nova ADE · Agentic Development Environment', 'Nova ADE · エージェンティック開発環境'],
  'welcome.titleLead': ['把目标交给 ADE，', 'Give ADE a goal,', '目標を ADE に、'],
  'welcome.titleAccent': ['规划、编码、验证、回滚', 'plan, code, verify, roll back', '計画・実装・検証・ロールバック'],
  'welcome.newTask': ['新建 ADE 任务', 'New ADE Mission', '新しい ADE タスク'],
  'welcome.sc.ade': ['打开 ADE 控制台', 'Open ADE Console', 'ADE コンソールを開く'],
  'welcome.sc.tasks': ['切换 ADE 任务', 'Toggle ADE Tasks', 'ADE タスクの切り替え'],
  'welcome.quickStartHint': ['点击即可体验', 'Click to try', 'クリックして体験'],
  'welcome.remoteBtn': ['连接远程主机', 'Connect Remote Host', 'リモート ホストに接続'],
  'welcome.feat.palette.t': ['命令面板', 'Command Palette', 'コマンド パレット'],
  'welcome.feat.palette.d': ['Ctrl+Shift+P 统一调度全部功能', 'Ctrl+Shift+P to orchestrate everything', 'Ctrl+Shift+P ですべての機能を呼び出し'],
  'welcome.feat.debug.t': ['运行与调试', 'Run & Debug', '実行とデバッグ'],
  'welcome.feat.debug.d': ['断点、调用栈、变量监视与单步执行', 'Breakpoints, call stack, watch & stepping', 'ブレークポイント、コール スタック、変数監視、ステップ実行'],
  'welcome.feat.git.t': ['Git 工作流', 'Git Workflow', 'Git ワークフロー'],
  'welcome.feat.git.d': ['差异对比、暂存、提交历史与分支管理', 'Diffs, staging, commit history & branches', '差分、ステージング、コミット履歴、ブランチ管理'],
  'welcome.feat.ai.t': ['Nova ADE 任务控制台', 'Nova ADE Mission Console', 'Nova ADE ミッション コンソール'],
  'welcome.feat.ai.d': ['自主规划、修改文件、运行验证、Diff 与一键回滚', 'Autonomous planning, edits, verification, diffs & rollback', '自律計画、ファイル編集、検証、差分、ロールバック'],
  'welcome.sc.open': ['快速打开文件', 'Quick Open File', 'クイック オープン'],
  'welcome.sc.term': ['切换集成终端', 'Toggle Integrated Terminal', '統合ターミナルの切り替え'],
  'welcome.sc.split': ['拆分编辑器', 'Split Editor', 'エディターの分割'],
  'welcome.sc.debug': ['调试 / 继续', 'Debug / Continue', 'デバッグ / 続行'],
  'welcome.foot': ['提示：在右侧 Nova ADE 控制台输入任务目标，智能体会先规划再动手修改；每次文件修改自动保存快照，可查看 Diff 并一键回滚。', 'Tip: describe a goal in the Nova ADE console — the agent plans, edits files, runs verification, saves snapshots and lets you diff or roll back.', 'ヒント: 右側の Nova ADE コンソールで目標を入力すると、エージェントが計画・編集・検証し、スナップショットから差分確認やロールバックができます。'],
  'welcome.recentEmpty': ['还没有最近项目，打开一个文件夹或先体验内置示例项目', 'No recent projects yet — open a folder or try the built-in demo.'],
  'welcome.recentRemove': ['从最近列表中移除', 'Remove from recent list', '最近の項目から削除'],
  'welcome.noRemote': ['远程开发', 'Remote', 'リモート'],
  'welcome.subtitle': ['Agentic Development Environment：描述任务目标，ADE 自主规划步骤、调用工具读写工作区、执行命令验证，并展示时间线、Diff 与快照回滚；支持本地轻量 LLM 与在线 API，保留完整编辑器、终端、Git、调试与 VSIX 扩展作为检查界面。', 'Agentic Development Environment: describe a goal and ADE plans, edits workspace files through tools, runs verification, and shows a timeline, diffs and snapshot rollback. Local lightweight LLMs and online APIs are supported, with full editor, terminal, Git, debugger and VSIX extensions as inspection tools.', 'Agentic Development Environment：目標を入力すると ADE が計画し、ツールでファイルを編集・検証し、タイムライン、差分、スナップショット ロールバックを提供します。ローカル軽量 LLM とオンライン API に対応し、エディター、ターミナル、Git、デバッガー、VSIX 拡張も備えます。'],
  'welcome.openFolder': ['打开文件夹', 'Open Folder', 'フォルダーを開く'],
  'welcome.openDemo': ['打开示例项目', 'Open Demo Project', 'デモプロジェクトを開く'],
  'welcome.newFile': ['新建文件', 'New File', '新規ファイル'],
  'welcome.connectRemote': ['连接远程主机', 'Connect Remote Host', 'リモート ホストに接続'],
  'welcome.startTitle': ['开始', 'Start', 'はじめに'],
  'welcome.recent': ['最近打开', 'Recent', '最近開いた項目'],
  'welcome.configTitle': ['自定义与同步', 'Customize & Sync', 'カスタマイズと同期'],

  // Status
  'status.noFolder': ['未打开文件夹', 'No Folder', 'フォルダー未オープン'],
  'status.gitUninit': ['未初始化 Git', 'No Git Repo', 'Git 未初期化'],
  'status.spaces': ['空格', 'Spaces', 'スペース'],
  'status.notifications': ['通知中心', 'Notifications', '通知センター'],

  // Commands
  'cmd.file.new': ['新建文件', 'New File', '新規ファイル'],
  'cmd.file.open': ['打开文件…', 'Open File…', 'ファイルを開く…'],
  'cmd.file.save': ['保存', 'Save', '保存'],
  'cmd.file.saveAs': ['另存为…', 'Save As…', '名前を付けて保存…'],
  'cmd.file.saveAll': ['全部保存', 'Save All', 'すべて保存'],
  'cmd.file.closeTab': ['关闭当前标签', 'Close Tab', 'タブを閉じる'],
  'cmd.file.closeAll': ['关闭所有编辑器', 'Close All Editors', 'すべてのエディターを閉じる'],
  'cmd.workspace.openFolderDialog': ['打开文件夹…', 'Open Folder…', 'フォルダーを開く…'],
  'cmd.workspace.openDemo': ['打开示例项目', 'Open Demo Project', 'デモプロジェクトを開く'],
  'cmd.workspace.closeFolder': ['关闭文件夹', 'Close Folder', 'フォルダーを閉じる'],
  'cmd.view.commandPalette': ['显示所有命令', 'Show All Commands', 'すべてのコマンドを表示'],
  'cmd.view.quickOpen': ['快速打开文件…', 'Quick Open File…', 'クイック オープン…'],
  'cmd.view.toggleSidebar': ['切换侧边栏', 'Toggle Sidebar', 'サイド バーの切り替え'],
  'cmd.view.togglePanel': ['切换面板', 'Toggle Panel', 'パネルの切り替え'],
  'cmd.view.showExplorer': ['显示资源管理器', 'Show Explorer', 'エクスプローラーを表示'],
  'cmd.view.showSearch': ['显示搜索', 'Show Search', '検索を表示'],
  'cmd.view.showScm': ['显示源代码管理', 'Show Source Control', 'ソース管理を表示'],
  'cmd.view.showRun': ['显示运行和调试', 'Show Run and Debug', '実行とデバッグを表示'],
  'cmd.view.showExtensions': ['显示扩展', 'Show Extensions', '拡張機能を表示'],
  'cmd.view.showRemote': ['显示远程开发', 'Show Remote Development', 'リモート開発を表示'],
  'cmd.view.splitEditor': ['向右拆分编辑器', 'Split Editor Right', 'エディターを右に分割'],
  'cmd.app.settings': ['打开设置', 'Open Settings', '設定を開く'],
  'cmd.app.configCenter': ['打开 JSON 配置中心', 'Open JSON Config Center', 'JSON 設定センターを開く'],
  'cmd.app.exportConfig': ['导出配置备份…', 'Export Config Backup…', '設定バックアップをエクスポート…'],
  'cmd.app.importConfig': ['导入配置备份…', 'Import Config Backup…', '設定バックアップをインポート…'],
  'cmd.app.configLanguage': ['切换界面语言…', 'Change Display Language…', '表示言語を切り替え…'],
  'cmd.ai.toggle': ['切换 Nova ADE 智能体控制台', 'Toggle Nova ADE Mission Console', 'Nova ADE ミッション コンソールの切り替え'],
  'cmd.theme.pick': ['切换颜色主题…', 'Color Theme…', 'カラー テーマ…'],
  'cmd.remote.focus': ['远程开发：管理 SSH 主机', 'Remote: Manage SSH Hosts', 'リモート: SSH ホストを管理'],
  'cmd.extensions.installVsix': ['扩展：安装 VSIX 扩展包…', 'Extensions: Install VSIX…', '拡張機能: VSIX をインストール…'],
  'cmd.debug.start': ['开始调试', 'Start Debugging', 'デバッグの開始'],
  'cmd.run.runFile': ['运行当前文件', 'Run Current File', '現在のファイルを実行'],
  'cmd.run.stop': ['停止运行 / 调试', 'Stop', '停止'],
  'cmd.help.shortcuts': ['键盘快捷键参考', 'Keyboard Shortcuts Reference', 'キーボード ショートカット一覧'],
  'cmd.help.about': ['关于 Nova ADE', 'About Nova ADE', 'Nova ADE について']
};

let currentLocale = 'zh-CN';
let customLocales = []; // { id, label, extends, strings }
let overrides = {}; // { localeId: { key: text } }

function idxFor(locale) {
  const i = BUILTIN_LOCALES.findIndex((l) => l.id === locale);
  return i < 0 ? 0 : i;
}

export function configureI18n(config = {}) {
  customLocales = Array.isArray(config.customLocales)
    ? config.customLocales.filter((l) => l && l.id && typeof l.strings === 'object')
    : [];
  overrides = config.overrides && typeof config.overrides === 'object' ? config.overrides : {};
}

export function getLocaleOptions() {
  const list = [...BUILTIN_LOCALES, ...customLocales.map((l) => ({ id: l.id, label: l.label || l.id, custom: true }))];
  return list;
}

export function normalizeLocale(locale) {
  const id = String(locale || 'zh-CN');
  return getLocaleOptions().some((l) => l.id === id) ? id : 'zh-CN';
}

export function setLocale(locale) {
  currentLocale = normalizeLocale(locale);
  try { document.documentElement.lang = currentLocale; } catch (_) { /* noop */ }
  return currentLocale;
}

export function getLocale() {
  return currentLocale;
}

function lookup(tableLocale, key) {
  const custom = customLocales.find((l) => l.id === tableLocale);
  if (custom) {
    if (custom.strings && Object.prototype.hasOwnProperty.call(custom.strings, key)) return custom.strings[key];
    return lookup(custom.extends && custom.extends !== custom.id ? custom.extends : 'en-US', key);
  }
  const row = TABLE[key];
  if (!row) return undefined;
  const i = idxFor(tableLocale);
  return row[i] != null ? row[i] : row[0];
}

export function t(key, vars) {
  let text;
  const ov = overrides && overrides[currentLocale];
  if (ov && Object.prototype.hasOwnProperty.call(ov, key)) text = ov[key];
  if (text == null) text = lookup(currentLocale, key);
  if (text == null) text = lookup('zh-CN', key);
  if (text == null) text = key;
  if (vars && typeof text === 'string') {
    text = text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
  }
  return text;
}

export function applyI18nDom(root = document) {
  if (!root || !root.querySelectorAll) return;
  for (const el of root.querySelectorAll('[data-i18n]')) {
    const key = el.getAttribute('data-i18n');
    const text = t(key);
    const attr = el.getAttribute('data-i18n-attr');
    if (attr) el.setAttribute(attr, text); else el.textContent = text;
  }
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
}