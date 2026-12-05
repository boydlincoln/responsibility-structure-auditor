/*!
 * 责任结构诊断器 · 样例库
 * ---------------------------------------------------------------
 * 1) 通用性验收：五个差异极大的任务走同一套语法（采购设备、版本发版、
 *    招聘岗位、合同用印、线下活动），不允许新增任何结构词表。
 * 2) 复盘回放：三个已完结任务带事后复盘里记录的真实卡点，
 *    用来检验确定性诊断能不能复现人已经总结出来的问题。
 *
 * 日期一律相对“今天”生成，样例永远保持新鲜，时间诊断结果可重复。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./core.js'));
  } else {
    root.ResSamples = factory(root.RespCore);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';

  function setEdgeDays(task, from, to, days) {
    var e = task.edges.filter(function (x) {
      return x.from === from && x.to === to && !x.fallback;
    })[0];
    if (e) e.expected_days = days;
  }

  function buildTask(cfg, edgeDays) {
    var t = C.normalizeTask(cfg);
    // 样例为了方便演示，按责任位补齐授权要求；真实录入时留空即跳过权责诊断
    (t.nodes || []).forEach(function (n) {
      if (n.authority_required === null) {
        n.authority_required = C.ROLE_DEFAULT_REQUIRED[n.role] || 3;
      }
    });
    C.ensureGrammarEdges(t);
    (edgeDays || []).forEach(function (x) { setEdgeDays(t, x[0], x[1], x[2]); });
    return t;
  }

  function buildSamples(today) {
    var base = today || C.todayISO();
    function d(n) { return C.addDays(base, n); }

    /* ------------------------------------------------------------
     * 1. 采购一批研发测试设备（已完结 · 复盘回放）
     * 事后复盘认定：审议无人主责、执行拖了两个月、验收缺终审权。
     * ------------------------------------------------------------ */
    var purchase = buildTask({
      id: 'sample-purchase',
      title: '采购一批研发测试设备',
      domain_tag: '采购',
      status: 'done',
      created_at: d(-125),
      started_at: d(-120),
      deadline: d(-75),
      note: '已完结。事后复盘：技术评估环节没人拍板，到货验收拖了两个月。',
      stages: ['initiate', 'decide', 'execute', 'review', 'accept', 'support', 'inform'],
      roster: [
        { name: '王敏', position: '行政专员', dept: '行政部', authority_held: 3 },
        { name: '赵强', position: '部门负责人', dept: '研发部', authority_held: 4 },
        { name: '刘洋', position: '采购专员', dept: '采购部', authority_held: 3 },
        { name: '陈工', position: '测试架构师', dept: '研发部', authority_held: 3 },
        { name: '周洁', position: '财务经理', dept: '财务部', authority_held: 4 },
        { name: '孙磊', position: '使用部门代表', dept: '测试组', authority_held: 2 }
      ],
      nodes: [
        { id: 'p1', stage: 'initiate', role: 'owner', holder: '王敏', status: 'done', completed_at: d(-118), expected_days: 2 },
        { id: 'p2', stage: 'decide', role: 'owner', holder: '赵强', authority_required: 4, status: 'done', completed_at: d(-116) },
        { id: 'p3', stage: 'execute', role: 'owner', holder: '刘洋', status: 'done', completed_at: d(-60), expected_days: 30, actual_days: 56 },
        { id: 'p4', stage: 'review', role: 'collaborator', holder: '陈工', status: 'done', completed_at: d(-58) },
        { id: 'p5', stage: 'accept', role: 'owner', holder: '王敏', authority_required: 4, status: 'done', completed_at: d(-56) },
        { id: 'p6', stage: 'support', role: 'owner', holder: '周洁', status: 'done', completed_at: d(-119) },
        { id: 'p7', stage: 'inform', role: 'informed', holder: '测试组', granularity: 'department', status: 'done', completed_at: d(-56) }
      ],
      edges: [
        {
          id: 'p-e1', from: 'review', to: 'execute', type: 'decision', source: 'inferred',
          confidence: 0.55, confirmed: true, fallback: true,
          artifact: '技术评估不通过，退回重选', expected_days: 5,
          note: '复盘确认：技术评估确实驳回过一次，但流程里没有这条边。'
        },
        {
          id: 'p-e2', from: 'support', to: 'decide', type: 'resource', source: 'structure',
          confidence: 1, confirmed: true, artifact: '预算额度确认', expected_days: 3
        }
      ],
      replay_expectations: [
        { type: 'dangling_slot', stage: 'review', note: '审议环节没有主责，技术评估意见无人拍板' },
        { type: 'dependency_delay', stage: 'execute', note: '到货验收拖了两个月' },
        { type: 'authority_gap', stage: 'accept', note: '验收由行政经办签，缺终审权' }
      ]
    }, [['decide', 'execute', 5]]);

    /* ------------------------------------------------------------
     * 2. 版本发版（进行中）
     * ------------------------------------------------------------ */
    var release = buildTask({
      id: 'sample-release',
      title: 'v3.2 版本发版',
      domain_tag: '研发',
      status: 'active',
      created_at: d(-12),
      started_at: d(-12),
      deadline: d(10),
      note: '灰度已就绪，等上线决策会。',
      stages: ['initiate', 'decide', 'execute', 'review', 'accept', 'inform'],
      roster: [
        { name: '王敏', position: '发布协调', dept: '项目管理办公室', authority_held: 3 },
        { name: '陈静', position: '研发经理', dept: '研发部', authority_held: 4 },
        { name: '李伟', position: '后端工程师', dept: '研发部', authority_held: 3 },
        { name: '张涛', position: '产品经理', dept: '产品部', authority_held: 3 },
        { name: '周敏', position: '客户成功', dept: '客户成功部', authority_held: 2 }
      ],
      nodes: [
        { id: 'r0', stage: 'initiate', role: 'owner', holder: '王敏', status: 'done', completed_at: d(-11) },
        { id: 'r1', stage: 'decide', role: 'owner', holder: '陈静', authority_required: 4, status: 'in_progress', started_at: d(-10), expected_days: 2 },
        { id: 'r2', stage: 'execute', role: 'owner', holder: '李伟', status: 'not_started', expected_days: 8 },
        { id: 'r3', stage: 'review', role: 'owner', holder: '陈静', authority_required: 4, status: 'not_started' },
        { id: 'r4', stage: 'accept', role: 'owner', holder: '张涛', authority_required: 3, status: 'not_started' },
        { id: 'r5', stage: 'inform', role: 'informed', holder: '周敏', status: 'not_started' }
      ],
      edges: [
        {
          id: 'r-e1', from: 'execute', to: 'accept', type: 'deliver', source: 'inferred',
          confidence: 0.45, confirmed: null,
          artifact: '线上验收可先行，不必等灰度评审签字',
          note: '模型从“灰度已就绪”推断出的并行路径，需要人工确认。'
        }
      ]
    });

    /* ------------------------------------------------------------
     * 3. 招一个后端岗位（进行中）
     * ------------------------------------------------------------ */
    var hiring = buildTask({
      id: 'sample-hiring',
      title: '招一个后端工程师',
      domain_tag: '招聘',
      status: 'active',
      created_at: d(-30),
      started_at: d(-30),
      deadline: d(15),
      note: '编制审批还没走完，简历已经开始收了。',
      stages: ['initiate', 'decide', 'execute', 'review', 'accept', 'inform'],
      roster: [
        { name: '王敏', position: 'HRBP', dept: '人力资源部', authority_held: 3 },
        { name: '赵强', position: '部门负责人', dept: '研发部', authority_held: 4 },
        { name: '陈工', position: '技术面试官', dept: '研发部', authority_held: 3 },
        { name: '孙磊', position: '用人部门代表', dept: '研发部', authority_held: 3 }
      ],
      nodes: [
        { id: 'h1', stage: 'initiate', role: 'owner', holder: '王敏', status: 'in_progress', started_at: d(-30) },
        { id: 'h2', stage: 'decide', role: 'owner', holder: '赵强', authority_required: 5, status: 'not_started' },
        { id: 'h3', stage: 'execute', role: 'owner', holder: '王敏', status: 'in_progress', started_at: d(-25), expected_days: 21 },
        { id: 'h4', stage: 'review', role: 'owner', holder: '陈工', status: 'not_started' },
        { id: 'h5', stage: 'accept', role: 'owner', holder: '赵强', authority_required: 5, status: 'not_started' },
        { id: 'h6', stage: 'inform', role: 'informed', holder: '孙磊', status: 'not_started' }
      ]
    });

    /* ------------------------------------------------------------
     * 4. 一份合同用印（进行中）
     * ------------------------------------------------------------ */
    var contract = buildTask({
      id: 'sample-contract',
      title: '供应商框架合同用印',
      domain_tag: '法务',
      status: 'active',
      created_at: d(-8),
      started_at: d(-8),
      deadline: d(2),
      note: '法务在审条款，预算确认已前置完成。',
      stages: ['initiate', 'decide', 'execute', 'review', 'accept', 'support'],
      roster: [
        { name: '王敏', position: '行政专员', dept: '行政部', authority_held: 3 },
        { name: '赵强', position: '部门负责人', dept: '研发部', authority_held: 4 },
        { name: '周洁', position: '财务经理', dept: '财务部', authority_held: 4 },
        { name: '周敏', position: '法务专员', dept: '法务部', authority_held: 3 }
      ],
      nodes: [
        { id: 'c1', stage: 'initiate', role: 'owner', holder: '王敏', status: 'done', completed_at: d(-7) },
        { id: 'c2', stage: 'decide', role: 'owner', holder: '赵强', authority_required: 5, status: 'not_started' },
        { id: 'c3', stage: 'execute', role: 'owner', holder: '周敏', status: 'in_progress', started_at: d(-6), expected_days: 5 },
        { id: 'c4', stage: 'review', role: 'owner', holder: '周洁', status: 'not_started' },
        { id: 'c5', stage: 'accept', role: 'collaborator', holder: '赵强', status: 'not_started' },
        { id: 'c6', stage: 'support', role: 'owner', holder: '周洁', status: 'not_started' }
      ],
      edges: [
        {
          id: 'c-e1', from: 'support', to: 'decide', type: 'resource', source: 'structure',
          confidence: 1, confirmed: true, artifact: '预算额度确认', expected_days: 2
        }
      ]
    });

    /* ------------------------------------------------------------
     * 5. 一场线下活动（已完结 · 复盘回放）
     * ------------------------------------------------------------ */
    var event = buildTask({
      id: 'sample-event',
      title: '一场 200 人线下技术沙龙',
      domain_tag: '市场',
      status: 'done',
      created_at: d(-80),
      started_at: d(-72),
      deadline: d(-17),
      note: '已完结。复盘：场地资源晚到，执行整体拖了 45 天。',
      stages: ['initiate', 'decide', 'execute', 'review', 'accept', 'support', 'inform'],
      roster: [
        { name: '孙磊', position: '市场经理', dept: '市场部', authority_held: 3 },
        { name: '赵强', position: '部门负责人', dept: '市场部', authority_held: 4 },
        { name: '刘洋', position: '会务供应商', dept: '外部', authority_held: 2 },
        { name: '周洁', position: '财务经理', dept: '财务部', authority_held: 4 },
        { name: '全员', position: '公司全员', dept: '公司', authority_held: 1 }
      ],
      nodes: [
        { id: 'e1', stage: 'initiate', role: 'owner', holder: '孙磊', status: 'done', completed_at: d(-72) },
        { id: 'e2', stage: 'decide', role: 'owner', holder: '赵强', authority_required: 4, status: 'done', completed_at: d(-70) },
        { id: 'e3', stage: 'execute', role: 'owner', holder: '孙磊', status: 'done', completed_at: d(-20), expected_days: 30, actual_days: 50 },
        { id: 'e4', stage: 'review', role: 'collaborator', holder: '周洁', status: 'done', completed_at: d(-18) },
        { id: 'e5', stage: 'accept', role: 'owner', holder: '赵强', authority_required: 4, status: 'done', completed_at: d(-17) },
        { id: 'e6', stage: 'support', role: 'owner', holder: '刘洋', granularity: 'external', authority_held: 2, status: 'done', completed_at: d(-30) },
        { id: 'e7', stage: 'inform', role: 'informed', holder: '全员', granularity: 'department', status: 'done', completed_at: d(-17) }
      ],
      replay_expectations: [
        { type: 'dangling_slot', stage: 'review', note: '复盘前没人发现审议环节没有主责' },
        { type: 'dependency_delay', stage: 'execute', note: '场地资源晚到，执行拖了 45 天' }
      ]
    }, [['decide', 'execute', 5]]);

    /* ------------------------------------------------------------
     * 6. 数据平台迁移（已完结 · 复盘回放）
     * ------------------------------------------------------------ */
    var migration = buildTask({
      id: 'sample-migration',
      title: '数据平台迁移到新机房',
      domain_tag: '基础设施',
      status: 'done',
      created_at: d(-155),
      started_at: d(-150),
      deadline: d(-30),
      note: '已完结。复盘：决策会开完两个月才真正开工，验收签批也越级了。',
      stages: ['initiate', 'decide', 'execute', 'review', 'accept', 'support'],
      roster: [
        { name: '张涛', position: '产品经理', dept: '产品部', authority_held: 3 },
        { name: '赵强', position: '部门负责人', dept: '研发部', authority_held: 4 },
        { name: '李伟', position: '后端工程师', dept: '研发部', authority_held: 3 },
        { name: '陈静', position: '研发经理', dept: '研发部', authority_held: 4 },
        { name: '刘洋', position: '运维工程师', dept: '运维部', authority_held: 3 }
      ],
      nodes: [
        { id: 'm1', stage: 'initiate', role: 'owner', holder: '张涛', status: 'done', completed_at: d(-145) },
        { id: 'm2', stage: 'decide', role: 'owner', holder: '赵强', authority_required: 5, status: 'done', completed_at: d(-143) },
        { id: 'm3', stage: 'execute', role: 'owner', holder: '李伟', status: 'done', completed_at: d(-27), expected_days: 90, actual_days: 116 },
        { id: 'm4', stage: 'review', role: 'owner', holder: '陈静', status: 'done', completed_at: d(-25) },
        { id: 'm5', stage: 'accept', role: 'owner', holder: '张涛', authority_required: 4, status: 'done', completed_at: d(-24) },
        { id: 'm6', stage: 'support', role: 'owner', holder: '刘洋', status: 'done', completed_at: d(-140) }
      ],
      edges: [
        {
          id: 'm-e1', from: 'review', to: 'accept', type: 'decision', source: 'grammar',
          confidence: 1, confirmed: true, ignored: true, expected_days: 2,
          note: '复盘发现：评审与验收之间没有真正的依赖，验收签字是上线后补的。'
        }
      ],
      replay_expectations: [
        { type: 'authority_gap', stage: 'decide', note: '决策需要终审权，但实际由部门负责人代签' },
        { type: 'dependency_delay', stage: 'execute', note: '决策通过后两个月才真正开工' },
        { type: 'broken_chain', stage: 'accept', note: '评审通过后直接上线，验收与评审断链' }
      ]
    }, [['decide', 'execute', 60]]);

    /* ------------------------------------------------------------
     * 7. 跨部门数据接入评审（进行中 · 多层多岗位）
     * 用来演示一个环节里同时有主责、审批、协同、知会多个岗位时，
     * 纵向树如何换行排布，以及主干如何始终对齐主责。
     * ------------------------------------------------------------ */
    var multiRole = buildTask({
      id: 'sample-multirole',
      title: '跨部门数据接入评审',
      domain_tag: '数据治理',
      status: 'active',
      created_at: d(-18),
      started_at: d(-18),
      deadline: d(12),
      note: '决策会签同时涉及业务、财务、安全、法务四个岗位，用来观察一层多岗位的排布。',
      stages: ['initiate', 'decide', 'execute', 'review', 'accept', 'support', 'inform'],
      roster: [
        { name: '王敏', position: 'PMO', dept: '项目管理办公室', authority_held: 3 },
        { name: '张涛', position: '产品经理', dept: '产品部', authority_held: 3 },
        { name: '赵强', position: '研发负责人', dept: '研发部', authority_held: 4 },
        { name: '周洁', position: '财务经理', dept: '财务部', authority_held: 4 },
        { name: '陈静', position: '安全负责人', dept: '安全部', authority_held: 4 },
        { name: '李伟', position: '后端工程师', dept: '研发部', authority_held: 3 },
        { name: '周敏', position: '法务专员', dept: '法务部', authority_held: 3 },
        { name: '孙磊', position: '数据工程师', dept: '数据部', authority_held: 3 },
        { name: '刘洋', position: '运维工程师', dept: '运维部', authority_held: 3 }
      ],
      nodes: [
        { id: 'mr1', stage: 'initiate', role: 'owner', holder: '王敏', status: 'done', completed_at: d(-17) },
        { id: 'mr2', stage: 'initiate', role: 'collaborator', holder: '张涛', status: 'done', completed_at: d(-17) },
        { id: 'mr3', stage: 'decide', role: 'owner', holder: '赵强', authority_required: 4, status: 'in_progress', started_at: d(-16), expected_days: 3 },
        { id: 'mr4', stage: 'decide', role: 'approver', holder: '周洁', authority_required: 4, status: 'not_started' },
        { id: 'mr5', stage: 'decide', role: 'approver', holder: '陈静', authority_required: 4, status: 'not_started' },
        { id: 'mr6', stage: 'decide', role: 'approver', holder: '周敏', authority_required: 4, status: 'not_started' },
        { id: 'mr7', stage: 'execute', role: 'owner', holder: '李伟', status: 'in_progress', started_at: d(-14), expected_days: 10 },
        { id: 'mr8', stage: 'execute', role: 'collaborator', holder: '孙磊', status: 'in_progress' },
        { id: 'mr9', stage: 'execute', role: 'collaborator', holder: '周敏', status: 'not_started' },
        { id: 'mr10', stage: 'review', role: 'owner', holder: '陈静', authority_required: 4, status: 'not_started' },
        { id: 'mr11', stage: 'review', role: 'approver', holder: '周洁', authority_required: 4, status: 'not_started' },
        { id: 'mr12', stage: 'accept', role: 'owner', holder: '赵强', authority_required: 4, status: 'not_started' },
        { id: 'mr13', stage: 'accept', role: 'collaborator', holder: '张涛', status: 'not_started' },
        { id: 'mr14', stage: 'support', role: 'owner', holder: '刘洋', status: 'not_started' },
        { id: 'mr15', stage: 'inform', role: 'informed', holder: '张涛', status: 'not_started' }
      ],
      edges: [
        {
          id: 'mr-e1', from: 'review', to: 'decide', type: 'decision', source: 'inferred',
          confidence: 0.5, confirmed: null, fallback: true,
          artifact: '安全评审不通过，退回重新决策'
        }
      ]
    });

    var tasks = [purchase, release, hiring, contract, event, migration, multiRole];

    return {
      generated_at: base,
      tasks: tasks,
      acceptanceIds: ['sample-purchase', 'sample-release', 'sample-hiring', 'sample-contract', 'sample-event'],
      replayIds: ['sample-purchase', 'sample-event', 'sample-migration'],
      labels: {
        'sample-purchase': '采购设备（复盘）',
        'sample-release': '版本发版',
        'sample-hiring': '招聘岗位',
        'sample-contract': '合同用印',
        'sample-event': '线下活动（复盘）',
        'sample-migration': '数据迁移（复盘）',
        'sample-multirole': '数据接入评审（多岗位）'
      }
    };
  }

  /**
   * 通用性验收（可证伪）：
   * 五个差异极大的任务都能在既有词表内完整表达，且没有引入任何新结构词表。
   */
  function acceptanceCheck(tasks, ids, options) {
    var opts = options || {};
    var today = opts.today || C.todayISO();
    var targetIds = ids || tasks.map(function (t) { return t.id; });
    var items = [];
    var allNewTerms = [];

    targetIds.forEach(function (id) {
      var t = tasks.filter(function (x) { return x.id === id; })[0];
      if (!t) {
        items.push({ taskId: id, title: '(缺失)', ok: false, errors: ['任务不存在'], newTerms: [] });
        return;
      }
      var v = C.validateTask(t);
      var errors = v.errors.map(function (e) { return e.message; });
      var newTerms = [];

      (t.stages || []).forEach(function (s) {
        if (!C.stageInfo(t, s)) newTerms.push({ field: '环节', value: s });
      });
      (t.nodes || []).forEach(function (n) {
        if (!C.stageInfo(t, n.stage)) newTerms.push({ field: '环节', value: n.stage });
        if (!C.ROLE_MAP[n.role]) newTerms.push({ field: '责任位', value: n.role });
        if (!C.GRANULARITY_MAP[n.granularity]) newTerms.push({ field: '责任主体粒度', value: n.granularity });
      });
      (t.edges || []).forEach(function (e) {
        if (!C.EDGE_TYPE_MAP[e.type]) newTerms.push({ field: '依赖边类型', value: e.type });
      });
      allNewTerms = allNewTerms.concat(newTerms.map(function (x) {
        return { task: t.title, field: x.field, value: x.value };
      }));

      var missing = C.STAGES.filter(function (s) { return t.stages.indexOf(s.key) < 0; })
        .map(function (s) { return s.label; });

      var diag = null;
      try {
        diag = C.diagnose([t], { today: today });
      } catch (e) {
        errors.push('诊断执行失败：' + (e && e.message ? e.message : e));
      }

      items.push({
        taskId: t.id,
        title: t.title,
        domain: t.domain_tag,
        ok: errors.length === 0 && newTerms.length === 0,
        errors: errors,
        newTerms: newTerms,
        stageCount: t.stages.length,
        missingStages: missing,
        hasEmptyStage: missing.length > 0,
        findingCount: diag ? diag.findings.length : 0,
        criticalDays: C.criticalPath(t).days
      });
    });

    return {
      passed: items.length > 0 && items.every(function (i) { return i.ok; }) && allNewTerms.length === 0,
      items: items,
      newTerms: allNewTerms,
      vocabulary: {
        stages: C.STAGES.map(function (s) { return s.label; }),
        roles: C.ROLES.map(function (r) { return r.label; }),
        edgeTypes: C.EDGE_TYPES.map(function (e) { return e.label; }),
        granularities: C.GRANULARITIES.map(function (g) { return g.label; })
      }
    };
  }

  function replayCheck(tasks, ids, findings, options) {
    var opts = options || {};
    var today = opts.today || C.todayISO();
    var targetIds = ids || tasks.map(function (t) { return t.id; });
    var diag = findings ? { findings: findings } : C.diagnose(tasks, { today: today });
    var items = [];
    var totalExpected = 0;
    var totalHits = 0;

    targetIds.forEach(function (id) {
      var t = tasks.filter(function (x) { return x.id === id; })[0];
      if (!t) return;
      var r = C.matchReplay(t, diag.findings);
      totalExpected += r.expected;
      totalHits += r.hitCount;
      items.push({
        taskId: t.id,
        title: t.title,
        expected: r.expected,
        hitCount: r.hitCount,
        hitRate: r.hitRate,
        hits: r.hits,
        misses: r.misses
      });
    });

    return {
      items: items,
      totalExpected: totalExpected,
      totalHits: totalHits,
      hitRate: totalExpected ? totalHits / totalExpected : null
    };
  }

  return {
    buildSamples: buildSamples,
    acceptanceCheck: acceptanceCheck,
    replayCheck: replayCheck
  };
});
