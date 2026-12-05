/*!
 * 责任结构诊断器 · 内核（领域无关）
 * ---------------------------------------------------------------
 * 设计原则：
 *   1) 结构词表封闭：7 环节 / 5 责任位 / 4 类依赖边。
 *   2) 业务名词开放：环节的具体名字、岗位、部门、外部单位都只是参数。
 *   3) 诊断层是纯确定性函数：无模型、无随机、可复现、可逐条质疑。
 *   4) 能力可降级：缺时间戳就不做时间诊断，缺授权等级就不做权责诊断，
 *      绝不为了“看起来完整”而编造数据。
 *
 * 该文件同时支持浏览器（window.RespCore）与 Node（require）。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RespCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var SCHEMA_VERSION = 1;

  // 界面与诊断文案的语言环境：zh / en
  var LOCALE = 'zh';
  function setLocale(next) {
    LOCALE = next === 'en' ? 'en' : 'zh';
  }
  function getLocale() {
    return LOCALE;
  }
  function tx(zh, en) {
    return LOCALE === 'en' ? en : zh;
  }

  /* ============================================================
   * 一、封闭词表
   * ============================================================ */

  var STAGES = [
    { key: 'initiate', label: '发起', labelEn: 'Initiate', order: 1, core: true,  hint: '提出需求，说明目的、范围与约束', hintEn: 'Raise the need, scope and constraints' },
    { key: 'decide',   label: '决策', labelEn: 'Decide',   order: 2, core: true,  hint: '批准资源、方案或优先级', hintEn: 'Approve resources, plan or priority' },
    { key: 'execute',  label: '执行', labelEn: 'Execute',  order: 3, core: true,  hint: '实际产出交付物', hintEn: 'Produce the deliverable' },
    { key: 'review',   label: '审议', labelEn: 'Review',   order: 4, core: true,  hint: '专业审核、会签、合规与质量复核', hintEn: 'Professional, compliance and quality review' },
    { key: 'accept',   label: '验收', labelEn: 'Accept',   order: 5, core: true,  hint: '确认结果可用、完成移交', hintEn: 'Confirm the result and hand over' },
    { key: 'support',  label: '支撑', labelEn: 'Support',  order: 6, core: false, hint: '提供资源、法务、财务、IT 等专业支撑', hintEn: 'Provide resources, legal, finance or IT support' },
    { key: 'inform',   label: '知会', labelEn: 'Inform',   order: 7, core: false, hint: '同步信息，不参与决策与执行', hintEn: 'Keep informed; no decision or execution role' }
  ];

  var STAGE_MAP = {};
  var CORE_SEQ = [];
  STAGES.forEach(function (s) {
    STAGE_MAP[s.key] = s;
    if (s.core) CORE_SEQ.push(s.key);
  });

  var ROLES = [
    { key: 'owner',        label: '主责', labelEn: 'Owner',        order: 1, hint: '对结果负责，环节必须有人兜底', hintEn: 'Accountable for the result' },
    { key: 'approver',     label: '审批', labelEn: 'Approver',     order: 2, hint: '拥有否决权或会签权', hintEn: 'Holds veto or sign-off' },
    { key: 'collaborator', label: '协同', labelEn: 'Collaborator', order: 3, hint: '共同完成，但不承担最终结果', hintEn: 'Contributes without final accountability' },
    { key: 'informed',     label: '知会', labelEn: 'Informed',     order: 4, hint: '接收信息，不参与决策与执行', hintEn: 'Receives information only' },
    { key: 'support',      label: '支撑', labelEn: 'Support',      order: 5, hint: '提供资源或专业能力', hintEn: 'Provides resources or expertise' }
  ];
  var ROLE_MAP = {};
  ROLES.forEach(function (r) { ROLE_MAP[r.key] = r; });

  var EDGE_TYPES = [
    { key: 'deliver',  label: '交付', labelEn: 'Deliver',  order: 1, hint: '上游必须交出产出物，下游才能开始', hintEn: 'Upstream must deliver before downstream starts' },
    { key: 'decision', label: '决策', labelEn: 'Decision', order: 2, hint: '上游给出批准、否决或结论', hintEn: 'Upstream approves, rejects or concludes' },
    { key: 'info',     label: '信息', labelEn: 'Info',     order: 3, hint: '只同步信息，不构成阻塞', hintEn: 'Information only, not blocking' },
    { key: 'resource', label: '资源', labelEn: 'Resource', order: 4, hint: '上游提供资源、预算或专业能力', hintEn: 'Upstream provides resources or expertise' }
  ];
  var EDGE_TYPE_MAP = {};
  EDGE_TYPES.forEach(function (t) { EDGE_TYPE_MAP[t.key] = t; });

  var GRANULARITIES = [
    { key: 'person',     label: '个人', labelEn: 'Person' },
    { key: 'position',   label: '岗位', labelEn: 'Position' },
    { key: 'department', label: '部门', labelEn: 'Department' },
    { key: 'external',   label: '外部单位', labelEn: 'External' }
  ];
  var GRANULARITY_MAP = {};
  GRANULARITIES.forEach(function (g) { GRANULARITY_MAP[g.key] = g; });

  var NODE_STATUS = [
    { key: 'not_started', label: '未开始', labelEn: 'Not started' },
    { key: 'in_progress', label: '进行中', labelEn: 'In progress' },
    { key: 'done',        label: '已完成', labelEn: 'Done' },
    { key: 'blocked',     label: '受阻', labelEn: 'Blocked' }
  ];
  var STATUS_MAP = {};
  NODE_STATUS.forEach(function (s) { STATUS_MAP[s.key] = s; });

  var EDGE_SOURCES = [
    { key: 'grammar',   label: '语法默认', labelEn: 'Grammar' },
    { key: 'structure', label: '结构', labelEn: 'Structure' },
    { key: 'inferred',  label: '推断', labelEn: 'Inferred' }
  ];
  var SOURCE_MAP = {};
  EDGE_SOURCES.forEach(function (s) { SOURCE_MAP[s.key] = s; });

  var AUTHORITY_LEVELS = [
    { level: 1, label: '知情', labelEn: 'Informed' },
    { level: 2, label: '建议', labelEn: 'Advisory' },
    { level: 3, label: '经办', labelEn: 'Handling' },
    { level: 4, label: '审批', labelEn: 'Approval' },
    { level: 5, label: '终审', labelEn: 'Final' }
  ];
  var AUTHORITY_MAP = {};
  AUTHORITY_LEVELS.forEach(function (a) { AUTHORITY_MAP[a.level] = a; });

  var ROLE_DEFAULT_REQUIRED = { owner: 3, approver: 4, collaborator: 2, informed: 1, support: 2 };
  // 依赖边的承诺天数 = 从上游完成到下游完成的时长（含下游工作）
  var DEFAULT_EDGE_DAYS = { decide: 2, execute: 5, review: 3, accept: 2, support: 1, inform: 1 };
  var FALLBACK_DAYS = 3;
  var AUTHORITY_MAX = 5;

  /* ============================================================
   * 二、诊断规则元数据
   * ============================================================ */

  var RULES = [
    {
      code: 'R1', type: 'dangling_slot', label: '空位（悬空边）', labelEn: 'Dangling slot', impact: 3, solvability: 3,
      description: '环节存在，但没有任何责任主体，或没有任何「主责」。指向空位的依赖边是悬空的。',
      descriptionEn: 'A stage exists with no responsible subject, or no owner at all. Edges pointing at it are dangling.',
      why: '空位是最有价值的诊断信号：名单上有五个人，但「审议」无人主责，这才是卡点。系统不硬塞人。',
      whyEn: 'An empty slot is the most valuable signal: five names on the roster, nobody owns Review. The system does not force a name in.'
    },
    {
      code: 'R2', type: 'dependency_delay', label: '真依赖滞延', labelEn: 'Dependency delay', impact: 3, solvability: 2,
      description: '关键路径上的依赖边实际耗时（或等待时间）超过承诺天数。非关键路径只计数、不报卡点。',
      descriptionEn: 'On the critical path, an edge takes or waits longer than committed. Off-path delays are counted, not reported.',
      why: '方案明确只把关键路径上的超期当作真依赖滞延，避免把旁路等待当成卡点。',
      whyEn: 'Only critical-path overruns count as real dependency delays; side-path waiting is not a bottleneck.'
    },
    {
      code: 'R3', type: 'decision_backlog', label: '决策积压', labelEn: 'Decision backlog', impact: 3, solvability: 2,
      description: '决策环节汇聚多条输入，且仍未完成；停留时间超过承诺的 1.5 倍时升级为高。',
      descriptionEn: 'The decision stage has multiple inputs and is still open; over 1.5x committed days raises severity.',
      why: '决策节点是入度最高的地方，也是最容易「等一个人」的地方。',
      whyEn: 'Decision nodes have the highest in-degree and are the easiest place to wait for one person.'
    },
    {
      code: 'R4', type: 'broken_chain', label: '断链', labelEn: 'Broken chain', impact: 3, solvability: 3,
      description: '相邻核心环节之间不存在任何依赖路径；或支撑/知会环节完全游离在依赖图之外。',
      descriptionEn: 'No dependency path between adjacent core stages, or a support/inform stage completely isolated.',
      why: '「应该连但没连」比「连错了」更隐蔽：图上看起来每个环节都有人，工作却推不动。',
      whyEn: '"Should be connected but is not" is harder to see than a wrong link: every stage has a name, yet work does not move.'
    },
    {
      code: 'R5', type: 'person_overload', label: '单人过载', labelEn: 'Person overload', impact: 2, solvability: 2,
      description: '同一个人在关键路径上承担多个主责；或跨多个进行中任务同时担任主责（默认阈值 3）。',
      descriptionEn: 'One person owns multiple critical-path stages, or several active tasks (default threshold 3).',
      why: '串行集中在单个任务内部看不出来，必须把人放到任务集合上看。',
      whyEn: 'Serial concentration is invisible inside a single task; it needs the whole task set.'
    },
    {
      code: 'R6', type: 'authority_gap', label: '有责无权', labelEn: 'Authority gap', impact: 3, solvability: 2,
      description: '责任位要求的授权等级高于持有者的实际授权等级（authority_required > authority_held）。',
      descriptionEn: 'The required authority level is higher than the level held (authority_required > authority_held).',
      why: '这类卡点在流程图上通常看不见，只表现为「事情总要往上送」。',
      whyEn: 'Invisible on a flowchart; it shows up as "everything has to go upstairs".'
    }
  ];
  var RULE_BY_TYPE = {};
  RULES.forEach(function (r) { RULE_BY_TYPE[r.type] = r; });

  var SEVERITY_WEIGHT = { high: 3, medium: 2, low: 1 };

  /* ============================================================
   * 三、通用工具
   * ============================================================ */

  var uidSeq = 0;

  function isArray(v) {
    return Object.prototype.toString.call(v) === '[object Array]';
  }

  function trim(v) {
    return v === null || v === undefined ? '' : String(v).trim();
  }

  function num(v, dflt) {
    if (v === null || v === undefined || v === '') return dflt === undefined ? null : dflt;
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : (dflt === undefined ? null : dflt);
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function uid(prefix) {
    uidSeq += 1;
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' +
      uidSeq.toString(36) + Math.random().toString(36).slice(2, 4);
  }

  /** 本地时区的 YYYY-MM-DD（只接受 Date 或空） */
  function todayISO(d) {
    var x = d instanceof Date ? d : new Date();
    if (isNaN(x.getTime())) x = new Date();
    return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
  }

  /** 把任意日期值收敛成 YYYY-MM-DD 或 null */
  function dateOnly(v) {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : todayISO(v);
    var s = trim(v);
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) return m[1] + '-' + pad2(parseInt(m[2], 10)) + '-' + pad2(parseInt(m[3], 10));
    var d = new Date(s);
    return isNaN(d.getTime()) ? null : todayISO(d);
  }

  /** 解析成 UTC 零点，避免时区漂移 */
  function toDate(v) {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    var s = String(v);
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)));
    var d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }

  function daysBetween(a, b) {
    var da = toDate(a);
    var db = toDate(b);
    if (!da || !db) return null;
    return Math.round((db - da) / 86400000);
  }

  function addDays(iso, n) {
    var d = toDate(iso);
    if (!d) return null;
    d.setUTCDate(d.getUTCDate() + Number(n || 0));
    return d.toISOString().slice(0, 10);
  }

  function maxDate(list) {
    var max = null;
    (list || []).forEach(function (d) {
      var x = dateOnly(d);
      if (x && (!max || x > max)) max = x;
    });
    return max;
  }

  /**
   * 一条边是否参与结构计算：
   *  - ignored：用户主动忽略（语法边墓碑）
   *  - confirmed === false：用户否决了这条推断边，依赖不成立
   * 两者都保留记录，但都不再影响图与诊断。
   */
  function edgeActive(e) {
    return !!e && !e.ignored && e.confirmed !== false;
  }

  /**
   * 环节元数据查询：
   *  - 内置 7 类直接返回；
   *  - 任务可以通过 stage_meta 声明自定义环节（名称 + 核心/旁路）。
   * 自定义环节参与空位、滞延、断链、过载、权责规则；
   * 但「决策积压」只认内置的 decide，避免任意环节都被当成决策节点。
   */
  function stageInfo(task, key) {
    if (STAGE_MAP[key]) return STAGE_MAP[key];
    var meta = task && task.stage_meta ? task.stage_meta[key] : null;
    if (!meta) return null;
    return {
      key: key,
      label: trim(meta.label) || String(key || ''),
      core: meta.core !== false,
      custom: true,
      order: 99
    };
  }

  function stageLabelIn(task, key) {
    var info = stageInfo(task, key);
    if (!info) return String(key || '');
    return LOCALE === 'en' ? (info.labelEn || info.label) : info.label;
  }

  function stageOrder(key) {
    var s = STAGE_MAP[key];
    return s ? s.order : 99;
  }

  function stageLabel(key) {
    var s = STAGE_MAP[key];
    if (!s) return String(key || '');
    return LOCALE === 'en' ? (s.labelEn || s.label) : s.label;
  }

  function roleLabel(key) {
    var r = ROLE_MAP[key];
    if (!r) return String(key || '');
    return LOCALE === 'en' ? (r.labelEn || r.label) : r.label;
  }

  function edgeTypeLabel(key) {
    var t = EDGE_TYPE_MAP[key];
    if (!t) return String(key || '');
    return LOCALE === 'en' ? (t.labelEn || t.label) : t.label;
  }

  function authorityLabel(level) {
    var a = AUTHORITY_MAP[level];
    if (!a) return tx('未定', 'Unset');
    return LOCALE === 'en' ? (a.labelEn || a.label) : a.label;
  }

  function statusLabel(key) {
    var s = STATUS_MAP[key];
    if (!s) return String(key || '');
    return LOCALE === 'en' ? (s.labelEn || s.label) : s.label;
  }

  function granularityLabel(key) {
    var g = GRANULARITY_MAP[key];
    if (!g) return String(key || '');
    return LOCALE === 'en' ? (g.labelEn || g.label) : g.label;
  }

  function stageKey(v) {
    var s = trim(v);
    if (!s) return null;
    if (STAGE_MAP[s]) return s;
    var lower = s.toLowerCase();
    if (STAGE_MAP[lower]) return lower;
    for (var i = 0; i < STAGES.length; i++) {
      if (STAGES[i].label === s) return STAGES[i].key;
    }
    return null;
  }

  function roleKey(v) {
    var s = trim(v);
    if (!s) return null;
    if (ROLE_MAP[s]) return s;
    var lower = s.toLowerCase();
    if (ROLE_MAP[lower]) return lower;
    for (var i = 0; i < ROLES.length; i++) {
      if (ROLES[i].label === s) return ROLES[i].key;
    }
    return null;
  }

  function edgeTypeKey(v) {
    var s = trim(v);
    if (!s) return null;
    if (EDGE_TYPE_MAP[s]) return s;
    for (var i = 0; i < EDGE_TYPES.length; i++) {
      if (EDGE_TYPES[i].label === s) return EDGE_TYPES[i].key;
    }
    return null;
  }

  function granularityKey(v) {
    var s = trim(v);
    if (!s) return null;
    if (GRANULARITY_MAP[s]) return s;
    for (var i = 0; i < GRANULARITIES.length; i++) {
      if (GRANULARITIES[i].label === s) return GRANULARITIES[i].key;
    }
    return null;
  }

  function statusKey(v) {
    var s = trim(v);
    if (STATUS_MAP[s]) return s;
    if (s === '已完成' || s === '完成' || s === 'done') return 'done';
    if (s === '进行中' || s === '开始') return 'in_progress';
    if (s === '受阻' || s === 'blocked') return 'blocked';
    return 'not_started';
  }

  function sourceKey(v) {
    var s = trim(v);
    if (SOURCE_MAP[s]) return s;
    if (s === '语法默认' || s === '语法') return 'grammar';
    if (s === '结构') return 'structure';
    if (s === '推断') return 'inferred';
    return null;
  }

  function authLevel(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Math.round(Number(v));
    if (!isFinite(n) || n < 1 || n > AUTHORITY_MAX) return null;
    return n;
  }

  function keyOfHolder(name) {
    return trim(name).replace(/\s+/g, '').toLowerCase();
  }

  function findRoster(roster, name) {
    var n = trim(name);
    if (!n) return null;
    for (var i = 0; i < (roster || []).length; i++) {
      if (trim(roster[i].name) === n) return roster[i];
    }
    return null;
  }

  function edgeLabel(e, withType) {
    var text = stageLabel(e.from) + ' → ' + stageLabel(e.to);
    if (withType) text += '（' + edgeTypeLabel(e.type) + '）';
    return text;
  }

  function edgeLabelIn(task, e, withType) {
    var text = stageLabelIn(task, e.from) + ' → ' + stageLabelIn(task, e.to);
    if (withType) text += '（' + edgeTypeLabel(e.type) + '）';
    return text;
  }

  /* ============================================================
   * 四、数据归一化
   * ============================================================ */

  function normalizeRoster(list) {
    if (!isArray(list)) return [];
    var out = [];
    list.forEach(function (p) {
      if (typeof p === 'string') {
        parsePeople(p).forEach(function (x) { out.push(x); });
        return;
      }
      if (!p || typeof p !== 'object') return;
      var name = trim(p.name);
      if (!name) return;
      out.push({
        name: name,
        position: trim(p.position || p.title || p.role),
        dept: trim(p.dept || p.department || p.org),
        authority_held: authLevel(p.authority_held)
      });
    });
    return out;
  }

  function parsePeople(text) {
    var out = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      line = trim(line);
      if (!line || line.charAt(0) === '#') return;
      var parts;
      if (line.indexOf('|') >= 0) parts = line.split('|');
      else parts = line.split(/[,，\t]/);
      parts = parts.map(trim).filter(function (x) { return x !== ''; });
      if (!parts.length) return;
      var name = parts[0];
      if (!name) return;
      var rest = parts.slice(1);
      var authority = null;
      if (rest.length && /^[1-5]$/.test(rest[rest.length - 1])) {
        authority = parseInt(rest.pop(), 10);
      }
      out.push({
        name: name,
        position: rest[0] || '',
        dept: rest[1] || '',
        authority_held: authority
      });
    });
    return out;
  }

  function normalizeNodes(list, task) {
    if (!isArray(list)) return [];
    var out = [];
    list.forEach(function (n) {
      if (!n || typeof n !== 'object') return;
      var rawStage = trim(n.stage);
      if (!rawStage && !trim(n.holder) && !trim(n.role)) return;
      var holder = trim(n.holder);
      var gran = granularityKey(n.granularity) || 'person';
      var person = holder ? findRoster(task.roster, holder) : null;
      var held = authLevel(n.authority_held);
      if (held === null && person && person.authority_held !== null) {
        held = person.authority_held;
      }
      // 部门是责任结构的一等信息：优先用显式 dept，其次从人员名单继承，
      // 部门级责任主体则把自身作为部门。
      var dept = trim(n.dept);
      if (!dept && person && person.dept) dept = person.dept;
      if (!dept && gran === 'department') dept = holder;
      out.push({
        id: trim(n.id) || uid('node'),
        stage: stageKey(rawStage) || rawStage,
        role: roleKey(n.role) || 'owner',
        holder: holder,
        granularity: gran,
        dept: dept,
        authority_required: authLevel(n.authority_required),
        authority_held: held,
        expected_days: num(n.expected_days, null),
        actual_days: num(n.actual_days, null),
        status: statusKey(n.status),
        started_at: dateOnly(n.started_at),
        completed_at: dateOnly(n.completed_at),
        note: trim(n.note)
      });
    });
    return out;
  }

  function normalizeEdges(list, task) {
    if (!isArray(list)) return [];
    var out = [];
    list.forEach(function (e) {
      if (!e || typeof e !== 'object') return;
      var rawFrom = trim(e.from);
      var rawTo = trim(e.to);
      if (!rawFrom || !rawTo) return;
      var from = stageKey(rawFrom) || rawFrom;
      var to = stageKey(rawTo) || rawTo;
      if (from === to) return;
      var source = sourceKey(e.source) || 'inferred';
      // 只有核心环节之间的反向边才是「回退」；支撑/知会的反向流动只是旁路输入
      var infoFrom = stageInfo(task, from);
      var infoTo = stageInfo(task, to);
      var betweenCore = infoFrom && infoTo && infoFrom.core && infoTo.core;
      var orderFrom = isArray(task.stages) ? task.stages.indexOf(from) : -1;
      var orderTo = isArray(task.stages) ? task.stages.indexOf(to) : -1;
      var fallback = e.fallback === true ||
        (betweenCore && orderFrom >= 0 && orderTo >= 0 && orderTo < orderFrom);
      out.push({
        id: trim(e.id) || uid('edge'),
        from: from,
        to: to,
        type: edgeTypeKey(e.type) || 'deliver',
        artifact: trim(e.artifact),
        expected_days: num(e.expected_days, defaultEdgeDays(from, to)),
        actual_days: num(e.actual_days, null),
        source: source,
        confidence: num(e.confidence, source === 'inferred' ? 0.6 : 1),
        confirmed: e.confirmed === true ? true : (e.confirmed === false ? false : null),
        ignored: e.ignored === true,
        fallback: !!fallback,
        started_at: dateOnly(e.started_at),
        completed_at: dateOnly(e.completed_at),
        note: trim(e.note)
      });
    });
    return out;
  }

  function normalizeStageMeta(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (k) {
      var key = trim(k);
      if (!key || STAGE_MAP[key]) return;
      var v = raw[k];
      if (typeof v === 'string') v = { label: v };
      if (!v || typeof v !== 'object') return;
      out[key] = {
        label: trim(v.label) || key,
        core: v.core !== false
      };
    });
    return out;
  }

  function normalizeStages(list, nodes) {
    var out = [];
    function tryAdd(v) {
      var s = trim(v);
      if (!s) return;
      // 内置 key / 中文名 归一化为内置 key；其余保留为自定义环节
      var k = STAGE_MAP[s] ? s : (stageKey(s) || s);
      if (out.indexOf(k) < 0) out.push(k);
    }
    if (isArray(list)) {
      list.forEach(function (s) {
        if (s && typeof s === 'object') tryAdd(s.key || s.stage || s.label);
        else tryAdd(s);
      });
    }
    (nodes || []).forEach(function (n) {
      if (n.stage && out.indexOf(n.stage) < 0) {
        var k = STAGE_MAP[n.stage] ? n.stage : (stageKey(n.stage) || n.stage);
        if (out.indexOf(k) < 0) out.push(k);
      }
    });
    // 环节顺序属于任务，不属于全局词表：
    // 英国规划是「咨询(审议) → 委员会决定(决策)」，立法是「委员会审议 → 两院表决」，
    // 都不能被全局的 initiate→decide→execute→review 顺序强行改写。
    return out;
  }

  function normalizeExpectations(list) {
    if (!isArray(list)) return [];
    var out = [];
    list.forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var type = trim(x.type);
      if (!RULE_BY_TYPE[type]) return;
      out.push({ type: type, stage: stageKey(x.stage), note: trim(x.note) });
    });
    return out;
  }

  function normalizeTask(raw, now) {
    raw = raw || {};
    var t = {};
    t.schema_version = SCHEMA_VERSION;
    t.id = trim(raw.id) || uid('task');
    t.title = trim(raw.title) || '未命名任务';
    t.domain_tag = trim(raw.domain_tag) || '通用';
    t.status = raw.status === 'done' ? 'done' : 'active';
    t.deadline = dateOnly(raw.deadline);
    t.started_at = dateOnly(raw.started_at);
    t.created_at = dateOnly(raw.created_at) || todayISO(now);
    t.note = trim(raw.note);
    t.roster = normalizeRoster(raw.roster);
    t.nodes = normalizeNodes(raw.nodes, t);
    t.stage_meta = normalizeStageMeta(raw.stage_meta);
    t.stages = normalizeStages(raw.stages, t.nodes);
    t.edges = normalizeEdges(raw.edges, t);
    t.replay_expectations = normalizeExpectations(raw.replay_expectations);
    return t;
  }

  /* ============================================================
   * 五、语法默认边（硬边，可解释）
   * ============================================================ */

  function defaultEdgeDays(from, to) {
    var d = DEFAULT_EDGE_DAYS[to];
    return d === undefined ? 2 : d;
  }

  function edgeTypeBetween(a, b) {
    if (a === 'decide') return 'decision';
    if (a === 'review' && b === 'accept') return 'decision';
    return 'deliver';
  }

  function artifactFor(a, b, fallback) {
    if (fallback) return '驳回意见与整改要求';
    if (a === 'initiate' && b === 'decide') return '申请材料与约束条件';
    if (a === 'decide' && b === 'execute') return '决策结论与资源授权';
    if (a === 'execute' && b === 'review') return '待审议产出物';
    if (a === 'review' && b === 'accept') return '审议意见与整改结果';
    return '阶段交付物';
  }

  function grammarId(from, to, fallback) {
    return 'g:' + from + '>' + to + (fallback ? ':fb' : '');
  }

  /**
   * 按“存在的环节”生成默认依赖边。
   * 允许环节缺失：相邻核心环节直接相连，不会为了好看补环节。
   */
  function grammarEdges(task) {
    var present = {};
    (task.stages || []).forEach(function (s) { present[s] = true; });
    // 按任务自己的环节顺序连接相邻核心环节，而不是全局词表顺序
    var core = (task.stages || []).filter(function (s) {
      var info = stageInfo(task, s);
      return info && info.core;
    });
    var out = [];

    function push(from, to, type, artifact, days, fallback) {
      out.push({
        id: grammarId(from, to, !!fallback),
        from: from,
        to: to,
        type: type,
        artifact: artifact,
        expected_days: days,
        actual_days: null,
        source: 'grammar',
        confidence: 1,
        confirmed: true,
        ignored: false,
        fallback: !!fallback
      });
    }

    for (var i = 0; i < core.length - 1; i++) {
      var a = core[i];
      var b = core[i + 1];
      push(a, b, edgeTypeBetween(a, b), artifactFor(a, b, false), defaultEdgeDays(a, b), false);
    }

    // 回退边：只有「审议」确实排在「执行」之后时才是回退
    if (present.review && present.execute &&
      (task.stages || []).indexOf('review') > (task.stages || []).indexOf('execute')) {
      push('review', 'execute', 'decision', artifactFor('review', 'execute', true), FALLBACK_DAYS, true);
    }

    // 支撑是旁路：向执行（或最后一个核心环节）提供资源
    if (present.support) {
      var target = present.execute ? 'execute' : (core[core.length - 1] || null);
      if (target && target !== 'support') {
        push('support', target, 'resource', '资源或专业支撑', 1, false);
      }
    }

    // 知会是旁路：由发起和验收向知会输出信息
    if (present.inform) {
      if (present.initiate) push('initiate', 'inform', 'info', '任务范围与时间点', 1, false);
      if (present.accept) push('accept', 'inform', 'info', '验收结论', 1, false);
    }

    return out;
  }

  /**
   * 补齐语法默认边：只新增缺失的，不覆盖用户改过的类型；
   * 阶段被删除后，清理指向已不存在阶段的语法边。
   * 已被忽略的语法边保留为墓碑，不会被重新补回。
   */
  function ensureGrammarEdges(task) {
    var present = {};
    (task.stages || []).forEach(function (s) { present[s] = true; });
    var kept = [];
    var removed = 0;
    (task.edges || []).forEach(function (e) {
      if (e.source === 'grammar' && (!present[e.from] || !present[e.to])) {
        removed += 1;
        return;
      }
      kept.push(e);
    });
    task.edges = kept;

    var have = {};
    task.edges.forEach(function (e) {
      // 被忽略的语法边是墓碑：保留记录、不再补回，用户可以随时恢复
      have[e.from + '>' + e.to + (e.fallback ? ':fb' : '')] = true;
    });

    var added = 0;
    grammarEdges(task).forEach(function (g) {
      var key = g.from + '>' + g.to + (g.fallback ? ':fb' : '');
      if (!have[key]) {
        task.edges.push(g);
        have[key] = true;
        added += 1;
      }
    });

    return { added: added, removed: removed };
  }

  function newTask(partial) {
    var base = {
      title: '新任务',
      status: 'active',
      stages: ['initiate', 'execute', 'accept'],
      nodes: [],
      edges: [],
      created_at: todayISO()
    };
    if (partial) {
      Object.keys(partial).forEach(function (k) { base[k] = partial[k]; });
    }
    var t = normalizeTask(base);
    ensureGrammarEdges(t);
    return t;
  }

  /* ============================================================
   * 六、校验
   * ============================================================ */

  function validateTask(task) {
    var errors = [];
    var warnings = [];
    function err(code, message, ref) {
      errors.push({ code: code, message: message, ref: ref || null, level: 'error' });
    }
    function warn(code, message, ref) {
      warnings.push({ code: code, message: message, ref: ref || null, level: 'warning' });
    }

    if (!task || typeof task !== 'object') {
      err('TASK_INVALID', tx('任务数据不是对象', 'Task data is not an object'));
      return { ok: false, errors: errors, warnings: warnings };
    }

    if (!trim(task.title)) err('TITLE_REQUIRED', tx('任务标题不能为空', 'Task title is required'));

    if (!isArray(task.stages) || !task.stages.length) {
      err('STAGES_REQUIRED', tx('至少需要一个环节；允许缺环节，但不允许整个任务没有环节',
        'At least one stage is required; stages may be absent, but not all of them'));
    } else {
      var seen = {};
      task.stages.forEach(function (s) {
        var info = stageInfo(task, s);
        if (!info) {
          err('STAGE_UNKNOWN', tx('未识别的环节：' + s + '（自定义环节需要在 stage_meta 中声明）',
            'Unknown stage: ' + s + ' (declare it in stage_meta)'), { stage: s });
        } else if (seen[s]) {
          err('STAGE_DUPLICATE', tx('环节重复：' + info.label, 'Duplicate stage: ' + info.label), { stage: s });
        }
        seen[s] = true;
      });
      if (!task.stages.some(function (s) {
        var info = stageInfo(task, s);
        return info && info.core;
      })) {
        err('CORE_STAGE_REQUIRED', tx('至少需要一个核心环节（内置的核心环节，或自定义为核心环节）',
          'At least one core stage is required (built-in core, or a custom stage marked core)'));
      }
    }

    var nodeIds = {};
    (task.nodes || []).forEach(function (n) {
      if (!nodeIds[n.id]) nodeIds[n.id] = true;
      else warn('NODE_ID_DUPLICATE', tx('节点 id 重复：' + n.id, 'Duplicate node id: ' + n.id), { nodeId: n.id });
      var nodeStageInfo = stageInfo(task, n.stage);
      if (!nodeStageInfo) {
        err('NODE_STAGE_INVALID', tx('节点所在环节无效：' + (n.stage || '(空)'),
          'Invalid stage for node: ' + (n.stage || '(empty)')), { nodeId: n.id });
      } else if ((task.stages || []).indexOf(n.stage) < 0) {
        err('NODE_STAGE_NOT_LISTED', tx('节点环节不在任务阶段列表中：' + nodeStageInfo.label,
          'Node stage is not in the task stage list: ' + nodeStageInfo.label), { nodeId: n.id });
      }
      if (!ROLE_MAP[n.role]) err('NODE_ROLE_INVALID', tx('节点责任位无效：' + n.role, 'Invalid role: ' + n.role), { nodeId: n.id });
      if (!GRANULARITY_MAP[n.granularity]) {
        err('NODE_GRANULARITY_INVALID', tx('责任主体粒度无效：' + n.granularity,
          'Invalid granularity: ' + n.granularity), { nodeId: n.id });
      }
      if (n.authority_required !== null && n.authority_required !== undefined &&
        (n.authority_required < 1 || n.authority_required > AUTHORITY_MAX)) {
        err('AUTHORITY_RANGE', tx('授权等级必须是 1-5：authority_required',
          'Authority level must be 1-5: authority_required'), { nodeId: n.id });
      }
      if (n.authority_held !== null && n.authority_held !== undefined &&
        (n.authority_held < 1 || n.authority_held > AUTHORITY_MAX)) {
        err('AUTHORITY_RANGE', tx('授权等级必须是 1-5：authority_held',
          'Authority level must be 1-5: authority_held'), { nodeId: n.id });
      }
    });

    var edgeIds = {};
    (task.edges || []).forEach(function (e) {
      if (edgeIds[e.id]) warn('EDGE_ID_DUPLICATE', tx('依赖边 id 重复：' + e.id, 'Duplicate edge id: ' + e.id), { edgeId: e.id });
      edgeIds[e.id] = true;
      if (!stageInfo(task, e.from)) err('EDGE_FROM_INVALID', tx('依赖边起点环节无效：' + (e.from || '(空)'),
        'Invalid edge source stage: ' + (e.from || '(empty)')), { edgeId: e.id });
      if (!stageInfo(task, e.to)) err('EDGE_TO_INVALID', tx('依赖边终点环节无效：' + (e.to || '(空)'),
        'Invalid edge target stage: ' + (e.to || '(empty)')), { edgeId: e.id });
      if (!EDGE_TYPE_MAP[e.type]) err('EDGE_TYPE_INVALID', tx('依赖边类型无效：' + e.type,
        'Invalid edge type: ' + e.type), { edgeId: e.id });
      if (e.from === e.to) err('EDGE_SELF_LOOP', tx('依赖边不能指向自身', 'An edge cannot point to itself'), { edgeId: e.id });
      if (e.confidence !== null && e.confidence !== undefined &&
        (e.confidence < 0 || e.confidence > 1)) {
        err('EDGE_CONFIDENCE_RANGE', tx('置信度必须在 0-1 之间', 'Confidence must be between 0 and 1'), { edgeId: e.id });
      }
      if (e.fallback && stageInfo(task, e.from) && stageInfo(task, e.to) &&
        (task.stages || []).indexOf(e.to) >= (task.stages || []).indexOf(e.from)) {
        warn('FALLBACK_DIRECTION', tx('回退边方向不是反向：' + edgeLabelIn(task, e, true),
          'Fallback edge is not backwards: ' + edgeLabelIn(task, e, true)), { edgeId: e.id });
      }
    });

    if (task.deadline && task.started_at && task.deadline < task.started_at) {
      warn('DEADLINE_BEFORE_START', tx('截止日期早于任务启动日', 'Deadline is before task start'), null);
    }

    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  /* ============================================================
   * 七、图计算
   * ============================================================ */

  /** 以承诺天数为权的最长路径；只走任务自身顺序里的前向核心依赖，天然无环 */
  function criticalPath(task) {
    var core = (task.stages || []).filter(function (s) {
      var info = stageInfo(task, s);
      return info && info.core;
    });
    var seq = {};
    core.forEach(function (s, i) { seq[s] = i; });
    var usable = (task.edges || []).filter(function (e) {
      return edgeActive(e) && !e.fallback && e.type !== 'info' && e.type !== 'resource' &&
        seq[e.from] !== undefined && seq[e.to] !== undefined &&
        seq[e.from] < seq[e.to];
    });

    var dp = {};
    var prev = {};
    core.forEach(function (s) { dp[s] = 0; prev[s] = null; });

    core.forEach(function (s) {
      usable.forEach(function (e) {
        if (e.to !== s) return;
        var cand = dp[e.from] + (num(e.expected_days, 2) || 0);
        if (cand > dp[s]) {
          dp[s] = cand;
          prev[s] = e;
        }
      });
    });

    var end = null;
    core.forEach(function (s) {
      if (end === null || dp[s] > dp[end]) end = s;
    });

    var edgeIds = [];
    var stages = [];
    var cur = end;
    var guard = 0;
    while (cur && guard < 32) {
      guard += 1;
      stages.unshift(cur);
      var pe = prev[cur];
      if (!pe) break;
      edgeIds.unshift(pe.id);
      cur = pe.from;
    }

    return {
      days: end ? dp[end] : 0,
      edgeIds: edgeIds,
      stages: stages,
      hasEdges: edgeIds.length > 0
    };
  }

  function reachable(task, from) {
    var seen = {};
    var out = {};
    var queue = [from];
    seen[from] = true;
    while (queue.length) {
      var s = queue.shift();
      (task.edges || []).forEach(function (e) {
        if (!edgeActive(e) || e.from !== s) return;
        if (!stageInfo(task, e.to) || seen[e.to]) return;
        seen[e.to] = true;
        out[e.to] = true;
        queue.push(e.to);
      });
    }
    return out;
  }

  function nodesOf(task, stage) {
    return (task.nodes || []).filter(function (n) { return n.stage === stage; });
  }

  function latestCompletion(nodes) {
    return maxDate((nodes || []).map(function (n) { return n.completed_at; }));
  }

  function allDone(nodes) {
    return (nodes || []).length > 0 && (nodes || []).every(function (n) { return n.status === 'done'; });
  }

  /* ============================================================
   * 八、六类确定性诊断
   * ============================================================ */

  function makeFinding(task, type, key, props) {
    var rule = RULE_BY_TYPE[type];
    var f = {
      id: 'f:' + task.id + ':' + type + ':' + String(key).replace(/[\s|]+/g, '_'),
      taskId: task.id,
      taskTitle: task.title,
      type: type,
      typeLabel: rule ? (LOCALE === 'en' ? (rule.labelEn || rule.label) : rule.label) : type,
      rule: rule ? rule.code : '',
      stage: props.stage || null,
      stageLabel: props.stage ? stageLabel(props.stage) : null,
      title: props.title,
      severity: props.severity || 'medium',
      impact: props.impact !== undefined ? props.impact : (rule ? rule.impact : 2),
      solvability: props.solvability !== undefined ? props.solvability : (rule ? rule.solvability : 2),
      evidence: (props.evidence || []).filter(Boolean),
      suggestion: props.suggestion || '',
      refs: props.refs || {},
      timing: props.timing || 'structural'
    };
    f.score = f.impact * f.solvability;
    return f;
  }

  function addFinding(ctx, finding) {
    ctx.findings.push(finding);
    ctx.byType[finding.type] = (ctx.byType[finding.type] || 0) + 1;
  }

  /* R1 空位 / 悬空边 */
  function ruleDanglingSlot(task, ctx) {
    var nodes = task.nodes || [];
    var edges = (task.edges || []).filter(edgeActive);

    (task.stages || []).forEach(function (stage) {
      var stageMeta = stageInfo(task, stage);
      if (!stageMeta) return;
      var sn = nodes.filter(function (n) { return n.stage === stage; });
      var owners = sn.filter(function (n) { return n.role === 'owner' && trim(n.holder); });
      var inEdges = edges.filter(function (e) { return e.to === stage; });
      var outEdges = edges.filter(function (e) { return e.from === stage; });
      var isCore = stageMeta.core;

      if (!sn.length) {
        addFinding(ctx, makeFinding(task, 'dangling_slot', stage + ':empty', {
          stage: stage,
          severity: isCore ? 'high' : 'medium',
          title: tx('「' + stageLabelIn(task, stage) + '」环节没有任何责任主体',
            'Stage "' + stageLabelIn(task, stage) + '" has no responsible subject'),
          evidence: [
            tx('该环节被列入任务结构，但责任位为空。', 'The stage is in the task structure, but has no role.'),
            inEdges.length
              ? tx('有 ' + inEdges.length + ' 条依赖边指向这个空位：' + inEdges.map(function (e) { return edgeLabelIn(task, e, true); }).join('、'),
                inEdges.length + ' dependency edge(s) point at this empty slot: ' + inEdges.map(function (e) { return edgeLabelIn(task, e, true); }).join(', '))
              : tx('没有任何依赖边指向它。', 'No dependency edge points at it.'),
            outEdges.length
              ? tx('它也没有责任人把产出交给下游。', 'No one delivers its output downstream.')
              : tx('它不向下游交付任何东西。', 'It delivers nothing downstream.')
          ],
          suggestion: tx('指派一名主责，或从任务结构中删除该环节。「可以没有」比「硬塞一个人」更诚实。',
            'Assign an owner, or remove the stage. "Can be absent" is more honest than forcing a name in.'),
          refs: { stage: stage, nodeIds: [] },
          timing: 'structural'
        }));
        return;
      }

      // 知会环节本身就是通知，不要求「主责」
      if (stage !== 'inform' && !owners.length) {
        var nodeList = sn.map(function (n) {
          return roleLabel(n.role) + (n.holder ? ' · ' + n.holder : ' · ' + tx('未指派', 'unassigned'));
        });
        addFinding(ctx, makeFinding(task, 'dangling_slot', stage + ':no_owner', {
          stage: stage,
          severity: isCore ? 'high' : 'medium',
          title: tx('「' + stageLabelIn(task, stage) + '」有责任位，但没有主责',
            'Stage "' + stageLabelIn(task, stage) + '" has roles but no owner'),
          evidence: [
            tx('该环节有 ' + sn.length + ' 个责任节点：' + nodeList.join('、'),
              'The stage has ' + sn.length + ' role node(s): ' + nodeList.join(', ')),
            tx('没有任何节点的责任位是「主责」，结果无人兜底。',
              'No node has the Owner role, so nobody is accountable.'),
            inEdges.length
              ? tx('有 ' + inEdges.length + ' 条依赖边把产出送进这个无人主责的环节。',
                inEdges.length + ' dependency edge(s) feed output into this ownerless stage.')
              : ''
          ],
          suggestion: tx('指定主责；若这个环节只是会签而不是产出，把它改成「审批」或「协同」，不要用环节名假装有人负责。',
            'Assign an owner. If this stage is only a sign-off, mark the role as Approver or Collaborator instead of pretending the stage has an owner.'),
          refs: { stage: stage, nodeIds: sn.map(function (n) { return n.id; }) },
          timing: 'structural'
        }));
      }
    });
  }

  /* R2 真依赖滞延（只报关键路径） */
  function ruleDependencyDelay(task, ctx) {
    var cp = criticalPath(task);
    var cpSet = {};
    cp.edgeIds.forEach(function (id) { cpSet[id] = true; });
    // 只用显式启动日；创建日期不代表工作已经开始，不能拿来猜时间
    var baseStart = task.started_at || null;
    var nodes = task.nodes || [];
    var candidates = [];

    (task.edges || []).forEach(function (e) {
      if (!edgeActive(e) || e.fallback) return;
      if (!stageInfo(task, e.from) || !stageInfo(task, e.to)) return;
      if (e.type === 'info') return;

      var fromNodes = nodes.filter(function (n) { return n.stage === e.from; });
      var toNodes = nodes.filter(function (n) { return n.stage === e.to; });
      if (!fromNodes.length || !toNodes.length) return; // 空位由 R1 负责

      // 决策环节尚未完成时，等待归 R3「决策积压」管，避免同一问题报两次
      if (e.to === 'decide' && !allDone(toNodes)) return;

      if (!allDone(fromNodes)) {
        ctx.pendingDeps = (ctx.pendingDeps || 0) + 1;
        return; // 上游未完成，依赖尚未释放，不判滞延
      }

      var isFirst = !(task.edges || []).some(function (x) {
        return edgeActive(x) && x.to === e.from &&
          (task.stages || []).indexOf(x.from) < (task.stages || []).indexOf(e.from);
      });
      var startAt = e.started_at || latestCompletion(fromNodes) ||
        (isFirst ? baseStart : null);
      if (!startAt) {
        ctx.insufficientTime = (ctx.insufficientTime || 0) + 1;
        return;
      }

      var toDone = allDone(toNodes);
      var endAt = e.completed_at;
      if (!endAt) {
        if (toDone) endAt = latestCompletion(toNodes);
        else endAt = ctx.today;
      }
      if (!endAt) {
        ctx.insufficientTime = (ctx.insufficientTime || 0) + 1;
        return;
      }

      var elapsed = daysBetween(startAt, endAt);
      if (elapsed === null || elapsed < 0) return;
      var expected = num(e.expected_days, 2);
      var overdue = elapsed - expected;
      if (overdue <= 0) return;

      if (!cpSet[e.id]) {
        ctx.offPathOverdue = (ctx.offPathOverdue || 0) + 1;
        return;
      }

      candidates.push({
        edge: e,
        elapsed: elapsed,
        expected: expected,
        overdue: overdue,
        historical: toDone,
        startAt: startAt,
        endAt: endAt
      });
    });

    candidates.forEach(function (c) {
      var ratio = c.expected > 0 ? c.elapsed / c.expected : 2;
      var severity = ratio >= 2 ? 'high' : 'medium';
      addFinding(ctx, makeFinding(task, 'dependency_delay', c.edge.id, {
        stage: c.edge.to,
        severity: severity,
        impact: 3,
        solvability: 2,
        title: tx('关键路径依赖超期：' + edgeLabelIn(task, c.edge), 'Critical-path delay: ' + edgeLabelIn(task, c.edge)),
        evidence: [
          tx('承诺 ' + c.expected + ' 天，' + (c.historical ? '实际用了 ' : '已等待 ') + c.elapsed +
            ' 天（' + c.startAt + ' → ' + c.endAt + '），超期 ' + c.overdue + ' 天。',
            'Committed ' + c.expected + ' days, ' + (c.historical ? 'took ' : 'waited ') + c.elapsed +
            ' days (' + c.startAt + ' → ' + c.endAt + '), ' + c.overdue + ' days over.'),
          tx('这条边位于关键路径上（预计总时长 ' + cp.days + ' 天），它的延迟会直接推迟整个任务。',
            'This edge is on the critical path (planned ' + cp.days + ' days); its delay pushes the whole task.'),
          c.edge.source === 'inferred'
            ? tx('该依赖来自推断（置信度 ' + Math.round((c.edge.confidence || 0) * 100) + '%），需要人工确认它是否真的存在。',
              'This dependency is inferred (confidence ' + Math.round((c.edge.confidence || 0) * 100) + '%); confirm whether it really exists.')
            : ''
        ],
        suggestion: c.historical
          ? tx('在复盘里确认这段时间卡在谁的手上：资源没到位、上游交付不合格，还是这条依赖本身就不该存在。',
            'In the retrospective, check who held this time: missing resources, poor upstream delivery, or a dependency that should not exist.')
          : tx('确认这条依赖是否必要；必要时拆短交付批次，或把审批前置，避免整条链等一个人。',
            'Confirm the dependency is necessary; shorten delivery batches or move approvals earlier so the chain does not wait for one person.'),
        refs: { edgeIds: [c.edge.id], stage: c.edge.to },
        timing: c.historical ? 'historical' : 'current'
      }));
    });
  }

  /* R3 决策积压 */
  function ruleDecisionBacklog(task, ctx) {
    var stage = 'decide';
    if ((task.stages || []).indexOf(stage) < 0) return;
    var nodes = nodesOf(task, stage);
    if (!nodes.length) return;

    var makers = nodes.filter(function (n) { return n.role === 'owner' || n.role === 'approver'; });
    if (!makers.length) return;
    var open = makers.filter(function (n) { return n.status !== 'done'; });
    if (!open.length) return;

    var inbound = (task.edges || []).filter(function (e) {
      return edgeActive(e) && !e.fallback && e.to === stage && e.type !== 'info';
    });
    var sources = [];
    inbound.forEach(function (e) {
      if (sources.indexOf(e.from) < 0) sources.push(e.from);
    });

    var starts = [];
    nodes.forEach(function (n) { if (n.started_at) starts.push(n.started_at); });
    starts.sort();
    var startAt = starts[0] || task.started_at || null;
    var age = startAt ? daysBetween(startAt, ctx.today) : null;

    var expected = 0;
    nodes.forEach(function (n) { expected = Math.max(expected, num(n.expected_days, 0) || 0); });
    if (!expected) expected = 3;

    if (inbound.length < 2 && !(age !== null && age > expected * 1.5)) return;

    var evidence = [
      tx('决策环节有 ' + open.length + ' 个未完成的决策/审批责任位，汇聚 ' + inbound.length + ' 条输入' +
        (sources.length ? '（来自 ' + sources.map(function (s) { return stageLabelIn(task, s); }).join('、') + '）' : '') + '。',
        'The decision stage has ' + open.length + ' open decision/approval role(s) and ' + inbound.length + ' input(s)' +
        (sources.length ? ' (from ' + sources.map(function (s) { return stageLabelIn(task, s); }).join(', ') + ')' : '') + '.')
    ];
    if (age !== null) {
      evidence.push(tx('该环节从 ' + startAt + ' 起已停留 ' + age + ' 天，承诺 ' + expected + ' 天。',
        'Waiting since ' + startAt + ' for ' + age + ' days (committed ' + expected + ' days).'));
    }

    var severity = 'medium';
    if (age !== null && age > expected * 1.5) {
      severity = 'high';
      evidence.push(tx('停留时间已超过承诺的 1.5 倍，属于决策积压。',
        'Waiting exceeds 1.5x the commitment: decision backlog.'));
    }

    addFinding(ctx, makeFinding(task, 'decision_backlog', 'decide', {
      stage: stage,
      severity: severity,
      impact: 3,
      solvability: 2,
      title: tx('决策积压：「决策」汇聚 ' + inbound.length + ' 条输入，仍未拍板',
        'Decision backlog: ' + inbound.length + ' input(s), still not decided'),
      evidence: evidence,
      suggestion: tx('把决策拆成「建议」与「批准」两个责任位；或给决策人一个明确的授权边界，让满足条件的申请不必往上送。',
        'Split the decision into advisory and approval roles; or give the decision maker a clear authority boundary so routine requests do not escalate.'),
      refs: {
        stage: stage,
        nodeIds: open.map(function (n) { return n.id; }),
        edgeIds: inbound.map(function (e) { return e.id; })
      },
      timing: 'current'
    }));
  }

  /* R4 断链 */
  function ruleBrokenChain(task, ctx) {
    var present = {};
    (task.stages || []).forEach(function (s) { present[s] = true; });
    var core = (task.stages || []).filter(function (s) {
      var info = stageInfo(task, s);
      return info && info.core;
    });

    for (var i = 0; i < core.length - 1; i++) {
      var a = core[i];
      var b = core[i + 1];
      var can = reachable(task, a);
      if (!can[b]) {
        addFinding(ctx, makeFinding(task, 'broken_chain', a + '>' + b, {
          stage: b,
          severity: 'high',
          impact: 3,
          solvability: 3,
          title: tx('断链：' + stageLabelIn(task, a) + ' 与 ' + stageLabelIn(task, b) + ' 之间没有依赖路径',
            'Broken chain: no dependency path from "' + stageLabelIn(task, a) + '" to "' + stageLabelIn(task, b) + '"'),
          evidence: [
            tx('这两个相邻核心环节都存在于任务结构中，但从「' + stageLabelIn(task, a) + '」出发无法到达「' + stageLabelIn(task, b) + '」。',
              'Both adjacent core stages exist, but "' + stageLabelIn(task, b) + '" is unreachable from "' + stageLabelIn(task, a) + '".'),
            tx('断链意味着「' + stageLabelIn(task, b) + '」的输入不是由「' + stageLabelIn(task, a) + '」产出的，或者根本没有输入。',
              'That means the input of "' + stageLabelIn(task, b) + '" is not produced by "' + stageLabelIn(task, a) + '", or there is no input at all.'),
            tx('图上每个环节都有人，工作却推不动，通常就是这种结构。',
              'Every stage has a name, yet work does not move — usually this structure.')
          ],
          suggestion: tx('补一条依赖边，或确认这两个环节是否真的存在先后关系；如果不需要，删掉其中一个环节。',
            'Add a dependency edge, or confirm the stages are not sequential; if not, remove one.'),
          refs: { stage: b },
          timing: 'structural'
        }));
        break; // 一个断点足以说明问题，避免刷屏
      }
    }

    (task.stages || []).forEach(function (stage) {
      var info = stageInfo(task, stage);
      if (!info || info.core) return;
      var isolated = !(task.edges || []).some(function (e) {
        return edgeActive(e) && (e.from === stage || e.to === stage);
      });
      if (isolated) {
        addFinding(ctx, makeFinding(task, 'broken_chain', stage + ':isolated', {
          stage: stage,
          severity: 'low',
          impact: 2,
          solvability: 3,
          title: tx('「' + stageLabelIn(task, stage) + '」环节游离在依赖图之外',
            'Stage "' + stageLabelIn(task, stage) + '" is isolated from the dependency graph'),
          evidence: [
            tx('该环节既没有被任何依赖边指向，也没有指向任何环节。',
              'No dependency edge points to or from this stage.'),
            tx('它不会阻塞别人，但也不会被触发——通常意味着它其实是靠会议或口头通知在运转。',
              'It blocks nobody and is triggered by nothing — usually it runs on meetings or verbal notices.')
          ],
          suggestion: tx('给它补一条信息或资源边；如果它确实独立运转，就把它从任务结构里拿掉。',
            'Add an info or resource edge; if it truly runs independently, remove it from the task structure.'),
          refs: { stage: stage },
          timing: 'structural'
        }));
      }
    });
  }

  /* R5 单人过载（单任务串行集中；跨任务在 diagnoseCrossTask） */
  function rulePersonOverload(task, ctx) {
    var cp = criticalPath(task);
    var cpStages = {};
    cp.stages.forEach(function (s) { cpStages[s] = true; });

    var byHolder = {};
    (task.nodes || []).forEach(function (n) {
      if (n.role !== 'owner' || !trim(n.holder)) return;
      var k = keyOfHolder(n.holder);
      if (!byHolder[k]) byHolder[k] = { holder: n.holder, nodes: [] };
      byHolder[k].nodes.push(n);
    });

    Object.keys(byHolder).forEach(function (k) {
      var g = byHolder[k];
      var onPath = g.nodes.filter(function (n) { return cpStages[n.stage]; });
      if (onPath.length < 2) return;
      // 按任务自身的环节顺序排列，而不是全局默认顺序
      onPath.sort(function (a, b) {
        return (task.stages || []).indexOf(a.stage) - (task.stages || []).indexOf(b.stage);
      });

      addFinding(ctx, makeFinding(task, 'person_overload', k + ':serial', {
        stage: onPath[0].stage,
        severity: 'medium',
        impact: 2,
        solvability: 2,
        title: tx('单人串行：' + g.holder + ' 在关键路径上承担 ' + onPath.length + ' 个主责',
          'Serial load: ' + g.holder + ' owns ' + onPath.length + ' critical-path stages'),
        evidence: [
          tx('关键路径上的主责集中在同一人：「' +
            onPath.map(function (n) { return stageLabelIn(task, n.stage); }).join('」→「') + '」。',
            'Critical-path ownership is concentrated in one person: "' +
            onPath.map(function (n) { return stageLabelIn(task, n.stage); }).join('" → "') + '".'),
          tx('任何一环节卡住，整条链一起等同一人。这是结构瓶颈，不是个人效率问题。',
            'If any stage blocks, the whole chain waits for the same person. This is structural, not personal.')
        ],
        suggestion: tx('把其中至少一个环节的主责交给有相应授权的人，或把该环节改成「协同」并补齐主责。',
          'Move at least one stage to someone with the right authority, or change it to Collaborator and add an owner.'),
        refs: {
          nodeIds: onPath.map(function (n) { return n.id; }),
          holders: [g.holder]
        },
        timing: 'structural'
      }));
    });
  }

  /* R6 有责无权 */
  function ruleAuthorityGap(task, ctx) {
    (task.nodes || []).forEach(function (n) {
      var req = authLevel(n.authority_required);
      var held = authLevel(n.authority_held);
      if (req === null || held === null || req <= held) return;
      var diff = req - held;
      addFinding(ctx, makeFinding(task, 'authority_gap', n.id, {
        stage: n.stage,
        severity: diff >= 2 ? 'high' : 'medium',
        impact: 3,
        solvability: 2,
        title: tx('有责无权：「' + stageLabelIn(task, n.stage) + '」需要「' + authorityLabel(req) +
          '」，实际只有「' + authorityLabel(held) + '」',
          'Authority gap: "' + stageLabelIn(task, n.stage) + '" requires "' + authorityLabel(req) +
          '", held "' + authorityLabel(held) + '"'),
        evidence: [
          tx('责任位「' + roleLabel(n.role) + '」' +
            (n.holder ? '由 ' + n.holder + ' 承担' : '尚未指派') + '。',
            'Role "' + roleLabel(n.role) + '" is ' + (n.holder ? 'held by ' + n.holder : 'unassigned') + '.'),
          tx('该环节要求的授权等级是 ' + req + '（' + authorityLabel(req) +
            '），该责任主体持有的授权等级是 ' + held + '（' + authorityLabel(held) +
            '），差 ' + diff + ' 级。',
            'Required level ' + req + ' (' + authorityLabel(req) + '), held level ' + held +
            ' (' + authorityLabel(held) + '), gap ' + diff + '.'),
          tx('结果是决定必须往上送，环节本身无法闭环——这类卡点在流程图上通常看不见。',
            'Decisions must escalate; the stage cannot close on its own — invisible on a flowchart.')
        ],
        suggestion: tx('要么把该环节的审批权上移给持有对应授权的人，要么把它拆成「建议」与「决策」两个责任位，让有责的人有权。',
          'Either move approval to someone holding the required authority, or split it into advisory and decision roles so accountability comes with authority.'),
        refs: {
          nodeIds: [n.id],
          holders: n.holder ? [n.holder] : []
        },
        timing: 'structural'
      }));
    });
  }

  function diagnoseTask(task, ctx) {
    ruleDanglingSlot(task, ctx);
    ruleDependencyDelay(task, ctx);
    ruleDecisionBacklog(task, ctx);
    ruleBrokenChain(task, ctx);
    rulePersonOverload(task, ctx);
    ruleAuthorityGap(task, ctx);
  }

  /* 跨任务单人过载 */
  function diagnoseCrossTask(tasks, ctx) {
    var threshold = num(ctx.opts.overloadThreshold, 3);
    var active = tasks.filter(function (t) { return t.status !== 'done'; });
    var load = {};

    active.forEach(function (t) {
      (t.nodes || []).forEach(function (n) {
        if (n.role !== 'owner' || !trim(n.holder)) return;
        var k = keyOfHolder(n.holder);
        if (!load[k]) load[k] = { holder: n.holder, taskIds: [], nodes: [] };
        if (load[k].taskIds.indexOf(t.id) < 0) load[k].taskIds.push(t.id);
        load[k].nodes.push({ taskId: t.id, taskTitle: t.title, node: n });
      });
    });

    Object.keys(load).forEach(function (k) {
      var g = load[k];
      if (g.taskIds.length < threshold) return;
      var sample = g.nodes.slice(0, 6).map(function (x) {
        return x.taskTitle + '·' + stageLabel(x.node.stage);
      });
      var hidden = g.nodes.length - sample.length;
      var finding = {
        id: 'f:cross:person_overload:' + k,
        taskId: null,
        taskTitle: '跨任务',
        type: 'person_overload',
        typeLabel: RULE_BY_TYPE.person_overload.label,
        rule: 'R5',
        stage: null,
        stageLabel: null,
        title: tx('跨任务过载：' + g.holder + ' 同时是 ' + g.taskIds.length + ' 个进行中任务的主责',
          'Cross-task overload: ' + g.holder + ' owns ' + g.taskIds.length + ' active tasks'),
        severity: g.taskIds.length >= threshold + 2 ? 'high' : 'medium',
        impact: 2,
        solvability: 2,
        score: 4,
        evidence: [
          tx('这些任务把主责同时压在一个人身上：' + sample.join('、') +
            (hidden > 0 ? ' 等 ' + g.nodes.length + ' 个责任位' : '') + '。',
            'These tasks put ownership on one person: ' + sample.join(', ') +
            (hidden > 0 ? ' (+' + g.nodes.length + ' role nodes)' : '') + '.'),
          tx('跨任务过载不是任何一个任务内部能看到的卡点，只有把人放到任务集合上看才会出现。',
            'Cross-task overload is invisible inside any single task; it needs the whole task set.')
        ],
        suggestion: tx('指定其中 ' + (g.taskIds.length - threshold + 1) +
          ' 个任务的备选主责，或把审批与执行责任拆开；先减主责数量，再谈效率。',
          'Name a backup owner for ' + (g.taskIds.length - threshold + 1) +
          ' of these tasks, or separate approval from execution; reduce ownership before efficiency.'),
        refs: { holders: [g.holder], taskIds: g.taskIds, nodeIds: g.nodes.map(function (x) { return x.node.id; }) },
        timing: 'current'
      };
      addFinding(ctx, finding);
    });
  }

  function compareFindings(a, b) {
    if (b.score !== a.score) return b.score - a.score;
    if (SEVERITY_WEIGHT[b.severity] !== SEVERITY_WEIGHT[a.severity]) {
      return SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity];
    }
    var timingWeight = { current: 3, historical: 2, structural: 1 };
    var ta = timingWeight[a.timing] || 0;
    var tb = timingWeight[b.timing] || 0;
    if (tb !== ta) return tb - ta;
    return String(a.id).localeCompare(String(b.id));
  }

  function diagnose(tasks, options) {
    var opts = options || {};
    var today = dateOnly(opts.today) || todayISO();
    var list = isArray(tasks) ? tasks : (tasks ? [tasks] : []);
    var findings = [];
    var ctx = { opts: opts, today: today, findings: findings, byType: {} };

    list.forEach(function (task) {
      try {
        diagnoseTask(task, ctx);
      } catch (e) {
        ctx.errors = ctx.errors || [];
        ctx.errors.push({ taskId: task.id, message: String(e && e.message ? e.message : e) });
      }
    });
    diagnoseCrossTask(list, ctx);

    findings.sort(compareFindings);
    findings.forEach(function (f, i) { f.rank = i + 1; });

    return {
      generated_at: today,
      findings: findings,
      metrics: buildMetrics(list, findings, ctx),
      capability: describeCapability(list),
      rules: RULES
    };
  }

  /* ============================================================
   * 九、指标与评估
   * ============================================================ */

  function acceptanceStats(tasks) {
    var confirmed = 0;
    var rejected = 0;
    var pending = 0;
    (tasks || []).forEach(function (t) {
      (t.edges || []).forEach(function (e) {
        if (e.source !== 'inferred' || e.ignored) return;
        if (e.confirmed === true) confirmed += 1;
        else if (e.confirmed === false) rejected += 1;
        else pending += 1;
      });
    });
    return {
      confirmed: confirmed,
      rejected: rejected,
      pending: pending,
      total: confirmed + rejected + pending,
      rate: (confirmed + rejected) ? confirmed / (confirmed + rejected) : null
    };
  }

  function feedbackStats(feedback) {
    var agree = 0;
    var disagree = 0;
    Object.keys(feedback || {}).forEach(function (k) {
      if (feedback[k] === 'agree') agree += 1;
      else if (feedback[k] === 'disagree') disagree += 1;
    });
    return {
      agree: agree,
      disagree: disagree,
      total: agree + disagree,
      rate: (agree + disagree) ? agree / (agree + disagree) : null
    };
  }

  function buildMetrics(tasks, findings, ctx) {
    var bySeverity = { high: 0, medium: 0, low: 0 };
    var byType = {};
    findings.forEach(function (f) {
      bySeverity[f.severity] = (bySeverity[f.severity] || 0) + 1;
      byType[f.type] = (byType[f.type] || 0) + 1;
    });

    var covered = 0;
    var total = 0;
    (tasks || []).forEach(function (t) {
      (t.stages || []).forEach(function (s) {
        var info = stageInfo(t, s);
        if (!info || s === 'inform') return;
        total += 1;
        var has = (t.nodes || []).some(function (n) {
          return n.stage === s && n.role === 'owner' && trim(n.holder);
        });
        if (has) covered += 1;
      });
    });

    var criticalDays = {};
    (tasks || []).forEach(function (t) { criticalDays[t.id] = criticalPath(t).days; });

    return {
      taskCount: (tasks || []).length,
      activeTaskCount: (tasks || []).filter(function (t) { return t.status !== 'done'; }).length,
      findings: {
        total: findings.length,
        bySeverity: bySeverity,
        byType: byType
      },
      ownerCoverage: {
        covered: covered,
        total: total,
        rate: total ? covered / total : null
      },
      acceptance: acceptanceStats(tasks),
      criticalDays: criticalDays,
      offPathOverdue: ctx.offPathOverdue || 0,
      pendingDeps: ctx.pendingDeps || 0,
      insufficientTime: ctx.insufficientTime || 0,
      ruleCoverage: RULES.map(function (r) {
        return { code: r.code, type: r.type, label: r.label, count: byType[r.type] || 0 };
      })
    };
  }

  function describeCapability(tasks) {
    var notes = [];
    var hasRoster = false;
    var hasTime = false;
    var hasAuthority = false;
    var hasInferred = false;
    var hasStructure = false;

    (tasks || []).forEach(function (t) {
      if ((t.roster || []).length) hasRoster = true;
      if (t.started_at) hasTime = true;
      (t.nodes || []).forEach(function (n) {
        if (n.started_at || n.completed_at) hasTime = true;
        if (n.authority_required !== null && n.authority_held !== null) hasAuthority = true;
      });
      (t.edges || []).forEach(function (e) {
        if (e.source === 'inferred') hasInferred = true;
        if (e.source === 'structure') hasStructure = true;
        if (e.started_at || e.completed_at) hasTime = true;
      });
    });

    notes.push({
      level: hasTime ? 'full' : 'degraded',
      area: tx('时间诊断', 'Time diagnostics'),
      message: hasTime
        ? tx('已有时间数据：关键路径滞延与决策停留可以计算。', 'Time data present: critical-path delay and decision waiting can be computed.')
        : tx('缺少任务启动日或节点/依赖的时间戳：只做结构与权责诊断，不做依赖滞延与决策停留的时间判断。',
          'No task start date or node/edge timestamps: structure and authority checks only, no time-based diagnosis.')
    });
    notes.push({
      level: hasAuthority ? 'full' : 'degraded',
      area: tx('权责诊断', 'Authority check'),
      message: hasAuthority
        ? tx('已有授权等级：可以判断「有责无权」。', 'Authority levels present: authority gaps can be detected.')
        : tx('缺少授权等级：跳过「有责无权」判断，不猜谁该有多大权。',
          'No authority levels: authority gap is skipped rather than guessed.')
    });
    notes.push({
      level: hasStructure ? 'full' : 'partial',
      area: tx('依赖边来源', 'Edge sources'),
      message: hasStructure
        ? tx('已有结构边（审批流/权限表/汇报线），结构类卡点可以覆盖。',
          'Structural edges present (approval flow, permission table, reporting line).')
        : tx('没有结构边：依赖图由语法默认边与推断边组成，结构类卡点可能漏报。',
          'No structural edges: the graph relies on grammar and inferred edges, so structural gaps may be missed.')
    });
    if (!hasRoster) {
      notes.push({
        level: 'partial',
        area: tx('责任主体', 'Responsible subjects'),
        message: tx('未提供人员名单：责任位只能手工指派，无法把岗位/部门映射到人。',
          'No roster: roles must be assigned by hand; people cannot be mapped from positions or departments.')
      });
    }
    if (!hasInferred) {
      notes.push({
        level: 'partial',
        area: tx('推断边', 'Inferred edges'),
        message: tx('没有推断边：结构认可率暂无样本。模型/人工推断出的边才会进入确认队列。',
          'No inferred edges: no acceptance sample yet. Only inferred edges enter the confirmation queue.')
      });
    }
    notes.push({
      level: 'full',
      area: tx('诊断层', 'Diagnosis engine'),
      message: tx('诊断全部由确定性规则计算：同一份数据每次得到同一份报告，无模型、无随机、可逐条质疑。',
        'Diagnosis is fully deterministic: the same data yields the same report, with no model, no randomness, and every finding is challengeable.')
    });

    return notes;
  }

  function taskSummary(task, findings) {
    var mine = (findings || []).filter(function (f) { return f.taskId === task.id; });
    var high = mine.filter(function (f) { return f.severity === 'high'; }).length;
    var covered = 0;
    var total = 0;
    (task.stages || []).forEach(function (s) {
      var info = stageInfo(task, s);
      if (!info || s === 'inform') return;
      total += 1;
      var has = (task.nodes || []).some(function (n) {
        return n.stage === s && n.role === 'owner' && trim(n.holder);
      });
      if (has) covered += 1;
    });
    var pending = (task.edges || []).filter(function (e) {
      return e.source === 'inferred' && !e.ignored && e.confirmed === null;
    }).length;

    var depts = {};
    (task.nodes || []).forEach(function (n) {
      if (trim(n.dept)) depts[trim(n.dept)] = true;
    });

    return {
      findings: mine.length,
      high: high,
      nodeCount: (task.nodes || []).length,
      edgeCount: (task.edges || []).length,
      ownerCoverage: total ? covered / total : null,
      covered: covered,
      stageTotal: total,
      pendingConfirmations: pending,
      criticalDays: criticalPath(task).days,
      deptCount: Object.keys(depts).length
    };
  }

  /* ============================================================
   * 十、复盘回放
   * ============================================================ */

  function matchReplay(task, findings) {
    var mine = (findings || []).filter(function (f) { return f.taskId === task.id; });
    var exps = task.replay_expectations || [];
    var hits = [];
    var misses = [];

    exps.forEach(function (exp) {
      var hit = null;
      for (var i = 0; i < mine.length; i++) {
        if (mine[i].type !== exp.type) continue;
        if (exp.stage && mine[i].stage !== exp.stage) continue;
        hit = mine[i];
        break;
      }
      if (hit) hits.push({ expectation: exp, findingId: hit.id, title: hit.title });
      else misses.push({ expectation: exp });
    });

    return {
      expected: exps.length,
      hitCount: hits.length,
      hitRate: exps.length ? hits.length / exps.length : null,
      hits: hits,
      misses: misses
    };
  }

  return {
    VERSION: VERSION,
    SCHEMA_VERSION: SCHEMA_VERSION,
    setLocale: setLocale,
    getLocale: getLocale,

    STAGES: STAGES,
    STAGE_MAP: STAGE_MAP,
    CORE_SEQ: CORE_SEQ,
    ROLES: ROLES,
    ROLE_MAP: ROLE_MAP,
    EDGE_TYPES: EDGE_TYPES,
    EDGE_TYPE_MAP: EDGE_TYPE_MAP,
    GRANULARITIES: GRANULARITIES,
    GRANULARITY_MAP: GRANULARITY_MAP,
    NODE_STATUS: NODE_STATUS,
    STATUS_MAP: STATUS_MAP,
    EDGE_SOURCES: EDGE_SOURCES,
    SOURCE_MAP: SOURCE_MAP,
    AUTHORITY_LEVELS: AUTHORITY_LEVELS,
    AUTHORITY_MAX: AUTHORITY_MAX,
    ROLE_DEFAULT_REQUIRED: ROLE_DEFAULT_REQUIRED,
    DEFAULT_EDGE_DAYS: DEFAULT_EDGE_DAYS,
    RULES: RULES,
    RULE_BY_TYPE: RULE_BY_TYPE,

    uid: uid,
    todayISO: todayISO,
    dateOnly: dateOnly,
    daysBetween: daysBetween,
    addDays: addDays,
    trim: trim,
    num: num,
    stageKey: stageKey,
    roleKey: roleKey,
    edgeTypeKey: edgeTypeKey,
    granularityKey: granularityKey,
    stageOrder: stageOrder,
    stageLabel: stageLabel,
    stageInfo: stageInfo,
    stageLabelIn: stageLabelIn,
    roleLabel: roleLabel,
    edgeTypeLabel: edgeTypeLabel,
    authorityLabel: authorityLabel,
    statusLabel: statusLabel,
    granularityLabel: granularityLabel,
    keyOfHolder: keyOfHolder,
    findRoster: findRoster,
    edgeLabel: edgeLabel,
    edgeLabelIn: edgeLabelIn,
    parsePeople: parsePeople,

    normalizeTask: normalizeTask,
    normalizeStages: normalizeStages,
    normalizeNodes: normalizeNodes,
    normalizeEdges: normalizeEdges,
    newTask: newTask,
    validateTask: validateTask,

    grammarEdges: grammarEdges,
    ensureGrammarEdges: ensureGrammarEdges,
    defaultEdgeDays: defaultEdgeDays,

    criticalPath: criticalPath,
    reachable: reachable,
    edgeActive: edgeActive,

    diagnose: diagnose,
    diagnoseTask: diagnoseTask,
    matchReplay: matchReplay,
    acceptanceStats: acceptanceStats,
    feedbackStats: feedbackStats,
    taskSummary: taskSummary,
    describeCapability: describeCapability
  };
});
