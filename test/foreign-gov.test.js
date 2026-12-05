/*!
 * 通用性压力测试：用外国政府机构的公开流程建模
 * ---------------------------------------------------------------
 * 目的：检验现有 7 环节 / 5 责任位 / 4 依赖边 / 4 粒度是否够用。
 * 规则：不允许新增任何结构词表；只允许填业务名词。
 *
 * 说明：以下是对公开流程的简化建模，用于结构测试，不是官方流程文件。
 * 运行：node test/foreign-gov.test.js
 * 产物：samples/foreign-gov.json（可在软件里“导入 JSON”查看）
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const C = require('../js/core.js');
const S = require('../js/samples.js');

const TODAY = '2026-12-05';

function d(n) {
  return C.addDays(TODAY, n);
}

function make(cfg, edgeDays) {
  const t = C.normalizeTask(cfg);
  (t.nodes || []).forEach(function (n) {
    if (n.authority_required === null) {
      n.authority_required = C.ROLE_DEFAULT_REQUIRED[n.role] || 3;
    }
  });
  C.ensureGrammarEdges(t);
  (edgeDays || []).forEach(function (x) {
    const e = t.edges.filter(function (y) {
      return y.from === x[0] && y.to === x[1] && !y.fallback;
    })[0];
    if (e) e.expected_days = x[2];
  });
  return t;
}

/* ------------------------------------------------------------------
 * 1. 美国联邦采购（FAR 风格）
 *    需求 → 采购计划批准 → 招标/评标 → 法务与 SBA 审查 → 授予 → 合同管理
 *    CO 持有委任状（warrant），是唯一能签约的人；需求方无权指示承包商。
 * ------------------------------------------------------------------ */
const far = make({
  id: 'gov-us-far',
  title: 'US Federal Acquisition: IT Services Contract',
  domain_tag: 'Government Procurement',
  status: 'active',
  created_at: d(-50),
  started_at: d(-45),
  deadline: d(30),
  note: 'FAR-style acquisition. The Contracting Officer holds the warrant; the program office cannot direct the contractor.',
  stages: ['initiate', 'decide', 'execute', 'review', 'accept', 'support', 'inform'],
  roster: [
    { name: 'Program Manager', position: 'Requirement Owner', dept: 'Program Office', authority_held: 3 },
    { name: 'HCA', position: 'Head of Contracting Activity', dept: 'Contracting', authority_held: 5 },
    { name: 'Contracting Officer', position: 'Warranted CO', dept: 'Contracting', authority_held: 5 },
    { name: 'Legal Counsel', position: 'Procurement Attorney', dept: 'Office of General Counsel', authority_held: 4 },
    { name: 'Budget Officer', position: 'Budget Analyst', dept: 'Finance', authority_held: 4 },
    { name: 'SBA Representative', position: 'Procurement Center Representative', dept: 'Small Business Administration', authority_held: 4 },
    { name: 'COR', position: 'Contracting Officer Representative', dept: 'Contracting', authority_held: 3 },
    { name: 'GAO', position: 'Bid Protest Forum', dept: 'Government Accountability Office', authority_held: 5 }
  ],
  nodes: [
    { id: 'far1', stage: 'initiate', role: 'owner', holder: 'Program Manager', authority_required: 3, status: 'done', completed_at: d(-40) },
    { id: 'far2', stage: 'decide', role: 'owner', holder: 'HCA', authority_required: 5, status: 'done', completed_at: d(-30) },
    { id: 'far3', stage: 'execute', role: 'owner', holder: 'Contracting Officer', authority_required: 5, status: 'in_progress', started_at: d(-25), expected_days: 20 },
    { id: 'far4', stage: 'execute', role: 'collaborator', holder: 'Program Manager', authority_required: 4, status: 'in_progress' },
    { id: 'far5', stage: 'review', role: 'owner', holder: 'Legal Counsel', authority_required: 4, status: 'not_started' },
    { id: 'far6', stage: 'review', role: 'approver', holder: 'SBA Representative', authority_required: 4, status: 'not_started' },
    { id: 'far7', stage: 'accept', role: 'owner', holder: 'Contracting Officer', authority_required: 5, status: 'not_started' },
    { id: 'far8', stage: 'support', role: 'owner', holder: 'COR', authority_required: 3, status: 'in_progress' },
    { id: 'far9', stage: 'inform', role: 'informed', holder: 'GAO', granularity: 'external', authority_required: 5, status: 'not_started' }
  ],
  edges: [
    {
      id: 'far-e1', from: 'accept', to: 'review', type: 'decision', source: 'inferred',
      confidence: 0.55, confirmed: null, fallback: true,
      artifact: 'GAO bid protest remands the award for re-evaluation'
    },
    {
      id: 'far-e2', from: 'support', to: 'execute', type: 'resource', source: 'structure',
      confidence: 1, confirmed: true, artifact: 'COR supports contract administration'
    }
  ],
  replay_expectations: [
    { type: 'person_overload', stage: 'execute', note: 'The CO owns both solicitation and award' },
    { type: 'authority_gap', stage: 'execute', note: 'The program office cannot direct the contractor' },
    { type: 'dependency_delay', stage: 'execute', note: 'Award slipped after evaluation' }
  ]
});

