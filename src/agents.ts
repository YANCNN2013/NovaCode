import type { AgentPreset, AppPaths, Session } from './types';

export const BUILTIN_AGENTS: AgentPreset[] = [
  {
    id: 'shell',
    name: 'Shell',
    program: '',
    args: [],
    promptMode: 'none',
    color: '#9aa69b',
    tagline: 'Raw shell inside the task worktree.',
  },
  {
    id: 'claude',
    name: 'Claude Code',
    program: 'claude',
    args: [],
    promptMode: 'arg',
    color: '#d97757',
    tagline: 'Anthropic CLI agent, uses your local login.',
  },
  {
    id: 'codex',
    name: 'Codex',
    program: 'codex',
    args: [],
    promptMode: 'arg',
    color: '#e7e5dc',
    tagline: 'OpenAI Codex CLI in interactive mode.',
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    program: 'opencode',
    args: [],
    promptMode: 'stdin',
    color: '#7aa2f7',
    tagline: 'Open-source terminal coding agent.',
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    program: 'gemini',
    args: [],
    promptMode: 'arg',
    color: '#8ab4f8',
    tagline: 'Google Gemini terminal agent.',
  },
  {
    id: 'aider',
    name: 'Aider',
    program: 'aider',
    args: [],
    promptMode: 'stdin',
    color: '#7ee787',
    tagline: 'Pair-programming agent with git-native commits.',
  },
  {
    id: 'goose',
    name: 'Goose',
    program: 'goose',
    args: [],
    promptMode: 'stdin',
    color: '#c8a2ff',
    tagline: 'Block local agent, extensible through MCP.',
  },
  {
    id: 'crush',
    name: 'Crush',
    program: 'crush',
    args: [],
    promptMode: 'stdin',
    color: '#ff8fb1',
    tagline: 'Charm terminal coding agent.',
  },
  {
    id: 'amp',
    name: 'Amp',
    program: 'amp',
    args: [],
    promptMode: 'stdin',
    color: '#f0c674',
    tagline: 'Sourcegraph Amp CLI.',
  },
  {
    id: 'cursor',
    name: 'Cursor Agent',
    program: 'cursor-agent',
    args: [],
    promptMode: 'arg',
    color: '#b7bcc4',
    tagline: 'Cursor headless CLI agent.',
  },
  {
    id: 'qwen',
    name: 'Qwen Code',
    program: 'qwen',
    args: [],
    promptMode: 'arg',
    color: '#8fd3ff',
    tagline: 'Qwen Code CLI.',
  },
];

export function allAgents(custom: AgentPreset[]): AgentPreset[] {
  const seen = new Set(BUILTIN_AGENTS.map((a) => a.id));
  return [...BUILTIN_AGENTS, ...custom.filter((a) => !seen.has(a.id))];
}

export function shellAgent(paths: AppPaths): AgentPreset {
  const shell = BUILTIN_AGENTS[0];
  const isWin = paths.platform === 'windows';
  return {
    ...shell,
    program: paths.shell,
    args: isWin ? ['-NoLogo'] : ['-l'],
  };
}

export function commandForAgent(agent: AgentPreset, brief: string): { program: string; args: string[] } {
  const args = [...agent.args];
  const trimmed = brief.trim();
  if (agent.promptMode === 'arg' && trimmed) {
    args.push(trimmed.slice(0, 6000));
  }
  return { program: agent.program, args };
}

export function resumeArgs(session: Session): string[] {
  // For resumed sessions, never re-send the brief as an argument.
  return [...session.args];
}

export function sanitizeAgent(a: Partial<AgentPreset>): AgentPreset {
  const mode = a.promptMode === 'arg' || a.promptMode === 'stdin' || a.promptMode === 'none' ? a.promptMode : 'stdin';
  return {
    id: String(a.id || ''),
    name: String(a.name || 'Custom agent'),
    program: String(a.program || ''),
    args: Array.isArray(a.args) ? a.args.map(String) : [],
    promptMode: mode,
    color: String(a.color || '#f2b544'),
    tagline: String(a.tagline || 'Custom command'),
    custom: true,
  };
}

export function splitArgs(input: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (const ch of input) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}