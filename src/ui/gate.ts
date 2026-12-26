import type { GateCheck, GateCheckStatus, GateReport, GateVerdict } from '../types';
import { badge, h, iconEl } from './dom';
import type { IconName } from './icons';

export function verdictLabel(verdict: GateVerdict): string {
  return verdict === 'pass' ? 'PASS' : verdict === 'warn' ? 'PASS · NOTES' : 'BLOCKED';
}

export function verdictClass(verdict: GateVerdict): string {
  return verdict === 'pass' ? 'green' : verdict === 'warn' ? 'amber' : 'red';
}

export function verdictBadge(verdict: GateVerdict): HTMLSpanElement {
  return badge(verdictLabel(verdict), verdictClass(verdict));
}

function checkIcon(status: GateCheckStatus): IconName {
  if (status === 'pass') return 'check';
  if (status === 'fail') return 'x';
  if (status === 'warn') return 'alert';
  return 'clock';
}

export function gateCounts(gate: GateReport): { passed: number; failed: number; total: number } {
  const total = gate.checks.filter((c) => c.status !== 'skip').length;
  const passed = gate.checks.filter((c) => c.status === 'pass' || c.status === 'warn').length;
  const failed = gate.checks.filter((c) => c.status === 'fail').length;
  return { passed, failed, total };
}

export function renderGateChecks(gate: GateReport, opts: { showOutput?: boolean; dense?: boolean } = {}): HTMLElement {
  const { showOutput = true, dense = false } = opts;
  const wrap = h('div', { class: `gate-checks ${dense ? 'is-dense' : ''}` });
  const { passed, total } = gateCounts(gate);
  wrap.appendChild(
    h(
      'div',
      { class: 'gate-head' },
      h('span', { class: 'gate-title' }, iconEl('check', 12), '合并闸门'),
      h('span', { class: 'gate-score' }, `${passed}/${total} 通过`),
      verdictBadge(gate.verdict),
    ),
  );
  const list = h('div', { class: 'gate-list' });
  for (const c of gate.checks) list.appendChild(gateRow(c));
  wrap.appendChild(list);
  if (showOutput && gate.verification && gate.verification.output.trim()) {
    wrap.appendChild(
      h(
        'details',
        { class: 'gate-output', open: gate.verification && !gate.verification.passed ? true : undefined },
        h('summary', null, gate.verification.passed ? '验证输出' : '查看失败的验证输出'),
        h('pre', { class: 'mono' }, gate.verification.output),
      ),
    );
  }
  return wrap;
}

function gateRow(c: GateCheck): HTMLElement {
  return h(
    'div',
    { class: `gate-row status-${c.status}`, title: c.detail },
    h('span', { class: `gate-icon ${c.status}` }, iconEl(checkIcon(c.status as GateCheckStatus), 12)),
    h(
      'span',
      { class: 'gate-row-main' },
      h('span', { class: 'gate-label' }, c.label),
      h('span', { class: 'gate-detail' }, c.detail),
    ),
  );
}

export function gateFailureSummary(gate: GateReport): string {
  const failed = gate.checks.filter((c) => c.status === 'fail');
  if (!failed.length) return '';
  return failed.map((c) => `${c.label}：${c.detail}`).join('；');
}