/* ------------------------------------------------------------------
 * 2. 英国地方规划许可（Planning Permission）
 *    提交申请 → 21 天法定咨询 → 规划委员会决定 → 决定通知
 *    建设由申请人执行，所以没有 execute 环节——用来验证“允许环节缺失”。
 *    注意：审议（法定咨询）发生在决策之前，挑战全局固定顺序。
 * ------------------------------------------------------------------ */
const planning = make({
  id: 'gov-uk-planning',
  title: 'UK Planning Permission: Residential Extension',
  domain_tag: 'Local Government Planning',
  status: 'active',
  created_at: d(-75),
  started_at: d(-70),
  deadline: d(5),
  note: 'No execute stage: construction is the applicant\'s job, not the LPA\'s. Statutory consultation runs 21 days.',
  stages: ['initiate', 'review', 'decide', 'accept', 'support', 'inform'],
  roster: [
    { name: 'Applicant', position: 'Homeowner', dept: 'External', authority_held: 1 },
    { name: 'Planning Officer', position: 'Case Officer', dept: 'Local Planning Authority', authority_held: 3 },
    { name: 'Planning Committee', position: 'Elected Members', dept: 'Local Planning Authority', authority_held: 5 },
    { name: 'Environment Agency', position: 'Statutory Consultee', dept: 'Environment Agency', authority_held: 3 },
    { name: 'Highways Authority', position: 'Statutory Consultee', dept: 'County Council', authority_held: 3 },
    { name: 'Development Management', position: 'DM Team', dept: 'Local Planning Authority', authority_held: 3 },
    { name: 'Neighbours', position: 'Affected Residents', dept: 'Public', authority_held: 1 }
  ],
  nodes: [
    { id: 'plan1', stage: 'initiate', role: 'owner', holder: 'Applicant', granularity: 'external', authority_required: 1, status: 'done', completed_at: d(-65) },
    { id: 'plan2', stage: 'review', role: 'owner', holder: 'Planning Officer', authority_required: 3, status: 'in_progress', started_at: d(-60), expected_days: 21 },
    { id: 'plan3', stage: 'review', role: 'collaborator', holder: 'Environment Agency', granularity: 'external', authority_required: 2, status: 'done', completed_at: d(-55) },
    { id: 'plan4', stage: 'review', role: 'collaborator', holder: 'Highways Authority', granularity: 'external', authority_required: 2, status: 'in_progress' },
    { id: 'plan5', stage: 'decide', role: 'owner', holder: 'Planning Committee', granularity: 'department', authority_required: 5, status: 'not_started' },
    { id: 'plan6', stage: 'decide', role: 'collaborator', holder: 'Planning Officer', authority_required: 4, status: 'not_started' },
    { id: 'plan7', stage: 'accept', role: 'owner', holder: 'Planning Officer', authority_required: 3, status: 'not_started' },
    { id: 'plan8', stage: 'support', role: 'owner', holder: 'Development Management', granularity: 'department', authority_required: 3, status: 'in_progress' },
    { id: 'plan9', stage: 'inform', role: 'informed', holder: 'Neighbours', granularity: 'department', authority_required: 1, status: 'not_started' }
  ],
  edges: [
    {
      id: 'plan-e1', from: 'decide', to: 'review', type: 'decision', source: 'inferred',
      confidence: 0.5, confirmed: null, fallback: true,
      artifact: 'Committee defers the application for further information'
    },
    {
      id: 'plan-e2', from: 'support', to: 'review', type: 'resource', source: 'structure',
      confidence: 1, confirmed: true, artifact: 'Development management supports the consultation'
    }
  ],
  replay_expectations: [
    { type: 'dependency_delay', stage: 'review', note: 'Statutory consultation ran far past 21 days' },
    { type: 'decision_backlog', stage: 'decide', note: 'The committee never scheduled the item' },
    { type: 'person_overload', stage: 'review', note: 'The same case officer owns review and decision notice' },
    { type: 'authority_gap', stage: 'decide', note: 'The case officer can recommend but not decide' }
  ]
});

