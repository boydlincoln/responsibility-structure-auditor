/* 责任结构诊断器 · 内核单元测试（零依赖，node test/core.test.js） */
'use strict';

const assert = require('assert');
const C = require('../js/core.js');

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  \u2713 ' + name);
  } catch (e) {
    failed += 1;
    failures.push({ name: name, error: e });
    console.log('  \u2717 ' + name + '\n      ' + (e && e.message));
  }
}

function node(stage, role, holder, extra) {
  return Object.assign({
    id: C.uid('n'),
    stage: stage,
    role: role,
    holder: holder,
    granularity: 'person',
    status: 'not_started'
  }, extra || {});
}

function makeTask(partial, opts) {
  const t = C.normalizeTask(Object.assign({
    title: '测试任务',
    status: 'active',
    created_at: '2026-01-01',
    stages: [],
    nodes: [],
    edges: []
  }, partial || {}));
  if (!opts || opts.grammar !== false) C.ensureGrammarEdges(t);
  return t;
}

function findingsOf(task, type, today) {
  const r = C.diagnose([task], { today: today || '2026-01-20' });
  return r.findings.filter(function (f) {
    return f.taskId === task.id && (!type || f.type === type);
  });
}

function edgeBetween(task, from, to) {
  return task.edges.filter(function (e) { return e.from === from && e.to === to; })[0] || null;
}

/* ------------------------------------------------------------------ */
console.log('\n[1] 封闭词表与通用性前提');
/* ------------------------------------------------------------------ */

test('环节词表是 7 类，核心链 5 类，支撑/知会为旁路', function () {
  assert.strictEqual(C.STAGES.length, 7);
  assert.deepStrictEqual(C.CORE_SEQ, ['initiate', 'decide', 'execute', 'review', 'accept']);
  assert.strictEqual(C.STAGE_MAP.support.core, false);
  assert.strictEqual(C.STAGE_MAP.inform.core, false);
});

test('责任位 5 类、依赖边 4 类、责任主体粒度 4 类且开放', function () {
  assert.strictEqual(C.ROLES.length, 5);
  assert.strictEqual(C.EDGE_TYPES.length, 4);
  assert.strictEqual(C.GRANULARITIES.length, 4);
  assert.deepStrictEqual(
    C.GRANULARITIES.map(function (g) { return g.key; }),
    ['person', 'position', 'department', 'external']
  );
});

test('中文标签可反向映射到封闭词表 key', function () {
  assert.strictEqual(C.stageKey('发起'), 'initiate');
  assert.strictEqual(C.stageKey('验收'), 'accept');
  assert.strictEqual(C.roleKey('审批'), 'approver');
  assert.strictEqual(C.edgeTypeKey('资源'), 'resource');
  assert.strictEqual(C.stageKey('采购申请'), null);
});

/* ------------------------------------------------------------------ */
console.log('\n[2] 语法默认边');
/* ------------------------------------------------------------------ */

test('七环节齐全时生成 8 条默认边，含一条回退边', function () {
  const t = makeTask({ stages: ['initiate', 'decide', 'execute', 'review', 'accept', 'support', 'inform'] });
  assert.strictEqual(t.edges.length, 8);
  const fb = t.edges.filter(function (e) { return e.fallback; });
  assert.strictEqual(fb.length, 1);
  assert.strictEqual(fb[0].from, 'review');
  assert.strictEqual(fb[0].to, 'execute');
  assert.strictEqual(fb[0].type, 'decision');
  const support = t.edges.filter(function (e) { return e.from === 'support'; })[0];
  assert.strictEqual(support.type, 'resource');
  assert.strictEqual(support.to, 'execute');
});

test('允许环节缺失：跳过的环节不会自动补全，相邻核心环节直接相连', function () {
  const t = makeTask({ stages: ['initiate', 'execute', 'accept'] });
  assert.deepStrictEqual(t.stages, ['initiate', 'execute', 'accept']);
  assert.ok(edgeBetween(t, 'initiate', 'execute'));
  assert.ok(edgeBetween(t, 'execute', 'accept'));
  assert.strictEqual(edgeBetween(t, 'initiate', 'decide'), null);
});

