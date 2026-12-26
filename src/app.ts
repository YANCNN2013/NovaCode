import { api, errorText, isTauri, pickFolder } from './bridge';
import { store } from './store';
import type { Repo, Session, TabId } from './types';
import type { ConfirmOptions, UiContext } from './ui/context';
import { button, h, iconEl, uid } from './ui/dom';
import { renderTitlebar } from './ui/titlebar';
import { renderSidebar } from './ui/sidebar';
import { renderHome } from './ui/home';
import { renderSessionView } from './ui/session';
import { renderRaceHub, renderRaceView } from './ui/race';
import { renderSettings } from './ui/settings';
import { closeModal, hasOpenModal, modalEscape, openConfirmModal, openMergeModal, openNewRaceModal, openNewSessionModal } from './ui/modals';
import { closePalette, isPaletteOpen, openCommandPalette } from './ui/palette';

export class App implements UiContext {
  private titlebarHost!: HTMLElement;
  private sidebarEl!: HTMLElement;
  private mainEl!: HTMLElement;
  private toastRoot!: HTMLElement;
  private modalRoot!: HTMLElement;
  private paletteRoot!: HTMLElement;
  private mainCleanup: (() => void) | null = null;
  private lastMainReason = '';

  async init(): Promise<void> {
    await store.init();
    this.buildShell();
    store.subscribe((reason) => this.onStoreChange(reason));
    window.addEventListener('nova:refresh-sidebar', () => this.refreshSidebar());
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('beforeunload', () => void store.flush());
    this.renderAll();
    if (store.preview) {
      document.documentElement.dataset.preview = 'true';
    }
    if (isTauri) {
      // Keep the persisted config in sync when the window is closed from the OS.
      window.addEventListener('blur', () => {
        if (store.ready) void store.flush();
      });
    }
  }

  private buildShell(): void {
    const app = document.getElementById('app');
    if (!app) throw new Error('#app not found');
    app.innerHTML = '';
    this.titlebarHost = h('div', { id: 'titlebar-host' });
    this.sidebarEl = h('aside', { id: 'sidebar', class: 'sidebar' });
    this.mainEl = h('main', { id: 'main', class: 'main' });
    this.toastRoot = h('div', { id: 'toast-root', class: 'toast-stack' });
    this.modalRoot = h('div', { id: 'modal-root' });
    this.paletteRoot = h('div', { id: 'palette-root' });
    const body = h('div', { class: 'app-body' }, this.sidebarEl, this.mainEl);
    const shell = h('div', { class: 'app-shell' }, this.titlebarHost, body);
    app.append(shell, this.toastRoot, this.modalRoot, this.paletteRoot);
  }

  private onStoreChange(reason: string): void {
    this.renderToasts();
    if (reason === 'toast') return;
    this.renderTitlebar();
    this.updateSidebarRendering();
    if (reason === 'stats') {
      if (store.route.view === 'home') this.renderMain();
      return;
    }
    if (reason === 'agents') {
      if (store.route.view === 'home' || store.route.view === 'settings') this.renderMain();
      return;
    }
    if (reason === 'route' || reason === 'update' || reason === 'theme' || reason === 'settings') {
      this.renderMain();
      return;
    }
    this.renderMain();
  }

  private renderAll(): void {
    this.renderTitlebar();
    this.updateSidebarRendering();
    this.renderMain();
    this.renderToasts();
  }

  private renderTitlebar(): void {
    renderTitlebar(this.titlebarHost, this);
  }

  private updateSidebarRendering(): void {
    renderSidebar(this.sidebarEl, this);
  }