/* ------------------------------------------------------------------
 * 3. 美国联邦立法（Bill to Law）
 *    提案 → 委员会审议 → 两院表决 → 总统签署/否决 → （2/3 推翻）
 *    行政机关执行法律，所以没有 execute 环节；审议同样早于决策。
 * ------------------------------------------------------------------ */
const bill = make({
  id: 'gov-us-bill',
  title: 'US Federal Bill: Data Privacy Act',
  domain_tag: 'Legislature',
  status: 'active',
  created_at: d(-125),
  started_at: d(-120),
  deadline: d(60),
  note: 'No execute stage: agencies implement the statute after enactment. A presidential veto returns the bill to Congress.',
  stages: ['initiate', 'review', 'decide', 'accept', 'support', 'inform'],
  roster: [
    { name: 'Member of Congress', position: 'Sponsor', dept: 'House', authority_held: 3 },
    { name: 'Committee Chair', position: 'Committee Chair', dept: 'House Committee', authority_held: 4 },
    { name: 'Committee Staff', position: 'Committee Counsel', dept: 'House Committee', authority_held: 3 },
    { name: 'House Majority Whip', position: 'Whip', dept: 'House Leadership', authority_held: 4 },
    { name: 'Senate Majority Leader', position: 'Floor Leader', dept: 'Senate Leadership', authority_held: 4 },
    { name: 'President', position: 'Executive', dept: 'White House', authority_held: 5 },
    { name: 'Parliamentarian', position: 'Procedure Advisor', dept: 'Senate', authority_held: 3 },
    { name: 'Public', position: 'Citizens', dept: 'Public', authority_held: 1 }
  ],
  nodes: [
    { id: 'bill1', stage: 'initiate', role: 'owner', holder: 'Member of Congress', authority_required: 3, status: 'done', completed_at: d(-110) },
    { id: 'bill2', stage: 'review', role: 'owner', holder: 'Committee Chair', authority_required: 4, status: 'in_progress', started_at: d(-100), expected_days: 45 },
    { id: 'bill3', stage: 'review', role: 'collaborator', holder: 'Committee Staff', authority_required: 3, status: 'in_progress' },
    { id: 'bill4', stage: 'decide', role: 'owner', holder: 'House Majority Whip', authority_required: 4, status: 'not_started' },
    { id: 'bill5', stage: 'decide', role: 'approver', holder: 'Senate Majority Leader', authority_required: 4, status: 'not_started' },
    { id: 'bill6', stage: 'accept', role: 'owner', holder: 'President', granularity: 'external', authority_required: 5, status: 'not_started' },
    { id: 'bill7', stage: 'support', role: 'owner', holder: 'Parliamentarian', authority_required: 3, status: 'not_started' },
    { id: 'bill8', stage: 'inform', role: 'informed', holder: 'Public', granularity: 'department', authority_required: 1, status: 'not_started' }
  ],
  edges: [
    {
      id: 'bill-e1', from: 'accept', to: 'decide', type: 'decision', source: 'inferred',
      confidence: 0.55, confirmed: null, fallback: true,
      artifact: 'Presidential veto returns the bill for a two-thirds override vote'
    },
    {
      id: 'bill-e2', from: 'support', to: 'review', type: 'resource', source: 'structure',
      confidence: 1, confirmed: true, artifact: 'Parliamentarian advises on procedure'
    }
  ],
  replay_expectations: [
    { type: 'dependency_delay', stage: 'review', note: 'The bill sat in committee for months' },
    { type: 'decision_backlog', stage: 'decide', note: 'Floor scheduling stalled' }
  ]
});