test('重复补齐语法边是幂等的', function () {
  const t = makeTask({ stages: ['initiate', 'execute', 'accept'] });
  const before = t.edges.length;
  const r1 = C.ensureGrammarEdges(t);
  const r2 = C.ensureGrammarEdges(t);
  assert.strictEqual(t.edges.length, before);
  assert.strictEqual(r1.added, 0);
  assert.strictEqual(r2.added, 0);
});

test('删掉环节后清理指向它的语法边，但保留人工/结构/推断边', function () {
  const t = makeTask({ stages: ['initiate', 'decide', 'execute', 'review'] });
  t.edges.push({
    id: 'x1', from: 'review', to: 'execute', type: 'decision', source: 'structure',
    confidence: 1, confirmed: true, ignored: false, fallback: true
  });
  t.stages = ['initiate', 'execute'];
  const r = C.ensureGrammarEdges(t);
  assert.ok(r.removed > 0);
  assert.strictEqual(edgeBetween(t, 'review', 'execute').source, 'structure');
});

/* ------------------------------------------------------------------ */
console.log('\n[3] 校验');
/* ------------------------------------------------------------------ */

test('没有环节的任务校验失败', function () {
  const t = makeTask({ stages: [], nodes: [] }, { grammar: false });
  const v = C.validateTask(t);
  assert.strictEqual(v.ok, false);
  assert.ok(v.errors.some(function (e) { return e.code === 'STAGES_REQUIRED'; }));
});

test('没有核心环节的任务校验失败', function () {
  const t = makeTask({ stages: ['support'], nodes: [node('support', 'owner', 'A')] }, { grammar: false });
  const v = C.validateTask(t);
  assert.strictEqual(v.ok, false);
  assert.ok(v.errors.some(function (e) { return e.code === 'CORE_STAGE_REQUIRED'; }));
});

test('未识别的环节名会被校验拦住，不会静默丢弃', function () {
  const t = makeTask({
    title: '采购',
    stages: ['采购申请', 'execute'],
    nodes: [node('采购申请', 'owner', 'A'), node('execute', 'owner', 'B')]
  }, { grammar: false });
  const v = C.validateTask(t);
  assert.strictEqual(v.ok, false);
  assert.ok(v.errors.some(function (e) {
    return (e.code === 'NODE_STAGE_INVALID' || e.code === 'STAGE_UNKNOWN') &&
      e.message.indexOf('采购申请') >= 0;
  }));
});

test('合法的跨域任务通过校验', function () {
  const t = makeTask({
    stages: ['initiate', 'decide', 'execute', 'review', 'accept', 'support', 'inform'],
    nodes: [
      node('initiate', 'owner', 'A'),
      node('decide', 'owner', 'B'),
      node('execute', 'owner', 'C'),
      node('review', 'owner', 'D'),
      node('accept', 'owner', 'A'),
      node('support', 'owner', 'E'),
      node('inform', 'informed', 'F')
    ]
  });
  const v = C.validateTask(t);
  assert.strictEqual(v.ok, true, JSON.stringify(v.errors));
});

/* ------------------------------------------------------------------ */
console.log('\n[4] 关键路径');
/* ------------------------------------------------------------------ */

test('关键路径按承诺天数取最长路径，并排除回退边与信息/资源旁路', function () {
  const t = makeTask({
    stages: ['initiate', 'decide', 'execute', 'review', 'accept', 'support', 'inform'],
    nodes: ['initiate', 'decide', 'execute', 'review', 'accept'].map(function (s) {
      return node(s, 'owner', 'A');
    }).concat([node('support', 'owner', 'E'), node('inform', 'informed', 'F')])
  });
  edgeBetween(t, 'initiate', 'decide').expected_days = 2;
  edgeBetween(t, 'decide', 'execute').expected_days = 1;
  edgeBetween(t, 'execute', 'review').expected_days = 5;
  edgeBetween(t, 'review', 'accept').expected_days = 2;
  const cp = C.criticalPath(t);
  assert.strictEqual(cp.days, 10);
  assert.deepStrictEqual(cp.stages, ['initiate', 'decide', 'execute', 'review', 'accept']);
  assert.strictEqual(cp.edgeIds.length, 4);
});

