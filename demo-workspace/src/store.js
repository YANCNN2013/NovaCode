import { clamp } from './utils.js';

export const PRIORITIES = ['low', 'normal', 'high'];

const PRIORITY_WEIGHT = { low: 1, normal: 3, high: 5 };
const PRIORITY_LABEL = { low: '低', normal: '普通', high: '高' };

/**
 * 内存任务仓库：负责任务的增删改查、筛选与统计。
 */
export class TaskStore {
  /**
   * @param {Array<Partial<{title: string, priority: string, estimate: number}>>} seed 初始任务
   */
  constructor(seed = []) {
    this.tasks = [];
    this.nextId = 1;
    for (const item of seed) this.add(item);
  }

  /**
   * 新增一个任务。
   * @param {{title: string, priority?: 'low' | 'normal' | 'high', estimate?: number}} input
   */
  add({ title, priority = 'normal', estimate = 30 }) {
    if (!title || !title.trim()) {
      throw new Error('任务标题不能为空');
    }
    if (!PRIORITIES.includes(priority)) {
      throw new Error(`未知优先级：${priority}`);
    }
    const task = {
      id: this.nextId++,
      title: title.trim(),
      priority,
      estimate: clamp(Math.round(Number(estimate) || 15), 5, 480),
      done: false,
      createdAt: Date.now()
    };
    this.tasks.push(task);
    return task;
  }

  find(id) {
    return this.tasks.find((task) => task.id === id) || null;
  }

  toggle(id) {
    const task = this.find(id);
    if (!task) return null;
    task.done = !task.done;
    return task;
  }

  remove(id) {
    const index = this.tasks.findIndex((task) => task.id === id);
    if (index < 0) return null;
    return this.tasks.splice(index, 1)[0];
  }

  active() {
    return this.tasks.filter((task) => !task.done);
  }

  byPriority(priority) {
    return this.tasks.filter((task) => task.priority === priority);
  }

  /**
   * 按关键字搜索标题（忽略大小写）。
   * @param {string} keyword
   */
  search(keyword) {
    const q = String(keyword || '').trim().toLowerCase();
    if (!q) return [...this.tasks];
    return this.tasks.filter((task) => task.title.toLowerCase().includes(q));
  }

  /** 汇总当前任务状态。 */
  stats() {
    const total = this.tasks.length;
    const done = this.tasks.filter((task) => task.done).length;
    const remainingMinutes = this.active().reduce((sum, task) => sum + task.estimate, 0);
    return {
      total,
      done,
      pending: total - done,
      remainingMinutes,
      completion: total ? Math.round((done / total) * 100) : 0
    };
  }
}

/**
 * 按优先级权重与预计时长对任务排序，用于生成冲刺计划。
 * 高优先级权重更高，同权重时优先选择耗时更短的任务。
 * @param {ReturnType<TaskStore['active']>} tasks
 */
export function sortForSprint(tasks) {
  return [...tasks].sort((a, b) => {
    const weightDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    if (weightDiff !== 0) return weightDiff;
    return a.estimate - b.estimate || a.id - b.id;
  });
}

/**
 * 在给定时间预算内挑选可以完成的任务集合（贪心策略）。
 * @param {TaskStore} store
 * @param {number} budgetMinutes 冲刺可用总时长（分钟）
 */
export function pickSprint(store, budgetMinutes) {
  let remaining = Math.max(0, Number(budgetMinutes) || 0);
  const picked = [];
  for (const task of sortForSprint(store.active())) {
    if (task.estimate <= remaining) {
      picked.push(task);
      remaining -= task.estimate;
    }
  }
  return picked;
}

export function priorityLabel(priority) {
  return PRIORITY_LABEL[priority] || priority;
}
