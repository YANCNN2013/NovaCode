/**
 * NovaCode 示例项目入口。
 * 运行：node src/app.js
 * 测试：node --test tests/store.test.js
 * 调试：在编辑器行号左侧点击设置断点，然后按 F5。
 */
import { TaskStore, pickSprint, priorityLabel, sortForSprint } from './store.js';
import { colorFromText, formatDuration, parseQuery, uniqueBy } from './utils.js';

/**
 * 创建一个带示例数据的任务仓库。
 * @returns {TaskStore}
 */
export function createDemoStore() {
  return new TaskStore([
    { title: '梳理项目需求与验收标准', priority: 'high', estimate: 45 },
    { title: '设计任务数据模型', priority: 'high', estimate: 30 },
    { title: '实现任务筛选与排序', priority: 'normal', estimate: 60 },
    { title: '补充单元测试', priority: 'normal', estimate: 40 },
    { title: '整理发布说明', priority: 'low', estimate: 20 },
    { title: '优化控制台输出格式', priority: 'low', estimate: 15 }
  ]);
}

/**
 * 计算每个优先级的任务数量分布。
 * @param {TaskStore} store
 */
export function priorityBreakdown(store) {
  const breakdown = { high: 0, normal: 0, low: 0 };
  for (const task of store.tasks) {
    breakdown[task.priority] = (breakdown[task.priority] || 0) + 1;
  }
  return breakdown;
}

/**
 * 生成便于终端阅读的文本报告。
 * @param {TaskStore} store
 */
export function buildReport(store) {
  const stats = store.stats();
  const lines = [];
  lines.push('════════ NovaCode Demo · 任务面板 ════════');
  lines.push(`任务总数：${stats.total} ｜ 已完成：${stats.done} ｜ 待办：${stats.pending}`);
  lines.push(`完成进度：${stats.completion}% ｜ 剩余工时：${formatDuration(stats.remainingMinutes)}`);
  lines.push('');
  lines.push('── 待办任务（按冲刺优先级排序）──');
  const active = sortForSprint(store.active());
  active.forEach((task, index) => {
    const label = `[${priorityLabel(task.priority)}]`.padEnd(5, '　');
    lines.push(`${String(index + 1).padStart(2, ' ')}. ${label} ${task.title}  ·  ${formatDuration(task.estimate)}`);
  });
  if (!active.length) lines.push('  （全部完成，休息一下吧）');
  lines.push('');
  lines.push('── 优先级分布 ──');
  const dist = priorityBreakdown(store);
  for (const key of Object.keys(dist)) {
    lines.push(`  ${priorityLabel(key).padEnd(2, '　')}：${'■'.repeat(dist[key])} ${dist[key]} 个`);
  }
  return lines.join('\n');
}

/**
 * 按照查询条件过滤任务，例如 "priority=high&keyword=测试"。
 * @param {TaskStore} store
 * @param {string} queryString
 */
export function queryTasks(store, queryString) {
  const query = parseQuery(queryString);
  let list = [...store.tasks];
  if (query.priority) list = list.filter((task) => task.priority === query.priority);
  if (query.keyword) list = store.search(query.keyword).filter((task) => list.includes(task));
  if (query.sort === 'estimate') list.sort((a, b) => a.estimate - b.estimate);
  return list;
}

/**
 * 标记若干任务为已完成，并返回去重后的标签颜色。
 * @param {TaskStore} store
 * @param {number[]} ids
 */
export function completeTasks(store, ids) {
  for (const id of ids) {
    const task = store.find(id);
    if (task && !task.done) task.done = true;
  }
  const tags = uniqueBy(store.tasks.map((task) => task.priority), (item) => item);
  return tags.map((tag) => ({ tag, color: colorFromText(tag) }));
}

/**
 * 入口函数：整理今天的冲刺计划并输出报告。
 */
export function main() {
  const store = createDemoStore();

  // 先完成一项已经做完的任务，观察统计变化。
  store.toggle(store.tasks[0].id);

  const budget = 120;
  const sprint = pickSprint(store, budget);
  const sprintMinutes = sprint.reduce((sum, task) => sum + task.estimate, 0);

  console.log(buildReport(store));
  console.log('');
  console.log(`── ${formatDuration(budget)} 冲刺计划 ──`);
  for (const task of sprint) {
    console.log(`  • ${task.title}（${formatDuration(task.estimate)}）`);
  }
  console.log(`  合计 ${sprint.length} 项，预计占用 ${formatDuration(sprintMinutes)}。`);

  const highQuery = queryTasks(store, 'priority=high&sort=estimate');
  console.log('');
  console.log(`高优先级待办查询结果：${highQuery.map((task) => task.title).join(' / ') || '无'}`);

  completeTasks(store, [store.tasks[1].id]);
  console.log(`再次统计：完成度 ${store.stats().completion}%，剩余 ${formatDuration(store.stats().remainingMinutes)}。`);
  return store;
}

const entry = typeof process !== 'undefined' && process.argv && process.argv[1];
const isDirectRun = Boolean(entry && /(?:^|[\\/])app\.js$/.test(entry));
if (isDirectRun) {
  main();
}
