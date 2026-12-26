import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauri } from '../bridge';
import { store } from '../store';
import type { UiContext } from './context';
import { h, iconButton, iconEl } from './dom';
import { brandMark } from './icons';

export function renderTitlebar(container: HTMLElement, ctx: UiContext): void {
  container.innerHTML = '';
  const brand = h('div', { class: 'titlebar-brand', 'data-tauri-drag-region': '' });
  const glyph = h('span', { class: 'brand-glyph', html: brandMark(20) });
  brand.append(glyph, h('span', { class: 'brand-word' }, 'NOVA'), h('span', { class: 'brand-sub' }, 'ADE'));

  let crumbs: (string | HTMLElement)[] = [];
  if (store.route.view === 'home') {
    crumbs = ['MISSION CONTROL', `${store.state.sessions.filter((s) => !s.archived).length} sessions`, `${store.state.repos.length} repositories`];
  } else if (store.route.view === 'settings') {
    crumbs = ['SETTINGS', 'config.json'];
  } else if (store.route.view === 'race') {
    const race = store.race(store.route.raceId);
    crumbs = race
      ? ['AGENT RACE', race.title, `${race.candidateIds.length} candidates`]
      : ['AGENT RACE', `${store.state.races.length} ${store.state.races.length === 1 ? 'race' : 'races'}`];
  } else {
    const session = store.session(store.route.sessionId);
    if (session) {
      crumbs = [
        h('span', { class: 'crumb-strong' }, session.repoPath.split(/[\\/]/).filter(Boolean).pop() || 'repo'),
        session.branch,
        `isolated worktree`,
      ];
    } else {
      crumbs = ['SESSION'];
    }
  }
  const center = h('div', { class: 'titlebar-center', 'data-tauri-drag-region': '' });
  crumbs.forEach((c, i) => {
    if (i > 0) center.appendChild(h('span', { class: 'crumb-sep' }, '/'));
    if (typeof c === 'string') center.appendChild(h('span', null, c));
    else center.appendChild(c);
  });

  const controls = h('div', { class: 'titlebar-controls' });
  const win = isTauri ? getCurrentWindow() : null;
  const minBtn = h(
    'button',
    {
      class: 'win-btn',
      type: 'button',
      title: '最小化',
      'aria-label': '最小化',
      onClick: () => void win?.minimize(),
    },
    iconEl('minimize', 13),
  );
  const maxBtn = h(
    'button',
    {
      class: 'win-btn',
      type: 'button',
      title: '最大化 / 还原',
      'aria-label': '最大化 / 还原',
      onClick: () => void win?.toggleMaximize(),
    },
    iconEl('maximize', 12),
  );
  const closeBtn = h(
    'button',
    {
      class: 'win-btn close',
      type: 'button',
      title: '关闭',
      'aria-label': '关闭',
      onClick: () => void win?.close(),
    },
    iconEl('close', 13),
  );
  controls.append(minBtn, maxBtn, closeBtn);

  const bar = h('header', { class: 'titlebar', 'data-tauri-drag-region': '' }, brand, center, controls);
  if (isTauri) {
    center.addEventListener('dblclick', () => void win?.toggleMaximize());
  }
  container.appendChild(bar);
}