test('回退边不会让关键路径陷入环', function () {
  const t = makeTask({
    stages: ['initiate', 'execute', 'review', 'accept'],
    nodes: ['initiate', 'execute', 'review', 'accept'].map(function (s) { return node(s, 'owner', 'A'); })
  });
  const cp = C.criticalPath(t);
  assert.ok(cp.days > 0);
  assert.ok(cp.days < 100);
  assert.ok(cp.stages.indexOf('execute') >= 0);
});

/* ------------------------------------------------------------------ */
console.log('\n[5] 六类诊断规则');
/* ------------------------------------------------------------------ */

test('R1 空位：环节存在但没有任何责任主体', function () {
  const t = makeTask({
    stages: ['initiate', 'execute', 'accept'],
    nodes: [node('initiate', 'owner', 'A'), node('accept', 'owner', 'B')]
  });
  const fs = findingsOf(t, 'dangling_slot');
  assert.ok(fs.some(function (f) { return f.stage === 'execute'; }), '应报执行环节空位');
});

test('R1 空位：有责任位但没有主责，是最有价值的诊断信号', function () {
  const t = makeTask({
    stages: ['initiate', 'review', 'accept'],
    nodes: [
      node('initiate', 'owner', 'A'),
      node('review', 'collaborator', '陈工'),
      node('accept', 'owner', 'B')
    ]
  });
  const fs = findingsOf(t, 'dangling_slot');
  const hit = fs.filter(function (f) { return f.stage === 'review'; })[0];
  assert.ok(hit, '应报审议无主责');
  assert.ok(hit.evidence.some(function (e) { return e.indexOf('主责') >= 0; }));
  assert.strictEqual(hit.severity, 'high');
});

test('R1：知会环节不要求主责，但完全空置仍会报', function () {
  const withInformed = makeTask({
    stages: ['initiate', 'accept', 'inform'],
    nodes: [node('initiate', 'owner', 'A'), node('accept', 'owner', 'B'), node('inform', 'informed', 'F')]
  });
  assert.strictEqual(findingsOf(withInformed, 'dangling_slot').filter(function (f) {
    return f.stage === 'inform';
  }).length, 0);

  const emptyInform = makeTask({
    stages: ['initiate', 'accept', 'inform'],
    nodes: [node('initiate', 'owner', 'A'), node('accept', 'owner', 'B')]
  });
  assert.strictEqual(findingsOf(emptyInform, 'dangling_slot').filter(function (f) {
    return f.stage === 'inform';
  }).length, 1);
});

test('R2 真依赖滞延：关键路径超期被报出，非关键路径只计数', function () {
  const t = makeTask({
    title: '采购',
    stages: ['initiate', 'execute', 'accept'],
    started_at: '2026-01-01',
    status: 'done',
    nodes: [
      node('initiate', 'owner', 'A', { status: 'done', completed_at: '2026-01-01' }),
      node('execute', 'owner', 'B', { status: 'done', completed_at: '2026-01-21' }),
      node('accept', 'owner', 'C', { status: 'done', completed_at: '2026-01-23' })
    ]
  });
  edgeBetween(t, 'initiate', 'execute').expected_days = 5;
  edgeBetween(t, 'execute', 'accept').expected_days = 2;
  const fs = findingsOf(t, 'dependency_delay');
  assert.strictEqual(fs.length, 1);
  assert.strictEqual(fs[0].stage, 'execute');
  assert.strictEqual(fs[0].timing, 'historical');
  assert.ok(fs[0].evidence.join(' ').indexOf('超期 15 天') >= 0);
});