  private renderMain(): void {
    if (this.mainCleanup) {
      try {
        this.mainCleanup();
      } catch {
        /* ignore */
      }
      this.mainCleanup = null;
    }
    this.mainEl.innerHTML = '';
    this.mainEl.className = 'main';
    const route = store.route;
    if (route.view === 'home') {
      const view = h('div', { class: 'view' });
      renderHome(view, this);
      this.mainEl.appendChild(view);
    } else if (route.view === 'settings') {
      const view = h('div', { class: 'view' });
      renderSettings(view, this);
      this.mainEl.appendChild(view);
    } else if (route.view === 'race') {
      const view = h('div', { class: 'view' });
      if (route.raceId) {
        const race = store.race(route.raceId);
        if (!race) {
          this.mainEl.appendChild(
            h(
              'div',
              { class: 'diff-empty', style: 'flex:1' },
              h('div', { class: 'big-glyph' }, iconEl('alert', 20)),
              h('h3', null, '找不到这场同题多跑'),
              h('p', null, '它可能已从配置文件中移除。返回任务看板继续管理其他任务。'),
              button('返回 Mission Control', { icon: 'panel', variant: 'outline', size: 'md', onClick: () => this.openHome() }),
            ),
          );
          return;
        }
        const cleanup = renderRaceView(view, race, this);
        this.mainCleanup = cleanup;
      } else {
        renderRaceHub(view, this);
      }
      this.mainEl.appendChild(view);
    } else if (route.view === 'session') {
      const session = store.session(route.sessionId);
      if (!session) {
        this.renderMissing();
        return;
      }
      const view = h('div', { class: 'view' });
      const cleanup = renderSessionView(view, session, this);
      this.mainCleanup = cleanup;
      this.mainEl.appendChild(view);
    }
  }

  private renderMissing(): void {
    this.mainEl.appendChild(
      h(
        'div',
        { class: 'diff-empty', style: 'flex:1' },
        h('div', { class: 'big-glyph' }, iconEl('alert', 20)),
        h('h3', null, '找不到这个会话'),
        h('p', null, '它可能已从配置文件中移除。返回 Mission Control 继续管理其他任务。'),
        button('返回 Mission Control', { icon: 'panel', variant: 'outline', size: 'md', onClick: () => this.openHome() }),
      ),
    );
  }