/* ------------------------------------------------------------------
 * 4. 美国 FDA 新药审评（NDA）
 *    IND → 临床试验 → FDA 审评 + 咨询委员会 → 批准/拒绝 → 上市后要求
 *    注意：临床试验(执行)发生在审评与批准之前，同样不是全局标准顺序。
 * ------------------------------------------------------------------ */
const fda = make({
  id: 'gov-us-fda',
  title: 'FDA New Drug Application Review',
  domain_tag: 'Drug Regulation',
  status: 'active',
  created_at: d(-320),
  started_at: d(-300),
  deadline: d(40),
  note: 'PDUFA-style review: the sponsor runs trials, the FDA division reviews and decides, an advisory committee advises.',
  stages: ['initiate', 'execute', 'review', 'decide', 'accept', 'support', 'inform'],
  roster: [
    { name: 'Sponsor', position: 'Drug Sponsor', dept: 'Industry', authority_held: 3 },
    { name: 'FDA Review Division', position: 'Review Division', dept: 'FDA', authority_held: 5 },
    { name: 'Advisory Committee', position: 'External Experts', dept: 'FDA', authority_held: 4 },
    { name: 'IRB', position: 'Institutional Review Board', dept: 'External', authority_held: 3 },
    { name: 'CMC Reviewer', position: 'Chemistry Reviewer', dept: 'FDA', authority_held: 4 },
    { name: 'Public', position: 'Patients', dept: 'Public', authority_held: 1 }
  ],
  nodes: [
    { id: 'fda1', stage: 'initiate', role: 'owner', holder: 'Sponsor', granularity: 'external', authority_required: 3, status: 'done', completed_at: d(-280) },
    { id: 'fda2', stage: 'execute', role: 'owner', holder: 'Sponsor', granularity: 'external', authority_required: 4, status: 'in_progress', started_at: d(-270), expected_days: 240 },
    { id: 'fda3', stage: 'execute', role: 'approver', holder: 'IRB', granularity: 'external', authority_required: 3, status: 'in_progress' },
    { id: 'fda4', stage: 'review', role: 'owner', holder: 'FDA Review Division', granularity: 'department', authority_required: 5, status: 'not_started' },
    { id: 'fda5', stage: 'review', role: 'approver', holder: 'Advisory Committee', granularity: 'department', authority_required: 4, status: 'not_started' },
    { id: 'fda6', stage: 'decide', role: 'owner', holder: 'FDA Review Division', granularity: 'department', authority_required: 5, expected_days: 300, status: 'not_started' },
    { id: 'fda7', stage: 'accept', role: 'owner', holder: 'FDA Review Division', granularity: 'department', authority_required: 5, status: 'not_started' },
    { id: 'fda8', stage: 'support', role: 'owner', holder: 'CMC Reviewer', authority_required: 4, status: 'not_started' },
    { id: 'fda9', stage: 'inform', role: 'informed', holder: 'Public', granularity: 'department', authority_required: 1, status: 'not_started' }
  ],
  edges: [
    {
      id: 'fda-e1', from: 'support', to: 'review', type: 'resource', source: 'structure',
      confidence: 1, confirmed: true, artifact: 'CMC review feeds the marketing application review'
    }
  ],
  replay_expectations: [
    { type: 'person_overload', stage: 'review', note: 'The same division reviews, decides and sets post-market requirements' },
    { type: 'authority_gap', stage: 'execute', note: 'The sponsor runs trials but cannot approve them' },
    { type: 'dependency_delay', stage: 'execute', note: 'Trials ran past the planned duration' }
  ]
}, [['initiate', 'execute', 240]]);

const tasks = [far, planning, bill, fda];
const ids = tasks.map(function (t) { return t.id; });

