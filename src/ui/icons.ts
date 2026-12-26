export type IconName =
  | 'command'
  | 'plus'
  | 'settings'
  | 'terminal'
  | 'diff'
  | 'files'
  | 'brief'
  | 'merge'
  | 'folder'
  | 'folder-open'
  | 'branch'
  | 'check'
  | 'x'
  | 'chevron-right'
  | 'chevron-down'
  | 'refresh'
  | 'play'
  | 'stop'
  | 'send'
  | 'copy'
  | 'external'
  | 'trash'
  | 'alert'
  | 'info'
  | 'clock'
  | 'search'
  | 'minimize'
  | 'maximize'
  | 'close'
  | 'arrow-up-right'
  | 'git-commit'
  | 'undo'
  | 'file'
  | 'save'
  | 'cpu'
  | 'download'
  | 'spark'
  | 'panel';

const paths: Record<IconName, string> = {
  command: '<path d="M9 6v12M15 6v12M6 9h12M6 15h12" />',
  plus: '<path d="M12 5v14M5 12h14" />',
  settings:
    '<path d="M4 7h9M17 7h3M4 17h3M11 17h9M4 12h16" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /><circle cx="12" cy="12" r="0.4" fill="currentColor" />',
  terminal: '<path d="m5 7 4.5 4.5L5 16M12 16h7" />',
  diff: '<path d="M7 4v10M4 7h6M16 20V10M13 17h6" />',
  files: '<path d="M4 6h6l2 2h8v10H4z" />',
  brief: '<path d="M6 4h9l3 3v13H6z" /><path d="M9 11h6M9 15h5M9 7h3" />',
  merge: '<circle cx="7" cy="5" r="2" /><circle cx="7" cy="19" r="2" /><circle cx="17" cy="9" r="2" /><path d="M7 7v10M17 11c0 3-5 3-10 6" />',
  folder: '<path d="M3.5 6.5h6l2 2h9v10.5h-17z" />',
  'folder-open': '<path d="M3.5 6.5h6l2 2h8v3M3.5 10.5h17l-2 8.5h-15z" />',
  branch: '<circle cx="6" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="7" r="2" /><path d="M6 7v10M18 9c0 4-6 4.5-11 6.5" />',
  check: '<path d="m5 12.5 4.5 4.5L19 6.5" />',
  x: '<path d="M6 6l12 12M18 6 6 18" />',
  'chevron-right': '<path d="m9 6 6 6-6 6" />',
  'chevron-down': '<path d="m6 9 6 6 6-6" />',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />',
  play: '<path d="M8 5.5v13l10.5-6.5z" />',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1" />',
  send: '<path d="M4 12 20 4l-5 16-4.5-6z" /><path d="m10.5 14 9.5-10" />',
  copy: '<rect x="8" y="8" width="11" height="11" rx="1.5" /><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8" />',
  external: '<path d="M13 5h6v6M19 5l-8 8M11 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-5" />',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5" />',
  alert: '<path d="M12 4 3.5 19h17z" /><path d="M12 10v4M12 16.5v.3" />',
  info: '<circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8v.3" />',
  clock: '<circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" />',
  search: '<circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" />',
  minimize: '<path d="M5 12h14" />',
  maximize: '<rect x="5.5" y="5.5" width="13" height="13" rx="1" />',
  close: '<path d="M6 6l12 12M18 6 6 18" />',
  'arrow-up-right': '<path d="M7 17 17 7M9 7h8v8" />',
  'git-commit': '<circle cx="12" cy="12" r="3.5" /><path d="M3.5 12h5M15.5 12h5" />',
  undo: '<path d="M8 5 4 9l4 4" /><path d="M4 9h10a6 6 0 0 1 0 12h-2" />',
  file: '<path d="M6.5 3.5h7l4 4v13h-11z" /><path d="M13.5 3.5v4h4" />',
  save: '<path d="M5 4h11l3 3v13H5z" /><path d="M8 4v6h8V4M8 20v-6h8v6" />',
  cpu: '<rect x="7" y="7" width="10" height="10" rx="1.5" /><rect x="10" y="10" width="4" height="4" /><path d="M9 3.5V7M15 3.5V7M9 17v3.5M15 17v3.5M3.5 9H7M3.5 15H7M17 9h3.5M17 15h3.5" />',
  download: '<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14" />',
  spark: '<path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18.5l-1.8-5.9L4.5 10.8 10.2 9z" />',
  panel: '<rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M9 4.5v15" />',
};

export function icon(name: IconName, size = 16): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? ''}</svg>`;
}

export function brandMark(size = 22): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <rect x="1" y="1" width="30" height="30" rx="7" fill="currentColor"/>
    <path d="M9 22.5V9.5h2.4L20.8 20V9.5h2.4v13h-2.4L11.4 12.3v10.2z" fill="var(--brand-ink, #101210)"/>
    <path d="M21.6 6.5 12.8 25.5" stroke="var(--brand-accent, #ff5a1f)" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;
}