import { icon, type IconName } from './icons';

type Child = Node | string | number | null | undefined | false;

type Props = Record<string, unknown> & {
  class?: string;
  className?: string;
  html?: string;
  onClick?: (e: MouseEvent) => void;
  onDblClick?: (e: MouseEvent) => void;
  onInput?: (e: Event) => void;
  onKeyDown?: (e: KeyboardEvent) => void;
  onSubmit?: (e: SubmitEvent) => void;
  onBlur?: (e: FocusEvent) => void;
  onFocus?: (e: FocusEvent) => void;
  onChange?: (e: Event) => void;
  onMouseDown?: (e: MouseEvent) => void;
};

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class' || key === 'className') {
        el.className = String(value);
      } else if (key === 'html') {
        el.innerHTML = String(value);
      } else if (key.startsWith('on') && typeof value === 'function') {
        el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
      } else if (key === 'value' && (tag === 'input' || tag === 'textarea' || tag === 'select')) {
        (el as HTMLInputElement).value = String(value);
      } else if (key === 'checked' && tag === 'input') {
        (el as HTMLInputElement).checked = Boolean(value);
      } else if (key === 'disabled' && ('disabled' in el)) {
        (el as HTMLButtonElement).disabled = Boolean(value);
      } else if (key === 'spellcheck' || key === 'autocomplete' || key === 'autofocus') {
        el.setAttribute(key, String(value));
      } else if (typeof value === 'boolean') {
        if (value) el.setAttribute(key, '');
      } else {
        el.setAttribute(key, String(value));
      }
    }
  }
  append(el, children);
  return el;
}

export function append(parent: Node, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (child instanceof Node) parent.appendChild(child);
    else parent.appendChild(document.createTextNode(String(child)));
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

export function iconEl(name: IconName, size = 16, cls = ''): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = `icon ${cls}`.trim();
  span.innerHTML = icon(name, size);
  return span;
}

export function button(
  label: string,
  opts: {
    icon?: IconName;
    variant?: 'primary' | 'ghost' | 'outline' | 'danger' | 'quiet';
    size?: 'sm' | 'md' | 'lg';
    title?: string;
    disabled?: boolean;
    class?: string;
    onClick?: (e: MouseEvent) => void;
  } = {},
): HTMLButtonElement {
  const { icon: ic, variant = 'ghost', size = 'md', title, disabled, class: cls, onClick } = opts;
  const btn = h(
    'button',
    {
      class: `btn btn-${variant} btn-${size} ${cls ?? ''}`.trim(),
      type: 'button',
      title: title ?? label,
      disabled,
      onClick,
    },
    ic ? iconEl(ic, size === 'sm' ? 13 : 15) : null,
    label ? h('span', { class: 'btn-label' }, label) : null,
  );
  return btn;
}

export function iconButton(
  ic: IconName,
  title: string,
  onClick: (e: MouseEvent) => void,
  opts: { variant?: 'ghost' | 'outline' | 'danger' | 'quiet'; size?: 'sm' | 'md' | 'lg'; active?: boolean; class?: string } = {},
): HTMLButtonElement {
  const { variant = 'quiet', size = 'md', active = false, class: cls } = opts;
  return h(
    'button',
    {
      class: `btn btn-${variant} btn-${size} btn-icon-only ${active ? 'is-active' : ''} ${cls ?? ''}`.trim(),
      type: 'button',
      title,
      'aria-label': title,
      onClick,
    },
    iconEl(ic, size === 'sm' ? 13 : 15),
  );
}

export function badge(text: string, cls = ''): HTMLSpanElement {
  return h('span', { class: `badge ${cls}`.trim() }, text);
}

export function relativeTime(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  const hh = Math.floor(m / 60);
  if (hh < 24) return `${hh} 小时前`;
  const d = Math.floor(hh / 24);
  if (d < 30) return `${d} 天前`;
  return new Date(ts).toLocaleDateString();
}

export function shortPath(p: string, max = 44): string {
  if (p.length <= max) return p;
  return `${p.slice(0, 10)}…${p.slice(-(max - 11))}`;
}

export function slugify(text: string): string {
  const ascii = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const stamp = Math.random().toString(36).slice(2, 6);
  return `${ascii || 'task'}-${stamp}`;
}

export function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}