test('R2：上游未完成时依赖尚未释放，不报滞延（避免噪音）', function () {
  const t = makeTask({
    stages: ['initiate', 'execute'],
    started_at: '2026-01-01',
    nodes: [
      node('initiate', 'owner', 'A', { status: 'in_progress' }),
      node('execute', 'owner', 'B', { status: 'not_started' })
    ]
  });
  edgeBetween(t, 'initiate', 'execute').expected_days = 2;
  assert.strictEqual(findingsOf(t, 'dependency_delay').length, 0);
});

test('R3 决策积压：多路输入汇入未完成的决策节点', function () {
  const t = makeTask({
    stages: ['initiate', 'decide', 'execute'],
    started_at: '2026-01-01',
    nodes: [
      node('initiate', 'owner', 'A', { status: 'done', completed_at: '2026-01-02' }),
      node('decide', 'owner', '赵强', { status: 'in_progress', started_at: '2026-01-02', expected_days: 3 }),
      node('execute', 'owner', 'B', { status: 'not_started' })
    ]
  });
  t.edges.push({
    id: 'x2', from: 'initiate', to: 'decide', type: 'decision', source: 'inferred',
    confidence: 0.7, confirmed: null, ignored: false, fallback: false
  });
  const fs = findingsOf(t, 'decision_backlog', '2026-01-20');
  assert.strictEqual(fs.length, 1);
  assert.strictEqual(fs[0].severity, 'high');
  assert.ok(fs[0].evidence.join(' ').indexOf('停留 18 天') >= 0);
});

test('R3：决策已完成则不报积压', function () {
  const t = makeTask({
    stages: ['initiate', 'decide', 'execute'],
    started_at: '2026-01-01',
    nodes: [
      node('initiate', 'owner', 'A', { status: 'done' }),
      node('decide', 'owner', '赵强', { status: 'done', started_at: '2026-01-01', expected_days: 3 }),
      node('execute', 'owner', 'B', { status: 'not_started' })
    ]
  });
  assert.strictEqual(findingsOf(t, 'decision_backlog').length, 0);
});

test('R4 断链：相邻核心环节之间没有依赖路径', function () {
  const t = makeTask({
    stages: ['initiate', 'decide', 'execute'],
    nodes: ['initiate', 'decide', 'execute'].map(function (s) { return node(s, 'owner', 'A'); })
  });
  edgeBetween(t, 'decide', 'execute').ignored = true;
  const fs = findingsOf(t, 'broken_chain');
  assert.ok(fs.some(function (f) { return f.stage === 'execute'; }), '应报决策到执行断链');
});

test('R4：支撑环节游离在依赖图之外', function () {
  const t = makeTask({
    stages: ['initiate', 'execute', 'support'],
    nodes: ['initiate', 'execute', 'support'].map(function (s) { return node(s, 'owner', 'A'); })
  });
  t.edges.forEach(function (e) {
    if (e.from === 'support' || e.to === 'support') e.ignored = true;
  });
  const fs = findingsOf(t, 'broken_chain');
  assert.ok(fs.some(function (f) { return f.stage === 'support'; }));
});

test('R5 单人过载：同一人在关键路径上承担多个主责', function () {
  const t = makeTask({
    stages: ['initiate', 'decide', 'execute', 'accept'],
    nodes: [
      node('initiate', 'owner', '李伟'),
      node('decide', 'owner', '赵强'),
      node('execute', 'owner', '李伟'),
      node('accept', 'owner', '赵强')
    ]
  });
  const fs = findingsOf(t, 'person_overload');
  const hit = fs.filter(function (f) { return f.title.indexOf('李伟') >= 0; })[0];
  assert.ok(hit, '应报李伟串行集中');
  assert.ok(hit.evidence.join(' ').indexOf('发起') >= 0);
});