/* ------------------------------------------------------------------ */
console.log('\n=== 外国政府流程 · 结构通用性测试 ===\n');

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log('  \u2713 ' + name);
  } catch (e) {
    failures += 1;
    console.log('  \u2717 ' + name + '\n      ' + (e && e.message));
  }
}

const acc = S.acceptanceCheck(tasks, ids, { today: TODAY });
const replay = S.replayCheck(tasks, ids, null, { today: TODAY });
const diag = C.diagnose(tasks, { today: TODAY });

check('四个流程全部通过词表校验', function () {
  acc.items.forEach(function (i) {
    assert.ok(i.ok, i.title + ': ' + i.errors.join('; '));
    assert.strictEqual(i.newTerms.length, 0, i.title + ' 出现了新词表');
  });
});

check('没有新增任何结构词表', function () {
  assert.strictEqual(acc.newTerms.length, 0);
  assert.ok(acc.passed);
});

check('允许环节缺失：英国规划与联邦立法都没有 execute', function () {
  const p = acc.items.filter(function (i) { return i.taskId === 'gov-uk-planning'; })[0];
  const b = acc.items.filter(function (i) { return i.taskId === 'gov-us-bill'; })[0];
  assert.ok(p.missingStages.indexOf('执行') >= 0);
  assert.ok(b.missingStages.indexOf('执行') >= 0);
  assert.ok(p.stageCount === 6 && b.stageCount === 6);
});

check('任务自定义环节顺序：审议早于决策时结构仍然成立', function () {
  const p = planning.stages;
  assert.deepStrictEqual(p, ['initiate', 'review', 'decide', 'accept', 'support', 'inform']);
  const cp = C.criticalPath(planning);
  assert.deepStrictEqual(cp.stages, ['initiate', 'review', 'decide', 'accept']);
  const grammarEdges = C.grammarEdges(planning).map(function (e) { return e.from + '>' + e.to; });
  assert.ok(grammarEdges.indexOf('review>decide') >= 0);
  assert.ok(grammarEdges.indexOf('decide>review') < 0);
});

check('复盘预期卡点全部被规则命中', function () {
  assert.strictEqual(replay.totalExpected, 12);
  assert.strictEqual(replay.totalHits, 12, '命中 ' + replay.totalHits + ' / ' + replay.totalExpected);
  assert.strictEqual(replay.hitRate, 1);
});

/* ------------------------------------------------------------------ */
console.log('\n== 验收摘要 ==');
console.log('  通过: ' + acc.passed + ' | 新词表: ' + acc.newTerms.length);
acc.items.forEach(function (i) {
  console.log('  - ' + i.title);
  console.log('    环节 ' + i.stageCount + '/7' + (i.missingStages.length ? '，缺: ' + i.missingStages.join('、') : '') +
    ' | 诊断 ' + i.findingCount + ' 条 | 关键路径 ' + i.criticalDays + ' 天');
});

console.log('\n== 诊断卡点 ==');
tasks.forEach(function (t) {
  const mine = diag.findings.filter(function (f) { return f.taskId === t.id; });
  console.log('\n  ' + t.title + '（' + mine.length + ' 条）');
  mine.forEach(function (f) {
    console.log('    [' + f.rule + '] ' + f.severity + ' · ' + f.title);
  });
});

console.log('\n== 复盘命中 ==');
replay.items.forEach(function (i) {
  console.log('  ' + i.title + ': ' + i.hitCount + '/' + i.expected);
  i.hits.forEach(function (h) { console.log('    ✓ ' + h.expectation.note); });
  i.misses.forEach(function (m) { console.log('    ✗ ' + m.expectation.note); });
});

/* ------------------------------------------------------------------ */
const outPath = path.join(__dirname, '..', 'samples', 'foreign-gov.json');
fs.writeFileSync(outPath, JSON.stringify({
  app: 'resp-graph',
  version: 1,
  exportedAt: new Date().toISOString(),
  note: 'Simplified models of public government processes, for structural testing only.',
  tasks: tasks
}, null, 2), 'utf8');
console.log('\n已写出样本：' + outPath);
console.log('\n结果：' + (failures ? failures + ' 项失败' : '全部通过'));

if (failures) process.exit(1);
