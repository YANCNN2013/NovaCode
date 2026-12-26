import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { api, errorText } from '../bridge';
import { store } from '../store';
import type { Session } from '../types';
import { button } from './dom';

type RuntimeState = 'idle' | 'starting' | 'running' | 'exited' | 'error';

interface Runtime {
  id: string;
  term: Terminal;
  fit: FitAddon;
  wrapper: HTMLDivElement;
  started: boolean;
  alive: boolean;
  state: RuntimeState;
  error: string | null;
  briefSent: boolean;
  resizeObserver: ResizeObserver | null;
  onState: ((state: RuntimeState, error: string | null) => void) | null;
}

class TerminalManager {
  private runtimes = new Map<string, Runtime>();
  private listenersReady = false;

  private ensureListeners(): void {
    if (this.listenersReady) return;
    this.listenersReady = true;
    api.onPtyOutput((p) => {
      const rt = this.runtimes.get(p.id);
      if (rt) rt.term.write(p.data);
    });
    api.onPtyExit((p) => {
      const rt = this.runtimes.get(p.id);
      if (!rt) return;
      rt.alive = false;
      rt.state = 'exited';
      rt.onState?.(rt.state, null);
    });
  }

  private createRuntime(session: Session): Runtime {
    this.ensureListeners();
    const term = new Terminal({
      fontFamily: "'JetBrains Mono Variable', 'Cascadia Code', Consolas, monospace",
      fontSize: store.state.settings.terminalFontSize,
      lineHeight: 1.25,
      cursorBlink: true,
      cursorStyle: 'bar',
      scrollback: 6000,
      convertEol: false,
      allowTransparency: false,
      theme: {
        background: '#080a09',
        foreground: '#e6e8e0',
        cursor: '#ff5a1f',
        cursorAccent: '#080a09',
        selectionBackground: 'rgba(255, 90, 31, 0.28)',
        black: '#141814',
        red: '#ff7070',
        green: '#6fdc9a',
        yellow: '#f2b544',
        blue: '#82aaff',
        magenta: '#c5a3ff',
        cyan: '#7fd6d0',
        white: '#e6e8e0',
        brightBlack: '#687268',
        brightRed: '#ff8f8f',
        brightGreen: '#8cebb0',
        brightYellow: '#ffd27a',
        brightBlue: '#a5c1ff',
        brightMagenta: '#d8c0ff',
        brightCyan: '#a0e8e3',
        brightWhite: '#ffffff',
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    const wrapper = document.createElement('div');
    wrapper.className = 'terminal-xterm';
    wrapper.style.width = '100%';
    wrapper.style.height = '100%';
    term.open(wrapper);
    term.onData((data) => {
      const rt = this.runtimes.get(session.id);
      if (rt?.alive) {
        void api.ptyWrite(session.id, data).catch(() => undefined);
      }
    });
    term.onResize(({ cols, rows }) => {
      const rt = this.runtimes.get(session.id);
      if (rt?.alive) void api.ptyResize(session.id, cols, rows).catch(() => undefined);
    });
    const rt: Runtime = {
      id: session.id,
      term,
      fit,
      wrapper,
      started: false,
      alive: false,
      state: 'idle',
      error: null,
      briefSent: false,
      resizeObserver: null,
      onState: null,
    };
    this.runtimes.set(session.id, rt);
    return rt;
  }

  private syncSessionStatus(session: Session, state: RuntimeState): void {
    const target = store.session(session.id);
    if (!target || target.status === 'merged') return;
    const next = state === 'running' ? 'running' : state === 'error' || state === 'exited' ? 'idle' : target.status;
    if (next !== target.status) {
      target.status = next;
      target.updatedAt = Date.now();
      session.status = next;
      store.persist();
      window.dispatchEvent(new Event('nova:refresh-sidebar'));
    }
  }

  /**
   * Start an agent PTY before its Terminal tab is opened. Used by Agent Race so all
   * candidates begin working on the same brief in parallel.
   */
  async launchInBackground(session: Session): Promise<void> {
    let rt = this.runtimes.get(session.id);
    if (!rt) rt = this.createRuntime(session);
    if (rt.started) return;
    rt.onState = (state) => this.syncSessionStatus(session, state);
    await this.doSpawn(session, rt);
  }

  private async doSpawn(session: Session, rt: Runtime): Promise<void> {
    rt.started = true;
    rt.error = null;
    rt.state = 'starting';
    rt.onState?.('starting', null);
    rt.term.reset();
    rt.term.writeln(`\x1b[2m[nova] launching ${session.program} in ${session.worktreePath}\x1b[0m`);
    rt.term.writeln(`\x1b[2m[nova] branch ${session.branch} · base ${session.baseBranch}\x1b[0m`);
    try {
      await api.ptySpawn(session.id, session.program, session.args, session.worktreePath, rt.term.cols || 100, rt.term.rows || 28);
      rt.alive = true;
      rt.state = 'running';
      rt.onState?.('running', null);
      if (
        session.promptMode === 'stdin' &&
        store.state.settings.autoSendBrief &&
        !rt.briefSent &&
        session.brief.trim() &&
        session.agentId !== 'shell'
      ) {
        rt.briefSent = true;
        window.setTimeout(() => {
          if (rt.alive) {
            void api.ptyWrite(session.id, session.brief.trim()).catch(() => undefined);
          }
        }, 1600);
      }
    } catch (err) {
      rt.alive = false;
      rt.state = 'error';
      rt.error = errorText(err);
      rt.onState?.('error', rt.error);
    }
  }

  attach(session: Session, host: HTMLElement, onState: (state: RuntimeState, error: string | null) => void): void {
    let rt = this.runtimes.get(session.id);
    if (!rt) rt = this.createRuntime(session);
    rt.onState = onState;
    if (rt.wrapper.parentElement !== host) {
      host.appendChild(rt.wrapper);
    }
    rt.resizeObserver?.disconnect();
    const observer = new ResizeObserver(() => {
      try {
        rt!.fit.fit();
      } catch {
        /* hidden container */
      }
    });
    observer.observe(host);
    rt.resizeObserver = observer;
    window.setTimeout(() => {
      try {
        rt!.fit.fit();
        void api.ptyResize(session.id, rt!.term.cols || 100, rt!.term.rows || 28).catch(() => undefined);
      } catch {
        /* ignore */
      }
    }, 30);

    if (!rt.started) {
      void this.doSpawn(session, rt);
    } else if (rt.state === 'running') {
      onState('running', null);
    } else {
      onState(rt.state, rt.error);
    }
  }

  detach(sessionId: string): void {
    const rt = this.runtimes.get(sessionId);
    if (!rt) return;
    rt.resizeObserver?.disconnect();
    rt.resizeObserver = null;
  }

  async restart(session: Session): Promise<void> {
    const rt = this.runtimes.get(session.id);
    if (!rt) return;
    await this.doSpawn(session, rt);
    try {
      rt.fit.fit();
    } catch {
      /* ignore */
    }
  }

  async send(session: Session, text: string): Promise<boolean> {
    const rt = this.runtimes.get(session.id);
    if (!rt) return false;
    if (!rt.alive) {
      await this.doSpawn(session, rt);
      if (!rt.alive) return false;
      await new Promise((r) => window.setTimeout(r, 350));
    }
    await api.ptyWrite(session.id, text.endsWith('\r') ? text : `${text}\r`);
    rt.term.focus();
    return true;
  }

  focus(sessionId: string): void {
    this.runtimes.get(sessionId)?.term.focus();
  }

  async kill(sessionId: string): Promise<void> {
    const rt = this.runtimes.get(sessionId);
    if (!rt) return;
    rt.resizeObserver?.disconnect();
    if (rt.alive) {
      try {
        await api.ptyKill(sessionId);
      } catch {
        /* ignore */
      }
    }
    rt.term.dispose();
    rt.wrapper.remove();
    this.runtimes.delete(sessionId);
  }

  isAlive(sessionId: string): boolean {
    return this.runtimes.get(sessionId)?.alive ?? false;
  }

  setFontSize(size: number): void {
    for (const rt of this.runtimes.values()) {
      rt.term.options.fontSize = size;
      try {
        rt.fit.fit();
      } catch {
        /* detached */
      }
    }
  }
}

export const terminalManager = new TerminalManager();

export interface TerminalViewHandle {
  refresh: () => void;
}

export function mountTerminalTab(container: HTMLElement, session: Session): TerminalViewHandle {
  container.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'terminal-wrap';
  const host = document.createElement('div');
  host.className = 'terminal-host';
  wrap.appendChild(host);

  const stage = document.createElement('div');
  stage.className = 'terminal-offline';
  stage.style.display = 'none';

  const promptBar = document.createElement('div');
  promptBar.className = 'prompt-bar';
  const prefix = document.createElement('span');
  prefix.className = 'prompt-prefix';
  prefix.textContent = '❯';
  const input = document.createElement('input');
  input.className = 'prompt-input';
  input.placeholder =
    session.agentId === 'shell'
      ? '向终端发送命令，例如 git status（或直接在上方终端输入）'
      : `给 ${session.agentName} 发送消息，或直接在上方终端操作…`;
  input.spellcheck = false;
  const sendBtn = button('发送', {
    icon: 'send',
    variant: 'outline',
    size: 'sm',
    title: '发送到终端 (Enter)',
    onClick: () => void sendPrompt(),
  });
  const hint = document.createElement('span');
  hint.className = 'prompt-hint';
  hint.textContent = 'Enter 发送';
  promptBar.append(prefix, input, hint, sendBtn);
  container.append(wrap, stage, promptBar);

  let currentState: RuntimeState = 'idle';

  const syncSessionStatus = (state: RuntimeState) => {
    const target = store.session(session.id);
    if (!target || target.status === 'merged') return;
    const next = state === 'running' ? 'running' : state === 'error' || state === 'exited' ? 'idle' : target.status;
    if (next !== target.status) {
      target.status = next;
      target.updatedAt = Date.now();
      session.status = next;
      store.persist();
      window.dispatchEvent(new Event('nova:refresh-sidebar'));
    }
  };

  const renderStage = (state: RuntimeState, error: string | null) => {
    currentState = state;
    syncSessionStatus(state);
    if (state === 'error' || state === 'exited') {
      wrap.style.display = 'none';
      stage.style.display = 'flex';
      stage.innerHTML = '';
      const over = document.createElement('div');
      over.className = 'off-title';
      over.textContent = state === 'error' ? 'Agent failed to launch' : 'Process exited';
      const msg = document.createElement('div');
      msg.style.maxWidth = '560px';
      msg.style.textAlign = 'center';
      msg.style.lineHeight = '1.6';
      msg.textContent =
        state === 'error'
          ? error || `无法启动 ${session.program}`
          : `${session.program} 已退出。可以重新启动会话，或前往 Brief 页复制任务说明。`;
      const actions = document.createElement('div');
      actions.style.display = 'flex';
      actions.style.gap = '8px';
      const retry = button('重新启动', {
        icon: 'refresh',
        variant: 'outline',
        onClick: () => {
          stage.style.display = 'none';
          wrap.style.display = 'flex';
          void terminalManager.restart(session);
        },
      });
      const copy = button('复制启动命令', {
        icon: 'copy',
        variant: 'ghost',
        onClick: () => {
          void navigator.clipboard.writeText(formatCommand(session.program, session.args));
          store.toast('success', '已复制启动命令');
        },
      });
      actions.append(retry, copy);
      stage.append(over, msg, actions);
    } else {
      wrap.style.display = 'flex';
      stage.style.display = 'none';
      if (state === 'running') {
        sendBtn.disabled = false;
      }
    }
  };

  const sendPrompt = async () => {
    const text = input.value.trim();
    if (!text) {
      terminalManager.focus(session.id);
      return;
    }
    input.value = '';
    if (currentState !== 'running') {
      store.toast('warn', '终端尚未运行', '正在尝试启动智能体…');
    }
    const ok = await terminalManager.send(session, text);
    if (!ok) store.toast('error', '发送失败', '请先解决终端启动错误。');
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void sendPrompt();
    }
  });

  terminalManager.attach(session, host, renderStage);

  return {
    refresh: () => {
      renderStage(currentState, null);
      try {
        terminalManager.focus(session.id);
      } catch {
        /* ignore */
      }
    },
  };
}

export function formatCommand(program: string, args: string[]): string {
  const quote = (s: string) => (/\s/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s);
  return [program, ...args].map(quote).join(' ');
}