test('R6 有责无权：要求授权高于实际授权', function () {
  const t = makeTask({
    stages: ['initiate', 'decide', 'execute'],
    nodes: [
      node('initiate', 'owner', 'A'),
      node('decide', 'owner', '赵强', { authority_required: 4, authority_held: 2 }),
      node('execute', 'owner', 'B')
    ]
  });
  const fs = findingsOf(t, 'authority_gap');
  assert.strictEqual(fs.length, 1);
  assert.strictEqual(fs[0].stage, 'decide');
  assert.strictEqual(fs[0].severity, 'high');
  assert.ok(fs[0].title.indexOf('有责无权') >= 0);
});

test('R6：授权等级缺失时跳过判断，不猜', function () {
  const t = makeTask({
    stages: ['initiate', 'decide', 'execute'],
    nodes: [
      node('initiate', 'owner', 'A'),
      node('decide', 'owner', '赵强', { authority_required: null, authority_held: null }),
      node('execute', 'owner', 'B')
    ]
  });
  assert.strictEqual(findingsOf(t, 'authority_gap').length, 0);
});

test('否决一条依赖边后它不再参与计算，并如实报出断链', function () {
  const t = makeTask({
    stages: ['initiate', 'execute', 'accept'],
    nodes: ['initiate', 'execute', 'accept'].map(function (s) { return node(s, 'owner', 'A'); })
  });
  edgeBetween(t, 'initiate', 'execute').confirmed = false;
  assert.strictEqual(C.reachable(t, 'initiate').execute, undefined);
  assert.ok(findingsOf(t, 'broken_chain').some(function (f) { return f.stage === 'execute'; }));
});

test('被忽略的语法边是墓碑：不被自动补回，可以随时恢复', function () {
  const t = makeTask({
    stages: ['initiate', 'execute', 'accept'],
    nodes: ['initiate', 'execute', 'accept'].map(function (s) { return node(s, 'owner', 'A'); })
  });
  const e = edgeBetween(t, 'initiate', 'execute');
  e.ignored = true;
  const r = C.ensureGrammarEdges(t);
  assert.strictEqual(r.added, 0);
  assert.strictEqual(t.edges.filter(function (x) {
    return x.from === 'initiate' && x.to === 'execute';
  }).length, 1);
});

/* ------------------------------------------------------------------ */
console.log('\n[6] 能力降级');
/* ------------------------------------------------------------------ */

test('完全没有时间数据时不产出任何时间类诊断', function () {
  const t = makeTask({
    stages: ['initiate', 'decide', 'execute', 'accept'],
    started_at: null,
    nodes: ['initiate', 'decide', 'execute', 'accept'].map(function (s) {
      return node(s, 'owner', 'A');
    })
  });
  const r = C.diagnose([t], { today: '2026-06-01' });
  const timed = r.findings.filter(function (f) {
    return f.type === 'dependency_delay' || f.type === 'decision_backlog';
  });
  assert.strictEqual(timed.length, 0);
  const cap = r.capability.filter(function (c) { return c.area === '时间诊断'; })[0];
  assert.strictEqual(cap.level, 'degraded');
});

test('能力降级说明是可读的、面向用户的', function () {
  const t = makeTask({ stages: ['initiate', 'execute'], nodes: [node('initiate', 'owner', 'A')] });
  const notes = C.describeCapability([t]);
  assert.ok(notes.some(function (n) { return n.message.indexOf('不做依赖滞延') >= 0; }));
  assert.ok(notes.some(function (n) { return n.message.indexOf('确定性规则') >= 0; }));
});

/* ------------------------------------------------------------------ */
console.log('\n[7] 确定性、可复现与跨任务诊断');
/* ------------------------------------------------------------------ */

test('同一份数据两次诊断结果完全一致（无模型、无随机）', function () {
  const t = makeTask({
    title: '发版',
    stages: ['initiate', 'decide', 'execute', 'review', 'accept', 'inform'],
    started_at: '2026-01-01',
    nodes: [
      node('initiate', 'owner', '张涛', { status: 'done', completed_at: '2026-01-02' }),
      node('decide', 'owner', '陈静', { status: 'in_progress', started_at: '2026-01-02', expected_days: 2, authority_required: 4, authority_held: 4 }),
      node('execute', 'owner', '李伟', { status: 'not_started' }),
      node('review', 'owner', '陈静'),
      node('accept', 'owner', '张涛'),
      node('inform', 'informed', '周敏')
    ]
  });
  const a = C.diagnose([t], { today: '2026-01-20' });
  const b = C.diagnose([t], { today: '2026-01-20' });
  assert.deepStrictEqual(a.findings, b.findings);
  assert.deepStrictEqual(a.metrics, b.metrics);
});