  private renderToasts(): void {
    this.toastRoot.innerHTML = '';
    for (const t of store.toasts) {
      const ic = t.kind === 'success' ? 'check' : t.kind === 'error' ? 'alert' : t.kind === 'warn' ? 'alert' : 'info';
      this.toastRoot.appendChild(
        h(
          'div',
          { class: `toast ${t.kind}` },
          h('span', { style: 'margin-top:1px;color:var(--text-2)' }, iconEl(ic, 15)),
          h('div', { class: 't-body' }, h('div', { class: 't-title' }, t.title), t.detail ? h('div', { class: 't-detail' }, t.detail) : null),
          h(
            'button',
            { class: 't-close', type: 'button', title: '关闭提示', onClick: () => store.dismissToast(t.id) },
            iconEl('close', 12),
          ),
        ),
      );
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (e.key === 'Escape') {
      if (isPaletteOpen()) {
        e.preventDefault();
        closePalette();
      } else if (hasOpenModal()) {
        e.preventDefault();
        modalEscape();
      }
      return;
    }
    if (hasOpenModal()) return;
    if (mod && key === 'k') {
      e.preventDefault();
      openCommandPalette(this);
      return;
    }
    if (mod && key === 'n') {
      e.preventDefault();
      this.newSession();
      return;
    }
    if (mod && e.shiftKey && key === 'r') {
      e.preventDefault();
      this.openRace();
      return;
    }
    if (mod && (e.key === ',' || e.code === 'Comma')) {
      e.preventDefault();
      this.openSettings();
      return;
    }
    if (e.altKey && ['1', '2', '3', '4'].includes(e.key)) {
      if (store.route.view === 'session') {
        e.preventDefault();
        const tabs: TabId[] = ['terminal', 'changes', 'files', 'brief'];
        this.openTab(tabs[Number(e.key) - 1]);
      }
      return;
    }
    if (mod && key === 's') {
      if (store.route.view === 'session' && store.route.tab === 'files') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('nova:editor-save', { detail: 'save' }));
      }
    }
  }

  // ── UiContext implementation ────────────────────────────────────────────

  openHome(): void {
    closeModal();
    closePalette();
    store.setRoute({ view: 'home' });
  }

  openSettings(): void {
    closeModal();
    closePalette();
    store.setRoute({ view: 'settings' });
  }

  openSession(id: string, tab?: TabId): void {
    const current = store.route;
    const keepTab = !tab && current.view === 'session' && current.sessionId === id;
    const target = store.session(id);
    if (!target) {
      store.toast('error', '会话不存在');
      return;
    }
    store.setRoute({ view: 'session', sessionId: id, tab: keepTab ? current.tab ?? 'terminal' : tab ?? 'terminal' });
  }

  openTab(tab: TabId): void {
    const current = store.route;
    if (current.view !== 'session' || !current.sessionId) return;
    store.setRoute({ view: 'session', sessionId: current.sessionId, tab });
  }

  openRace(raceId?: string): void {
    closeModal();
    closePalette();
    store.setRoute({ view: 'race', raceId });
  }

  newRace(repoId?: string): void {
    closePalette();
    if (!store.state.repos.length) {
      store.toast('info', '先添加一个 Git 仓库', '接入仓库后才能发起同题多跑');
      void this.addRepo(false);
      return;
    }
    openNewRaceModal(this, repoId);
  }

  newSession(repoId?: string): void {
    closePalette();
    if (!store.state.repos.length) {
      void this.addRepo(true);
      return;
    }
    openNewSessionModal(this, repoId);
  }

  async addRepo(thenNew = false): Promise<void> {
    let picked: string | null = null;
    try {
      picked = await pickFolder();
    } catch (err) {
      store.toast('error', '无法打开目录选择器', errorText(err));
      return;
    }
    if (!picked) return;
    const normalized = picked.replace(/[\\/]+$/, '');
    const existing = store.state.repos.find((r) => r.path.toLowerCase() === normalized.toLowerCase());
    if (existing) {
      store.toast('info', '仓库已在列表中', existing.name);
      if (thenNew) openNewSessionModal(this, existing.id);
      return;
    }
    try {
      const info = await api.checkRepo(picked);
      const repo: Repo = { id: uid('repo'), name: info.name, path: info.root, addedAt: Date.now() };
      if (store.state.repos.some((r) => r.path.toLowerCase() === repo.path.toLowerCase())) {
        store.toast('info', '仓库已在列表中', repo.name);
        return;
      }
      store.update((s) => {
        s.repos.push(repo);
      });
      void store.refreshBranches(repo.path);
      store.toast('success', '已接入仓库', `${repo.name} · 当前分支 ${info.branch}`);
      if (thenNew) openNewSessionModal(this, repo.id);
    } catch (err) {
      store.toast('error', '无法接入这个目录', errorText(err));
    }
  }

  openMerge(session: Session): void {
    if (session.status === 'merged') {
      store.toast('info', '这个会话已经合并过了', session.branch);
      return;
    }
    openMergeModal(session, this);
  }

  confirm(opts: ConfirmOptions): Promise<boolean> {
    return openConfirmModal(opts);
  }

  refreshSidebar(): void {
    this.updateSidebarRendering();
  }

  refreshCurrentSession(): void {
    const session = store.session(store.route.sessionId);
    if (session) {
      void store.refreshStat(session).then(() => {
        window.dispatchEvent(new Event('nova:refresh-sidebar'));
        if (store.route.view === 'home') store.emit('stats');
      });
    }
    this.renderMain();
  }

  async copy(text: string, label = '内容'): Promise<void> {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      store.toast('success', `已复制${label}`);
    } catch (err) {
      store.toast('error', '复制失败', errorText(err));
    }
  }
}

export function createApp(): App {
  return new App();
}