import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskStore, pickSprint, sortForSprint, priorityLabel } from '../src/store.js';
import { clamp, formatDuration, parseQuery, uniqueBy, colorFromText } from '../src/utils.js';
import { buildReport, completeTasks, createDemoStore, priorityBreakdown, queryTasks } from '../src/app.js';

test('clamp：限制取值范围并校验区间', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(99, 0, 10), 10);
  assert.throws(() => clamp(1, 10, 0), /min 不能大于 max/);
});

test('formatDuration：格式化分钟数', () => {
  assert.equal(formatDuration(0), '0 分钟');
  assert.equal(formatDuration(45), '45 分钟');
  assert.equal(formatDuration(60), '1 小时');
  assert.equal(formatDuration(95), '1 小时 35 分钟');
  assert.throws(() => formatDuration(-1), /非负数/);
});

test('parseQuery：解析并解码查询参数', () => {
  assert.deepEqual(parseQuery('?priority=high&keyword=%E6%B5%8B%E8%AF%95'), {
    priority: 'high',
    keyword: '测试'
  });
  assert.deepEqual(parseQuery(''), {});
});

test('uniqueBy 与 colorFromText：去重与确定性着色', () => {
  const list = [{ id: 1 }, { id: 2 }, { id: 1 }];
  assert.equal(uniqueBy(list, (item) => item.id).length, 2);
  assert.equal(colorFromText('high'), colorFromText('high'));
  assert.match(colorFromText('high'), /^hsl\(\d+, 68%, 58%\)$/);
});

test('TaskStore：新增、校验、切换与删除任务', () => {
  const store = new TaskStore();
  const task = store.add({ title: '  编写文档  ', priority: 'high', estimate: 999 });
  assert.equal(task.title, '编写文档');
  assert.equal(task.estimate, 480);
  assert.equal(store.tasks.length, 1);
  assert.throws(() => store.add({ title: '   ' }), /标题不能为空/);
  assert.throws(() => store.add({ title: 'x', priority: 'urgent' }), /未知优先级/);

  store.toggle(task.id);
  assert.equal(task.done, true);
  assert.equal(store.active().length, 0);
  assert.equal(store.remove(task.id).id, task.id);
  assert.equal(store.find(task.id), null);
});

test('sortForSprint 与 pickSprint：优先级优先，预算内贪心挑选', () => {
  const store = new TaskStore([
    { title: '低优先级长任务', priority: 'low', estimate: 90 },
    { title: '高优先级短任务', priority: 'high', estimate: 30 },
    { title: '高优先级长任务', priority: 'high', estimate: 60 },
    { title: '普通任务', priority: 'normal', estimate: 30 }
  ]);
  const ordered = sortForSprint(store.active());
  assert.deepEqual(ordered.map((t) => t.title), ['高优先级短任务', '高优先级长任务', '普通任务', '低优先级长任务']);
  const planned = pickSprint(store, 120);
  assert.deepEqual(planned.map((t) => t.title), ['高优先级短任务', '高优先级长任务', '普通任务']);
});

test('示例数据：报告、查询与完成统计', () => {
  const store = createDemoStore();
  assert.equal(store.tasks.length, 6);
  assert.equal(priorityLabel('high'), '高');
  assert.deepEqual(priorityBreakdown(store), { high: 2, normal: 2, low: 2 });
  const report = buildReport(store);
  assert.match(report, /任务总数：6/);
  assert.match(report, /剩余工时/);

  const high = queryTasks(store, 'priority=high&sort=estimate');
  assert.deepEqual(high.map((t) => t.title), ['设计任务数据模型', '梳理项目需求与验收标准']);

  completeTasks(store, [store.tasks[0].id, store.tasks[0].id]);
  assert.equal(store.stats().done, 1);
  assert.ok(store.stats().completion > 0);
  const doneColors = completeTasks(store, []);
  assert.ok(doneColors.every((item) => item.color.startsWith('hsl(')));
});