test('跨任务单人过载：同一个人是 3 个进行中任务的主责', function () {
  const tasks = ['A1', 'A2', 'A3'].map(function (title, i) {
    return makeTask({
      title: title,
      stages: ['initiate', 'execute'],
      nodes: [node('initiate', 'owner', '王敏'), node('execute', 'owner', '王敏')]
    });
  });
  const r = C.diagnose(tasks, { today: '2026-01-20' });
  const hit = r.findings.filter(function (f) { return f.taskId === null; })[0];
  assert.ok(hit, '应报跨任务过载');
  assert.ok(hit.title.indexOf('王敏') >= 0);
  assert.strictEqual(hit.refs.taskIds.length, 3);
});

test('已完结任务不计入跨任务过载', function () {
  const mk = function (title) {
    return makeTask({
      title: title,
      status: 'done',
      stages: ['initiate', 'execute'],
      nodes: [node('initiate', 'owner', '王敏'), node('execute', 'owner', '王敏')]
    });
  };
  const r = C.diagnose([mk('A1'), mk('A2'), mk('A3')], { today: '2026-01-20' });
  assert.strictEqual(r.findings.filter(function (f) { return f.taskId === null; }).length, 0);
});

/* ------------------------------------------------------------------ */
console.log('\n[8] 评估：结构认可率与复盘回放');
/* ------------------------------------------------------------------ */

test('结构认可率只统计推断边，且能区分确认/否决/待确认', function () {
  const t = makeTask({
    stages: ['initiate', 'decide', 'execute'],
    nodes: ['initiate', 'decide', 'execute'].map(function (s) { return node(s, 'owner', 'A'); })
  });
  t.edges.push({ id: 'i1', from: 'initiate', to: 'execute', type: 'decision', source: 'inferred', confidence: 0.6, confirmed: true });
  t.edges.push({ id: 'i2', from: 'decide', to: 'accept', type: 'deliver', source: 'inferred', confidence: 0.5, confirmed: false });
  t.edges.push({ id: 'i3', from: 'execute', to: 'accept', type: 'deliver', source: 'inferred', confidence: 0.5, confirmed: null });
  const s = C.acceptanceStats([t]);
  assert.strictEqual(s.confirmed, 1);
  assert.strictEqual(s.rejected, 1);
  assert.strictEqual(s.pending, 1);
  assert.strictEqual(s.rate, 0.5);
});

test('复盘回放能命中事后复盘里记录的真实卡点', function () {
  const t = makeTask({
    title: '采购复盘',
    stages: ['initiate', 'review', 'accept'],
    nodes: [
      node('initiate', 'owner', 'A'),
      node('review', 'collaborator', '陈工'),
      node('accept', 'owner', 'B', { authority_required: 4, authority_held: 3 })
    ],
    replay_expectations: [
      { type: 'dangling_slot', stage: 'review', note: '审议无人主责' },
      { type: 'authority_gap', stage: 'accept', note: '验收缺终审权' }
    ]
  });
  const r = C.diagnose([t], { today: '2026-01-20' });
  const replay = C.matchReplay(t, r.findings);
  assert.strictEqual(replay.expected, 2);
  assert.strictEqual(replay.hitCount, 2);
  assert.strictEqual(replay.hitRate, 1);
});

test('诊断认可率来自人工反馈，不来自模型', function () {
  const s = C.feedbackStats({ a: 'agree', b: 'agree', c: 'disagree' });
  assert.strictEqual(s.rate, 2 / 3);
  assert.strictEqual(C.feedbackStats({}).rate, null);
});

/* ------------------------------------------------------------------ */
console.log('\n[9] 人员名单解析');
/* ------------------------------------------------------------------ */

test('名单支持「姓名 | 岗位/部门 | 权限等级」与逗号分隔', function () {
  const people = C.parsePeople('王敏 | 行政部 | 3\n赵强 | 部门负责人 | 4\n李伟，研发部，3');
  assert.strictEqual(people.length, 3);
  assert.strictEqual(people[0].name, '王敏');
  assert.strictEqual(people[0].position, '行政部');
  assert.strictEqual(people[0].authority_held, 3);
  assert.strictEqual(people[1].position, '部门负责人');
  assert.strictEqual(people[1].authority_held, 4);
  assert.strictEqual(people[2].name, '李伟');
});

/* ------------------------------------------------------------------ */
console.log('\n[10] 自定义环节');
/* ------------------------------------------------------------------ */

test('自定义核心环节：声明名称与核心属性，参与顺序、语法边和关键路径', function () {
  const t = makeTask({
    title: '自定义流程',
    stages: ['initiate', 'tender', 'execute', 'accept'],
    stage_meta: { tender: { label: '招标', core: true } },
    nodes: [
      node('initiate', 'owner', 'A'),
      node('tender', 'owner', 'B'),
      node('execute', 'owner', 'C'),
      node('accept', 'owner', 'D')
    ]
  });
  assert.strictEqual(C.validateTask(t).ok, true);
  assert.deepStrictEqual(t.stages, ['initiate', 'tender', 'execute', 'accept']);
  assert.strictEqual(C.stageLabelIn(t, 'tender'), '招标');
  const cp = C.criticalPath(t);
  assert.ok(cp.stages.indexOf('tender') >= 0);
  const edges = C.grammarEdges(t).map(function (e) { return e.from + '>' + e.to; });
  assert.ok(edges.indexOf('initiate>tender') >= 0);
  assert.ok(edges.indexOf('tender>execute') >= 0);
});

test('自定义旁路环节不进入关键路径，但会检查是否游离', function () {
  const t = makeTask({
    stages: ['initiate', 'execute', 'accept', 'archive'],
    stage_meta: { archive: { label: '归档', core: false } },
    nodes: [
      node('initiate', 'owner', 'A'),
      node('execute', 'owner', 'B'),
      node('accept', 'owner', 'C'),
      node('archive', 'owner', 'D')
    ]
  });
  const cp = C.criticalPath(t);
  assert.ok(cp.stages.indexOf('archive') < 0);
  const fs = findingsOf(t, 'broken_chain');
  assert.ok(fs.some(function (f) { return f.stage === 'archive'; }));
});

test('自定义环节为空时同样会被报成悬空空位', function () {
  const t = makeTask({
    stages: ['initiate', 'tender', 'execute'],
    stage_meta: { tender: { label: '招标', core: true } },
    nodes: [node('initiate', 'owner', 'A'), node('execute', 'owner', 'B')]
  });
  const fs = findingsOf(t, 'dangling_slot');
  assert.ok(fs.some(function (f) { return f.stage === 'tender'; }));
});

test('未在 stage_meta 声明的自定义环节会被校验拦住', function () {
  const t = makeTask({
    stages: ['initiate', 'mystery', 'execute'],
    nodes: [node('initiate', 'owner', 'A'), node('mystery', 'owner', 'B'), node('execute', 'owner', 'C')]
  }, { grammar: false });
  const v = C.validateTask(t);
  assert.strictEqual(v.ok, false);
  assert.ok(v.errors.some(function (e) { return e.code === 'STAGE_UNKNOWN'; }));
});

/* ------------------------------------------------------------------ */
console.log('\n结果：' + passed + ' 通过，' + failed + ' 失败');
if (failed) {
  failures.forEach(function (f) {
    console.log('\n--- ' + f.name + ' ---');
    console.log(f.error && f.error.stack ? f.error.stack : f.error);
  });
  process.exit(1);
}
