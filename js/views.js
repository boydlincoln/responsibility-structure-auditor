/*!
 * 责任结构诊断器 · 视图层
 * 所有视图返回 HTML 字符串；事件由 app.js 用 data-action 统一委托。
 * 规则：任何来自用户的数据都必须经过 esc()。
 */
(function (root) {
  'use strict';

  var C = root.RespCore;
  var I = root.ResI18n;
  function L(zh, en) {
    return I ? I.t(zh, en) : zh;
  }

  /* ------------------------------------------------------------------ */
  /* 工具                                                                */
  /* ------------------------------------------------------------------ */

  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pct(v) {
    return v === null || v === undefined ? '—' : Math.round(v * 100) + '%';
  }

  function sevLabel(s) {
    return L({ high: '高', medium: '中', low: '低' }[s] || s,
      { high: 'High', medium: 'Medium', low: 'Low' }[s] || s);
  }

  function timingLabel(t) {
    return L({
      current: '当前卡点',
      historical: '历史滞延（复盘证据）',
      structural: '结构缺陷 · 与时间无关'
    }[t] || t, {
      current: 'Current blocker',
      historical: 'Historical delay (retrospective)',
      structural: 'Structural defect · time-independent'
    }[t] || t);
  }

  function statusBadge(task) {
    return task.status === 'done'
      ? '<span class="badge badge-done">' + L('已完结', 'Completed') + '</span>'
      : '<span class="badge badge-active">' + L('进行中', 'Active') + '</span>';
  }

  function dueText(task) {
    if (!task.deadline) return '';
    var d = C.daysBetween(C.todayISO(), task.deadline);
    var suffix = '';
    if (d !== null) {
      if (d < 0) suffix = L('（已逾期 ' + Math.abs(d) + ' 天）', ' (' + Math.abs(d) + ' days overdue)');
      else if (d === 0) suffix = L('（今天）', ' (today)');
      else suffix = L('（' + d + ' 天后）', ' (in ' + d + ' days)');
    }
    return L('截止 ' + task.deadline + suffix, 'Due ' + task.deadline + suffix);
  }

  function typeTag(type) {
    return '<span class="type-tag type-' + esc(type) + '">' + esc(C.RULE_BY_TYPE[type] ? C.RULE_BY_TYPE[type].label : type) + '</span>';
  }

  function sourceLabel(src) {
    return { grammar: '语法默认', structure: '结构', inferred: '推断' }[src] || src;
  }

  function emptyState(title, desc, actionsHtml) {
    return '<div class="empty-state">' +
      '<div class="empty-mark" aria-hidden="true">⌗</div>' +
      '<h3>' + esc(title) + '</h3>' +
      '<p>' + esc(desc) + '</p>' +
      (actionsHtml || '') +
      '</div>';
  }

  function taskActions() {
    return '<div class="head-actions">' +
      '<button class="btn btn-ghost" data-action="duplicate-task" type="button">' + L('复制结构', 'Duplicate') + '</button>' +
      '<button class="btn btn-ghost" data-action="edit-task" type="button">' + L('编辑任务', 'Edit task') + '</button>' +
      '<button class="btn btn-soft" data-action="add-node" type="button">＋ ' + L('添加责任位', 'Add role') + '</button>' +
      '</div>';
  }

  function head(task, eyebrow) {
    if (!task) return '';
    var depts = {};
    (task.nodes || []).forEach(function (n) { if (n.dept) depts[n.dept] = true; });
    var deptCount = Object.keys(depts).length;
    return '<div class="view-head">' +
      '<div class="head-main">' +
      '<div class="eyebrow">' + esc(eyebrow || '') + '</div>' +
      '<div class="head-title-row"><h2>' + esc(task.title) + '</h2>' + statusBadge(task) + '</div>' +
      '<div class="head-meta">' +
      '<span>' + esc(task.domain_tag) + '</span>' +
      (deptCount ? '<span class="dot"></span><span>' + L('跨 ' + deptCount + ' 个部门', deptCount + ' departments') + '</span>' : '') +
      (task.deadline ? '<span class="dot"></span><span>' + esc(dueText(task)) + '</span>' : '') +
      (task.note ? '<span class="dot"></span><span class="head-note" title="' + esc(task.note) + '">' + esc(task.note) + '</span>' : '') +
      '</div>' +
      '</div>' + taskActions() +
      '</div>';
  }

  function statStrip(task, summary, findings) {
    if (!task) return '';
    var high = (findings || []).filter(function (f) {
      return f.taskId === task.id && f.severity === 'high';
    }).length;
    var total = (findings || []).filter(function (f) { return f.taskId === task.id; }).length;
    return '<div class="stat-strip">' +
      '<div class="stat"><div class="stat-num">' + summary.nodeCount + '</div><div class="stat-label">' + L('责任位', 'Roles') + '</div></div>' +
      '<div class="stat"><div class="stat-num">' + summary.edgeCount + '</div><div class="stat-label">' + L('依赖边', 'Edges') + '</div></div>' +
      '<div class="stat"><div class="stat-num">' + pct(summary.ownerCoverage) + '</div><div class="stat-label">' + L('主责覆盖 ' + summary.covered + '/' + summary.stageTotal, 'Owner coverage ' + summary.covered + '/' + summary.stageTotal) + '</div></div>' +
      '<div class="stat"><div class="stat-num">' + total + '</div><div class="stat-label">' + L('诊断卡点 · 高 ' + high, 'Findings · ' + high + ' high') + '</div></div>' +
      '<div class="stat"><div class="stat-num">' + summary.criticalDays + '<small>' + L(' 天', ' d') + '</small></div><div class="stat-label">' + L('关键路径', 'Critical path') + '</div></div>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* 任务列表                                                            */
  /* ------------------------------------------------------------------ */

  function taskList(tasks, findings, selectedId, ui) {
    var q = C.trim(ui.search).toLowerCase();
    var filter = ui.filter || 'all';
    var list = (tasks || []).filter(function (t) {
      if (filter !== 'all' && t.status !== filter) return false;
      if (!q) return true;
      return (t.title + ' ' + t.domain_tag).toLowerCase().indexOf(q) >= 0;
    });

    if (!list.length) {
      return '<div class="task-empty">' +
        (tasks.length
          ? L('没有匹配的任务', 'No matching tasks')
          : L('还没有任务。<br>点“载入示例”看看它如何诊断。', 'No tasks yet.<br>Click "Load samples" to see how it diagnoses.')) +
        '</div>';
    }

    return list.map(function (t) {
      var s = C.taskSummary(t, findings);
      var active = t.id === selectedId ? ' is-active' : '';
      return '<button class="task-item' + active + '" data-action="select-task" data-id="' + esc(t.id) + '" type="button">' +
        '<span class="task-item-top">' +
        '<span class="task-item-title">' + esc(t.title) + '</span>' +
        '<span class="task-item-state ' + (t.status === 'done' ? 'is-done' : 'is-active') + '">' +
        L(t.status === 'done' ? '完结' : '进行', t.status === 'done' ? 'Done' : 'Active') + '</span>' +
        '</span>' +
        '<span class="task-item-sub">' + esc(t.domain_tag) + ' · ' + L(s.nodeCount + ' 个责任位', s.nodeCount + ' roles') + '</span>' +
        '<span class="task-item-meta">' +
        (s.high ? '<span class="mini high">' + L(s.high + ' 高', s.high + ' high') + '</span>' : '') +
        (s.findings ? '<span class="mini">' + L(s.findings + ' 卡点', s.findings + ' findings') + '</span>' : '<span class="mini ok">' + L('无卡点', 'No findings') + '</span>') +
        (s.pendingConfirmations ? '<span class="mini pending">' + L(s.pendingConfirmations + ' 待确认', s.pendingConfirmations + ' pending') + '</span>' : '') +
        '</span>' +
        '</button>';
    }).join('');
  }

  /* ------------------------------------------------------------------ */
  /* 结构图                                                              */
  /* ------------------------------------------------------------------ */

  function edgeItem(task, e) {
    var state = 'confirmed';
    var stateLabel = '已确认';
    if (e.ignored) { state = 'ignored'; stateLabel = '已忽略'; }
    else if (e.confirmed === false) { state = 'rejected'; stateLabel = '已否决'; }
    else if (e.source === 'inferred' && e.confirmed === null) { state = 'pending'; stateLabel = '待确认'; }

    var actions = '';
    if (e.source === 'inferred') {
      if (e.confirmed === null) {
        actions += '<button class="mini-btn ok" data-action="confirm-edge" data-id="' + esc(e.id) + '" data-value="true" type="button">确认</button>';
        actions += '<button class="mini-btn danger" data-action="confirm-edge" data-id="' + esc(e.id) + '" data-value="false" type="button">否决</button>';
      } else {
        actions += '<button class="mini-btn" data-action="confirm-edge" data-id="' + esc(e.id) + '" data-value="null" type="button">重置待确认</button>';
      }
    }
    if (!e.ignored && e.confirmed !== false) {
      actions += '<button class="mini-btn" data-action="ignore-edge" data-id="' + esc(e.id) + '" data-value="true" type="button">忽略</button>';
    } else {
      actions += '<button class="mini-btn" data-action="ignore-edge" data-id="' + esc(e.id) + '" data-value="false" type="button">恢复</button>';
    }
    if (e.source !== 'grammar') {
      actions += '<button class="mini-btn danger" data-action="delete-edge" data-id="' + esc(e.id) + '" type="button">删除</button>';
    }

    return '<div class="edge-item state-' + state + '" data-edge-id="' + esc(e.id) + '">' +
      '<div class="edge-line">' +
      '<span class="edge-route">' + esc(C.stageLabelIn(task, e.from)) +
      '<span class="edge-arrow' + (e.fallback ? ' is-fallback' : '') + '">' + (e.fallback ? '↩' : '→') + '</span>' +
      esc(C.stageLabelIn(task, e.to)) + '</span>' +
      '<span class="edge-type type-' + esc(e.type) + '">' + esc(C.edgeTypeLabel(e.type)) + '</span>' +
      '</div>' +
      '<div class="edge-meta">' +
      '<span class="src src-' + esc(e.source) + '">' + esc(sourceLabel(e.source)) + '</span>' +
      (e.source === 'inferred' ? '<span>置信度 ' + Math.round((e.confidence || 0) * 100) + '%</span>' : '') +
      (e.expected_days !== null ? '<span>承诺 ' + e.expected_days + ' 天</span>' : '') +
      (e.fallback ? '<span class="fb">回退边</span>' : '') +
      '<span class="edge-state state-' + state + '">' + stateLabel + '</span>' +
      '</div>' +
      (e.artifact ? '<div class="edge-artifact">' + esc(e.artifact) + '</div>' : '') +
      (e.note ? '<div class="edge-note">' + esc(e.note) + '</div>' : '') +
      '<div class="edge-actions">' + actions + '</div>' +
      '</div>';
  }

  function structure(task, findings, ui) {
    if (!task) return emptyState('没有选中的任务', '从左侧选择一个任务，或载入示例。');

    var summary = C.taskSummary(task, findings);
    var edges = (task.edges || []).slice().sort(function (a, b) {
      var d = C.stageOrder(a.from) - C.stageOrder(b.from);
      if (d !== 0) return d;
      return C.stageOrder(a.to) - C.stageOrder(b.to);
    });
    var visible = edges.filter(function (e) {
      if (ui.showIgnored) return true;
      return C.edgeActive(e);
    });
    var pending = edges.filter(function (e) {
      return e.source === 'inferred' && e.confirmed === null && !e.ignored;
    }).length;

    return head(task, L('单任务结构 · 按责任位', 'Single task · by role')) +
      statStrip(task, summary, findings) +
      '<div class="structure-grid">' +
      '<div class="panel dag-panel">' +
      '<div class="panel-head">' +
      '<div class="panel-title"><h3>' + L('责任结构', 'Responsibility structure') + '</h3>' +
      '<span class="panel-sub">' + L('环节自上而下；责任位在每层内；右侧通道是回退与旁路依赖', 'Stages top-down; roles inside each stage; left/right lanes carry fallback and bypass edges') + '</span></div>' +
      '<div class="panel-tools">' +
      '<button class="btn btn-ghost btn-sm" data-action="toggle-zen" type="button">' +
      L(ui.zen ? '退出专注' : '⛶ 专注', ui.zen ? 'Exit focus' : '⛶ Focus') + '</button>' +
      '<div class="zoom-ctl" role="group" aria-label="' + L('结构图缩放', 'Zoom') + '">' +
      '<button type="button" data-action="zoom-out" aria-label="' + L('缩小', 'Zoom out') + '">−</button>' +
      '<span class="zoom-val">' + Math.round((ui.dagZoom || 1) * 100) + '%</span>' +
      '<button type="button" data-action="zoom-in" aria-label="' + L('放大', 'Zoom in') + '">＋</button>' +
      '<button type="button" class="zoom-fit" data-action="zoom-fit">' + L('适应', 'Fit') + '</button>' +
      '</div>' +
      '<label class="check"><input type="checkbox" data-action="toggle-ignored"' + (ui.showIgnored ? ' checked' : '') + '> ' + L('显示已忽略/已否决', 'Show ignored/rejected') + '</label>' +
      '<button class="btn btn-ghost btn-sm" data-action="sync-grammar" type="button">' + L('补齐默认依赖边', 'Sync default edges') + '</button>' +
      '</div></div>' +
      '<div class="dag-legend">' +
      '<span class="legend-item"><i class="lg lg-owner"></i>' + L('主责', 'Owner') + '</span>' +
      '<span class="legend-item"><i class="lg lg-approver"></i>' + L('审批', 'Approver') + '</span>' +
      '<span class="legend-item"><i class="lg lg-collaborator"></i>' + L('协同', 'Collaborator') + '</span>' +
      '<span class="legend-item"><i class="lg lg-informed"></i>' + L('知会', 'Informed') + '</span>' +
      '<span class="legend-item"><i class="lg lg-support"></i>' + L('支撑', 'Support') + '</span>' +
      '<span class="legend-sep"></span>' +
      '<span class="legend-item"><i class="lg-line deliver"></i>' + L('交付', 'Deliver') + '</span>' +
      '<span class="legend-item"><i class="lg-line decision"></i>' + L('决策', 'Decision') + '</span>' +
      '<span class="legend-item"><i class="lg-line info"></i>' + L('信息', 'Info') + '</span>' +
      '<span class="legend-item"><i class="lg-line resource"></i>' + L('资源', 'Resource') + '</span>' +
      '<span class="legend-item"><i class="lg-line fallback"></i>' + L('回退', 'Fallback') + '</span>' +
      '<span class="legend-hint">' + L('滚轮缩放 · 拖动平移', 'Wheel to zoom · drag to pan') + '</span>' +
      '</div>' +
      '<div class="dag-scroll"><div class="dag-canvas" id="dag-canvas"></div></div>' +
      '</div>' +

      '<aside class="panel edge-panel">' +
      '<div class="panel-head"><div class="panel-title"><h3>' + L('依赖边', 'Dependencies') + '</h3>' +
      '<span class="panel-sub">' + L(visible.length + ' 条' + (pending ? ' · ' + pending + ' 条待确认' : ''),
        visible.length + ' edge(s)' + (pending ? ' · ' + pending + ' pending' : '')) + '</span></div>' +
      '<button class="btn btn-soft btn-sm" data-action="add-edge" type="button">＋ ' + L('添加', 'Add') + '</button></div>' +
      '<div class="edge-list">' +
      (visible.length ? visible.map(function (e) { return edgeItem(task, e); }).join('') : '<div class="panel-empty">' + L('还没有依赖边。点“补齐默认依赖边”按语法生成。', 'No edges yet. Click "Sync default edges" to generate them from the grammar.') + '</div>') +
      '</div>' +
      '<div class="edge-hint">' + L('推断边被确认或否决后，图上会立刻按新结构重新诊断。每次点击都是你的评估标签。', 'Confirming or rejecting an inferred edge re-diagnoses the structure immediately. Every click is an evaluation label.') + '</div>' +
      '</aside>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* 责任表                                                              */
  /* ------------------------------------------------------------------ */

  function authSelect(nodeId, field, value) {
    var opts = ['<option value="">未定</option>'];
    C.AUTHORITY_LEVELS.forEach(function (a) {
      opts.push('<option value="' + a.level + '"' + (value === a.level ? ' selected' : '') + '>' +
        a.level + ' · ' + a.label + '</option>');
    });
    return '<select class="cell-select" data-node-id="' + esc(nodeId) + '" data-field="' + field + '">' +
      opts.join('') + '</select>';
  }

  function roleSelect(nodeId, value) {
    return '<select class="cell-select" data-node-id="' + esc(nodeId) + '" data-field="role">' +
      C.ROLES.map(function (r) {
        return '<option value="' + r.key + '"' + (value === r.key ? ' selected' : '') + '>' + r.label + '</option>';
      }).join('') + '</select>';
  }

  function granularitySelect(nodeId, value) {
    return '<select class="cell-select" data-node-id="' + esc(nodeId) + '" data-field="granularity">' +
      C.GRANULARITIES.map(function (g) {
        return '<option value="' + g.key + '"' + (value === g.key ? ' selected' : '') + '>' + g.label + '</option>';
      }).join('') + '</select>';
  }

  function statusSelect(nodeId, value) {
    return '<select class="cell-select" data-node-id="' + esc(nodeId) + '" data-field="status">' +
      C.NODE_STATUS.map(function (s) {
        return '<option value="' + s.key + '"' + (value === s.key ? ' selected' : '') + '>' + s.label + '</option>';
      }).join('') + '</select>';
  }

  function nodeRows(task, stage) {
    var nodes = (task.nodes || []).filter(function (n) { return n.stage === stage; });
    nodes.sort(function (a, b) {
      var ra = C.ROLE_MAP[a.role] ? C.ROLE_MAP[a.role].order : 9;
      var rb = C.ROLE_MAP[b.role] ? C.ROLE_MAP[b.role].order : 9;
      return ra - rb;
    });

    if (!nodes.length) {
      return '<div class="stage-empty">' +
        '<span>' + L('这个环节目前没有责任主体。空位会被诊断成“悬空边”，不需要为了好看硬填。', 'No responsible subject in this stage. An empty slot is diagnosed as a dangling edge; do not fill it just to look complete.') + '</span>' +
        '<button class="btn btn-soft btn-sm" data-action="add-node" data-stage="' + esc(stage) + '" type="button">＋ ' + L('指派主责', 'Assign owner') + '</button>' +
        '</div>';
    }

    return '<div class="table-scroll"><table class="role-table"><thead><tr>' +
      '<th>' + L('责任位', 'Role') + '</th><th>' + L('责任主体', 'Subject') + '</th><th>' + L('粒度', 'Granularity') + '</th><th>' + L('权责（需/持）', 'Authority (req/held)') + '</th>' +
      '<th>' + L('承诺 / 实际（天）', 'Committed / actual (days)') + '</th><th>' + L('状态', 'Status') + '</th><th></th>' +
      '</tr></thead><tbody>' +
      nodes.map(function (n) {
        var gap = n.authority_required !== null && n.authority_held !== null &&
          n.authority_required > n.authority_held;
        return '<tr' + (gap ? ' class="is-gap"' : '') + '>' +
          '<td>' + roleSelect(n.id, n.role) + '</td>' +
          '<td class="cell-holder"><input class="cell-input" data-node-id="' + esc(n.id) + '" data-field="holder" ' +
          'value="' + esc(n.holder) + '" placeholder="未指派" list="roster-names" autocomplete="off">' +
          (n.dept ? '<span class="cell-dept">' + esc(n.dept) + '</span>' : '') +
          (gap ? '<span class="gap-flag" title="要求授权高于实际授权">有责无权</span>' : '') +
          '</td>' +
          '<td>' + granularitySelect(n.id, n.granularity) + '</td>' +
          '<td class="cell-auth">' + authSelect(n.id, 'authority_required', n.authority_required) +
          '<span class="slash">/</span>' + authSelect(n.id, 'authority_held', n.authority_held) + '</td>' +
          '<td class="cell-days">' +
          '<input class="cell-number" type="number" min="0" step="0.5" data-node-id="' + esc(n.id) + '" data-field="expected_days" value="' + (n.expected_days === null ? '' : n.expected_days) + '" placeholder="—">' +
          '<span class="slash">/</span>' +
          '<input class="cell-number" type="number" min="0" step="0.5" data-node-id="' + esc(n.id) + '" data-field="actual_days" value="' + (n.actual_days === null ? '' : n.actual_days) + '" placeholder="—">' +
          '</td>' +
          '<td>' + statusSelect(n.id, n.status) + '</td>' +
          '<td class="cell-actions"><button class="mini-btn danger" data-action="delete-node" data-id="' + esc(n.id) + '" type="button">删除</button></td>' +
          '</tr>';
      }).join('') +
      '</tbody></table></div>';
  }

  function roles(task) {
    if (!task) return emptyState('没有选中的任务', '从左侧选择一个任务，或载入示例。');

    var missing = C.STAGES.filter(function (s) {
      return task.stages.indexOf(s.key) < 0;
    });

    var groups = task.stages.map(function (stage, i) {
      var stageMeta = C.stageInfo(task, stage) || { label: stage, hint: '', core: true };
      var nodes = (task.nodes || []).filter(function (n) { return n.stage === stage; });
      var owners = nodes.filter(function (n) { return n.role === 'owner' && C.trim(n.holder); });
      var warn = stage !== 'inform' && !owners.length;
      return '<section class="stage-group' + (warn ? ' has-warning' : '') + '">' +
        '<header class="stage-group-head">' +
        '<div class="stage-title">' +
        '<span class="stage-index">' + String(i + 1).padStart(2, '0') + '</span>' +
        '<h4>' + esc(stageMeta.label) + '</h4>' +
        '<span class="stage-hint">' + esc(stageMeta.hint || '') + '</span>' +
        (warn ? '<span class="warn-tag">缺主责</span>' : '') +
        (!stageMeta.core ? '<span class="stage-tag">旁路</span>' : '') +
        (stageMeta.custom ? '<span class="stage-tag custom">自定义</span>' : '') +
        '</div>' +
        '<div class="stage-actions">' +
        '<span class="badge">' + nodes.length + ' 个责任位</span>' +
        '<button class="btn btn-ghost btn-sm" data-action="add-node" data-stage="' + esc(stage) + '" type="button">＋ 添加</button>' +
        '</div></header>' +
        nodeRows(task, stage) +
        '</section>';
    }).join('');

    return head(task, L('责任位实例化 · 空位合法', 'Roles · empty slots are legitimate')) +
      '<div class="panel">' +
      '<div class="panel-head"><div class="panel-title"><h3>' + L('责任位', 'Roles') + '</h3>' +
      '<span class="panel-sub">' + L('按环节分组；修改会即时保存并重新诊断', 'Grouped by stage; edits save and re-diagnose immediately') + '</span></div>' +
      '<div class="panel-tools"><button class="btn btn-soft btn-sm" data-action="edit-roster" type="button">' + L('编辑人员名单', 'Edit roster') + '</button></div></div>' +
      '<div class="roster-strip">' +
      (task.roster.length
        ? L('人员名单：', 'Roster: ') + task.roster.map(function (p) {
          return '<span class="person-chip" title="' + esc((p.position || '') + (p.dept ? ' · ' + p.dept : '')) + '">' +
            esc(p.name) + (p.authority_held !== null ? '<em>' + L('权', 'A') + p.authority_held + '</em>' : '') + '</span>';
        }).join('')
        : '<span class="muted">' + L('还没有人员名单，可以直接在责任主体里输入名字。', 'No roster yet; type names directly into the subject field.') + '</span>') +
      '</div>' +
      '<datalist id="roster-names">' +
      task.roster.map(function (p) { return '<option value="' + esc(p.name) + '"></option>'; }).join('') +
      '</datalist>' +
      '<div class="stage-groups">' + groups + '</div>' +
      '<div class="panel-foot">' +
      L('未纳入的环节：', 'Stages not included: ') + (missing.length ? missing.map(function (s) { return esc(L(s.label, s.labelEn)); }).join('、') : L('无', 'none')) +
      '<span class="muted"> · ' + L('允许缺失，系统不会自动补全。', 'Can be absent; the system will not fill them in.') + '</span>' +
      '</div></div>';
  }

  /* ------------------------------------------------------------------ */
  /* 诊断报告                                                            */
  /* ------------------------------------------------------------------ */

  function findingCard(f, feedback, index) {
    var fb = feedback[f.id];
    var handled = fb === 'agree' || fb === 'disagree';
    var refs = [];
    if (f.stage) refs.push(L('环节：' + f.stageLabel, 'Stage: ' + f.stageLabel));
    if (f.refs && f.refs.holders && f.refs.holders.length) refs.push(L('责任主体：' + f.refs.holders.join('、'), 'Subject: ' + f.refs.holders.join(', ')));
    if (f.refs && f.refs.nodeIds && f.refs.nodeIds.length) refs.push(L('责任位 ' + f.refs.nodeIds.length + ' 个', f.refs.nodeIds.length + ' role node(s)'));
    if (f.refs && f.refs.edgeIds && f.refs.edgeIds.length) refs.push(L('依赖边 ' + f.refs.edgeIds.length + ' 条', f.refs.edgeIds.length + ' edge(s)'));

    return '<article class="finding sev-' + esc(f.severity) + (handled ? ' is-handled' : '') + '" data-finding-id="' + esc(f.id) + '">' +
      '<div class="finding-head">' +
      '<span class="finding-rank">' + String(index + 1).padStart(2, '0') + '</span>' +
      '<span class="rule-badge">' + esc(f.rule) + '</span>' +
      '<h3>' + esc(f.title) + '</h3>' +
      '<span class="sev-chip sev-' + esc(f.severity) + '">' + sevLabel(f.severity) + '</span>' +
      '</div>' +
      '<div class="finding-context">' +
      '<span class="task-ref">' + esc(f.taskTitle) + '</span>' +
      '<span class="dot"></span><span>' + esc(f.typeLabel) + '</span>' +
      (f.stageLabel ? '<span class="dot"></span><span>' + esc(f.stageLabel) + '</span>' : '') +
      '<span class="dot"></span><span class="timing timing-' + esc(f.timing) + '">' + timingLabel(f.timing) + '</span>' +
      '</div>' +
      '<ul class="evidence">' +
      f.evidence.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') +
      '</ul>' +
      (f.suggestion ? '<div class="suggestion"><span class="suggestion-label">' + L('建议', 'Suggestion') + '</span>' + esc(f.suggestion) + '</div>' : '') +
      '<div class="finding-foot">' +
      '<span class="refs">' + esc(refs.join(' · ')) + '</span>' +
      '<div class="finding-actions">' +
      '<button class="mini-btn" data-action="locate-finding" data-id="' + esc(f.id) + '" type="button">' + L('在结构图定位', 'Locate') + '</button>' +
      '<button class="mini-btn' + (fb === 'agree' ? ' is-on' : '') + '" data-action="rate-finding" data-id="' + esc(f.id) + '" data-value="agree" type="button">' + L('认可', 'Agree') + '</button>' +
      '<button class="mini-btn' + (fb === 'disagree' ? ' is-on danger' : '') + '" data-action="rate-finding" data-id="' + esc(f.id) + '" data-value="disagree" type="button">' + L('不认可', 'Disagree') + '</button>' +
      '</div></div>' +
      '</article>';
  }

  function rulePanel() {
    return '<details class="panel rules-panel">' +
      '<summary>' + L('六类确定性诊断规则（点开看判据）', 'Six deterministic rules (click to expand)') + '</summary>' +
      '<div class="rules-grid">' +
      C.RULES.map(function (r) {
        return '<div class="rule-card">' +
          '<div class="rule-card-head"><span class="rule-badge">' + r.code + '</span><h4>' + esc(L(r.label, r.labelEn)) + '</h4></div>' +
          '<p>' + esc(L(r.description, r.descriptionEn)) + '</p>' +
          '<p class="rule-why">' + esc(L(r.why, r.whyEn)) + '</p>' +
          '</div>';
      }).join('') +
      '</div></details>';
  }

  function report(tasks, task, diag, feedback, ui) {
    var scopeAll = ui.reportScope === 'all';
    var scoped = (diag.findings || []).filter(function (f) {
      if (scopeAll) return true;
      if (f.taskId === (task ? task.id : null)) return true;
      // 跨任务卡点若涉及当前任务，也应当在当前任务视图里出现
      return f.taskId === null && f.refs && f.refs.taskIds && task &&
        f.refs.taskIds.indexOf(task.id) >= 0;
    });
    var list = scoped.filter(function (f) {
      if (ui.reportSeverity !== 'all' && f.severity !== ui.reportSeverity) return false;
      if (ui.reportType !== 'all' && f.type !== ui.reportType) return false;
      if (ui.reportHideHandled && (feedback[f.id] === 'agree' || feedback[f.id] === 'disagree')) return false;
      return true;
    });

    var m = diag.metrics;
    var scopedAcc = { high: 0, medium: 0, low: 0 };
    scoped.forEach(function (f) { scopedAcc[f.severity] = (scopedAcc[f.severity] || 0) + 1; });
    var ownerRate = scopeAll
      ? m.ownerCoverage.rate
      : (task ? C.taskSummary(task, diag.findings).ownerCoverage : null);
    var acc = scopeAll ? m.acceptance : C.acceptanceStats(task ? [task] : []);
    var fb = C.feedbackStats(feedback);
    var title = scopeAll ? '全部任务' : (task ? task.title : '全部任务');

    var stats = '<div class="stat-strip">' +
      '<div class="stat"><div class="stat-num">' + scoped.length + '</div><div class="stat-label">' + L('卡点总数', 'Findings') + '</div></div>' +
      '<div class="stat stat-high"><div class="stat-num">' + scopedAcc.high + '</div><div class="stat-label">' + L('高影响', 'High impact') + '</div></div>' +
      '<div class="stat"><div class="stat-num">' + pct(ownerRate) + '</div><div class="stat-label">' + L('主责覆盖', 'Owner coverage') + '</div></div>' +
      '<div class="stat"><div class="stat-num">' + pct(acc.rate) + '</div><div class="stat-label">' + L('结构认可率 · 待确认 ' + acc.pending, 'Acceptance · ' + acc.pending + ' pending') + '</div></div>' +
      '<div class="stat"><div class="stat-num">' + (fb.rate === null ? '—' : pct(fb.rate)) + '</div><div class="stat-label">' + L('诊断认可率 · ' + fb.total + ' 条反馈', 'Finding approval · ' + fb.total + ' votes') + '</div></div>' +
      '</div>';

    var controls = '<div class="report-controls">' +
      '<div class="segmented" role="group" aria-label="' + L('诊断范围', 'Scope') + '">' +
      '<button class="seg' + (!scopeAll ? ' is-on' : '') + '" data-action="report-scope" data-value="task" type="button">' + L('当前任务', 'This task') + '</button>' +
      '<button class="seg' + (scopeAll ? ' is-on' : '') + '" data-action="report-scope" data-value="all" type="button">' + L('全部任务', 'All tasks') + '</button>' +
      '</div>' +
      '<select data-action="report-severity" class="filter-select">' +
      ['all', 'high', 'medium', 'low'].map(function (s) {
        return '<option value="' + s + '"' + (ui.reportSeverity === s ? ' selected' : '') + '>' +
          (s === 'all' ? L('全部严重度', 'All severities') : L(sevLabel(s) + '影响', sevLabel(s))) + '</option>';
      }).join('') +
      '</select>' +
      '<select data-action="report-type" class="filter-select">' +
      '<option value="all">' + L('全部类型', 'All types') + '</option>' +
      C.RULES.map(function (r) {
        return '<option value="' + r.type + '"' + (ui.reportType === r.type ? ' selected' : '') + '>' + L(r.label, r.labelEn) + '</option>';
      }).join('') +
      '</select>' +
      '<label class="check"><input type="checkbox" data-action="report-hide-handled"' + (ui.reportHideHandled ? ' checked' : '') + '> ' + L('隐藏已反馈', 'Hide voted') + '</label>' +
      '<span class="report-count">' + L(list.length + ' 条', list.length) + '</span>' +
      '</div>';

    var body;
    if (!list.length) {
      body = '<div class="panel"><div class="empty-state compact">' +
        '<div class="empty-mark ok" aria-hidden="true">✓</div>' +
        '<h3>' + L(diag.findings.length ? '当前筛选下没有卡点' : '没有发现结构卡点',
          diag.findings.length ? 'No findings under these filters' : 'No structural findings') + '</h3>' +
        '<p>' + L(diag.findings.length
          ? '调整筛选条件，或切到“全部任务”。'
          : '这不代表任务一定健康：先看下面的能力降级说明，确认诊断所需的数据是否齐全。',
          diag.findings.length
            ? 'Adjust the filters, or switch to "All tasks".'
            : 'This does not prove the task is healthy: check the capability notes below first.') + '</p>' +
        '</div></div>';
    } else {
      body = '<div class="finding-list">' + list.map(function (f, i) { return findingCard(f, feedback, i); }).join('') + '</div>';
    }

    var cap = '<div class="panel capability-panel">' +
      '<div class="panel-head"><div class="panel-title"><h3>' + L('能力降级说明', 'Capability notes') + '</h3>' +
      '<span class="panel-sub">' + L('缺数据时缩小诊断范围，而不是编造结论', 'Narrow the diagnosis when data is missing; never invent conclusions') + '</span></div></div>' +
      '<div class="capability-list">' +
      diag.capability.map(function (c) {
        return '<div class="capability-item level-' + esc(c.level) + '">' +
          '<span class="cap-dot"></span>' +
          '<span class="cap-area">' + esc(c.area) + '</span>' +
          '<span class="cap-msg">' + esc(c.message) + '</span>' +
          '</div>';
      }).join('') +
      '</div></div>';

    return '<div class="view-head"><div class="head-main">' +
      '<div class="eyebrow">' + L('确定性诊断 · 同一份数据永远得到同一份报告', 'Deterministic diagnosis · same data, same report') + '</div>' +
      '<div class="head-title-row"><h2>' + L('诊断报告', 'Report') + '</h2><span class="scope-chip">' + esc(title) + '</span></div>' +
      '<div class="head-meta"><span>' + L('按影响 × 可解性排序', 'Sorted by impact × solvability') + '</span><span class="dot"></span>' +
      '<span>' + L('共 ' + scoped.length + ' 条 · 高 ' + scopedAcc.high +
        ' / 中 ' + scopedAcc.medium + ' / 低 ' + scopedAcc.low,
        scoped.length + ' total · ' + scopedAcc.high + ' high / ' + scopedAcc.medium + ' medium / ' + scopedAcc.low + ' low') + '</span></div>' +
      '</div>' +
      '<div class="head-actions"><button class="btn btn-ghost" data-action="rerun-diagnose" type="button">' + L('重新诊断', 'Re-run') + '</button></div>' +
      '</div>' +
      stats + controls + body + cap + rulePanel();
  }

  /* ------------------------------------------------------------------ */
  /* 人 × 环节 矩阵                                                       */
  /* ------------------------------------------------------------------ */

  function matrix(tasks, task, ui) {
    var scopeAll = ui.matrixScope === 'all';
    var byDept = ui.matrixBy === 'dept';
    var selected = scopeAll ? (tasks || []) : (task ? [task] : []);
    if (!selected.length) return emptyState('没有可统计的任务', '先选择或创建一个任务。');

    var rows = {};
    var unassigned = {
      key: '__unassigned__', name: '未指派（空位）', nodes: [], dept: '',
      position: '', authority: null, isUnassigned: true, isDept: false
    };

    selected.forEach(function (t) {
      (t.nodes || []).forEach(function (n) {
        var row;
        if (byDept) {
          var deptName = C.trim(n.dept) || '未标注部门';
          var deptKey = 'dept:' + deptName;
          row = rows[deptKey];
          if (!row) {
            row = rows[deptKey] = {
              key: deptKey,
              name: deptName,
              nodes: [],
              dept: deptName,
              position: '',
              authority: null,
              isUnassigned: false,
              isDept: true
            };
          }
        } else {
          var key = C.trim(n.holder) ? C.keyOfHolder(n.holder) : '__unassigned__';
          row = key === '__unassigned__' ? unassigned : rows[key];
          if (!row) {
            row = rows[key] = {
              key: key,
              name: n.holder,
              nodes: [],
              dept: '',
              position: '',
              authority: null,
              isUnassigned: false,
              isDept: false
            };
            var person = C.findRoster(t.roster, n.holder);
            if (person) {
              row.dept = person.dept || '';
              row.position = person.position || '';
              row.authority = person.authority_held;
            }
          }
        }
        if (n.authority_held !== null && (row.authority === null || n.authority_held > row.authority)) {
          row.authority = n.authority_held;
        }
        row.nodes.push({ task: t, node: n, stage: n.stage });
      });
    });

    var list = Object.keys(rows).map(function (k) { return rows[k]; });
    list.sort(function (a, b) {
      return b.nodes.length - a.nodes.length || a.name.localeCompare(b.name);
    });
    if (!byDept && unassigned.nodes.length) list.push(unassigned);

    list.forEach(function (r) {
      if (!r.isDept) return;
      var people = {};
      r.nodes.forEach(function (x) {
        if (C.trim(x.node.holder)) people[C.keyOfHolder(x.node.holder)] = true;
      });
      r.peopleCount = Object.keys(people).length;
    });

    if (!list.length) return emptyState('还没有责任主体', '先到“责任表”给环节指派责任位。');

    var stageKeys = C.STAGES.map(function (s) { return s.key; });
    selected.forEach(function (t) {
      (t.stages || []).forEach(function (s) {
        if (stageKeys.indexOf(s) < 0) stageKeys.push(s);
      });
    });
    function stageMetaOf(key) {
      for (var i = 0; i < selected.length; i++) {
        var info = C.stageInfo(selected[i], key);
        if (info) return info;
      }
      return { label: key, core: true };
    }

    var maxCell = 1;
    list.forEach(function (r) {
      stageKeys.forEach(function (key) {
        var n = r.nodes.filter(function (x) { return x.stage === key; }).length;
        if (n > maxCell) maxCell = n;
      });
    });

    var header = '<thead><tr><th class="corner">' + (byDept ? '部门' : '责任主体') + '</th>' +
      stageKeys.map(function (key) {
        var info = stageMetaOf(key);
        return '<th class="' + (info.core ? '' : 'is-bypass') + '">' + esc(info.label) + '</th>';
      }).join('') +
      '<th class="total-col">合计</th></tr></thead>';

    var body = list.map(function (r) {
      var cells = stageKeys.map(function (key) {
        var cellNodes = r.nodes.filter(function (x) { return x.stage === key; });
        var count = cellNodes.length;
        var owners = cellNodes.filter(function (x) { return x.node.role === 'owner'; }).length;
        var openOwners = cellNodes.filter(function (x) {
          return x.node.role === 'owner' && x.node.status !== 'done';
        }).length;
        var level = count === 0 ? 0 : Math.min(3, Math.ceil((count / maxCell) * 3));
        var label = stageMetaOf(key).label;
        var tip = count ? (r.name + ' · ' + label + '：' + count + ' 个责任位' +
          (owners ? '，主责 ' + owners : '，无主责') +
          (openOwners ? '，未完成主责 ' + openOwners : '')) : (r.name + ' · ' + label + '：无');
        return '<td class="heat level-' + level + (owners ? ' has-owner' : '') + (openOwners ? ' has-open' : '') + '" ' +
          'data-action="matrix-cell" data-holder="' + esc(r.name) + '" data-stage="' + esc(key) + '" title="' + esc(tip) + '">' +
          (count ? count : '<span class="zero">·</span>') + '</td>';
      }).join('');

      var total = r.nodes.length;
      var ownerTotal = r.nodes.filter(function (x) { return x.node.role === 'owner'; }).length;
      var openOwnerTotal = r.nodes.filter(function (x) {
        return x.node.role === 'owner' && x.node.status !== 'done';
      }).length;
      var sub;
      if (r.isUnassigned) sub = '需要指派';
      else if (r.isDept) sub = '部门 · ' + (r.peopleCount || 0) + ' 人';
      else sub = [r.position, r.dept].filter(Boolean).join(' · ');
      var auth = r.authority !== null ? '权 ' + r.authority : '';

      return '<tr class="' + (r.isUnassigned ? 'is-unassigned' : '') + '">' +
        '<th class="person"><span class="person-name">' + esc(r.name) + '</span>' +
        '<span class="person-sub">' + esc(sub) + (auth ? ' · ' + auth : '') + '</span></th>' +
        cells +
        '<td class="total-col"><strong>' + total + '</strong>' +
        (ownerTotal ? '<span class="total-sub">主责 ' + ownerTotal + '</span>' : '') +
        (openOwnerTotal ? '<span class="open-dot" title="未完成主责 ' + openOwnerTotal + '"></span>' : '') +
        '</td></tr>';
    }).join('');

    var legend = '<div class="matrix-legend">' +
      '<span>颜色深浅 = 该环节责任位数量</span>' +
      '<span><i class="lg lg-owner"></i>有主责</span>' +
      '<span><i class="lg-dot"></i>有未完成主责</span>' +
      '<span>点击格子查看具体责任位</span>' +
      '</div>';

    return '<div class="view-head"><div class="head-main">' +
      '<div class="eyebrow">' + L(byDept ? '部门 × 环节 · 跨部门参与度' : '人 × 环节 · 负载与空位同时可见',
        byDept ? 'Department × stage · cross-department load' : 'People × stage · load and empty slots') + '</div>' +
      '<div class="head-title-row"><h2>' + L('责任矩阵', 'Matrix') + '</h2></div>' +
      '<div class="head-meta"><span>' + (scopeAll ? '全部任务' : esc(task ? task.title : '')) + '</span><span class="dot"></span>' +
      '<span>' + list.length + (byDept ? ' 个部门' : ' 个责任主体') + '</span><span class="dot"></span>' +
      '<span>' + selected.length + ' 个任务</span></div>' +
      '</div>' +
      '<div class="head-actions">' +
      '<div class="segmented">' +
      '<button class="seg' + (!byDept ? ' is-on' : '') + '" data-action="matrix-by" data-value="person" type="button">按人</button>' +
      '<button class="seg' + (byDept ? ' is-on' : '') + '" data-action="matrix-by" data-value="dept" type="button">按部门</button>' +
      '</div>' +
      '<div class="segmented">' +
      '<button class="seg' + (!scopeAll ? ' is-on' : '') + '" data-action="matrix-scope" data-value="task" type="button">当前任务</button>' +
      '<button class="seg' + (scopeAll ? ' is-on' : '') + '" data-action="matrix-scope" data-value="all" type="button">全部任务</button>' +
      '</div></div></div>' +
      '<div class="panel matrix-panel">' +
      '<div class="table-scroll"><table class="matrix">' + header + '<tbody>' + body + '</tbody></table></div>' +
      legend +
      '</div>' +
      '<div class="note-panel">' +
      (byDept
        ? '按部门聚合时，格子里的数字是“该部门在这个环节承担的责任位数量”。它用来看跨部门任务把工作压给了哪些部门，不评价部门绩效。'
        : '这张表只描述结构负载，不评价个人表现。它要找的是“责任集中在谁身上”和“哪个环节没人”，不是“谁慢”。') +
      '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* 验收与评估                                                          */
  /* ------------------------------------------------------------------ */

  function acceptance(acc, replay, diag, feedback, currentTasks) {
    var m = diag.metrics;
    var a = m.acceptance;
    var fb = C.feedbackStats(feedback);

    var vocab = acc.vocabulary;
    var hero = '<div class="accept-hero ' + (acc.passed ? 'is-pass' : 'is-fail') + '">' +
      '<div class="hero-mark">' + (acc.passed ? '✓' : '!') + '</div>' +
      '<div class="hero-body">' +
      '<div class="hero-kicker">通用性验收 · 可证伪</div>' +
      '<h2>' + (acc.passed ? '通过：五个差异极大的任务，同一套语法' : '未通过：出现了新的结构词表') + '</h2>' +
      '<p>采购设备、版本发版、招聘岗位、合同用印、线下活动——五类任务全部用七环节、五责任位、四类依赖边表达，' +
      '没有新增任何结构词表。环节允许缺失，系统没有为了好看自动补全。</p>' +
      '<div class="vocab-row">' +
      '<span><b>7</b> 环节</span><span><b>5</b> 责任位</span><span><b>4</b> 依赖边</span><span><b>4</b> 主体粒度</span>' +
      '<span class="vocab-terms">' + vocab.stages.join(' · ') + '</span>' +
      '</div></div></div>';

    var rows = acc.items.map(function (i) {
      return '<tr class="' + (i.ok ? 'ok' : 'fail') + '">' +
        '<td class="task-cell"><strong>' + esc(i.title) + '</strong><span class="domain">' + esc(i.domain || '') + '</span></td>' +
        '<td>' + i.stageCount + ' / 7</td>' +
        '<td class="muted">' + (i.missingStages.length ? i.missingStages.join('、') : '无缺失') + '</td>' +
        '<td>' + i.findingCount + ' 条</td>' +
        '<td>' + i.criticalDays + ' 天</td>' +
        '<td>' + (i.ok ? '<span class="ok-tag">通过</span>' : '<span class="fail-tag">失败</span>') +
        (i.errors.length ? '<div class="row-error">' + i.errors.map(esc).join('<br>') + '</div>' : '') +
        (i.newTerms.length ? '<div class="row-error">新增词表：' + i.newTerms.map(function (t) { return esc(t.value); }).join('、') + '</div>' : '') +
        '</td></tr>';
    }).join('');

    var replayCards = replay.items.map(function (it) {
      return '<div class="replay-card">' +
        '<header><div><h4>' + esc(it.title) + '</h4>' +
        '<span class="replay-sub">事后复盘记录 ' + it.expected + ' 条卡点</span></div>' +
        '<span class="replay-score ' + (it.hitRate === 1 ? 'is-full' : (it.hitRate > 0 ? 'is-part' : 'is-zero')) + '">' +
        it.hitCount + ' / ' + it.expected + '</span></header>' +
        '<ul class="replay-list">' +
        it.hits.map(function (h) {
          return '<li class="hit"><span class="mark">✓</span><div>' +
            '<div class="replay-note">' + esc(h.expectation.note) + '</div>' +
            '<div class="replay-found">命中：' + esc(h.title) + '</div>' +
            '</div></li>';
        }).join('') +
        it.misses.map(function (x) {
          return '<li class="miss"><span class="mark">✗</span><div>' +
            '<div class="replay-note">' + esc(x.expectation.note) + '</div>' +
            '<div class="replay-found">诊断没有报出（' + esc(C.RULE_BY_TYPE[x.expectation.type] ? C.RULE_BY_TYPE[x.expectation.type].label : x.expectation.type) + '）</div>' +
            '</div></li>';
        }).join('') +
        '</ul></div>';
    }).join('');

    var evalPanel = '<div class="eval-grid">' +
      '<div class="eval-card">' +
      '<div class="eval-label">结构认可率</div>' +
      '<div class="eval-value">' + pct(a.rate) + '</div>' +
      '<div class="eval-bar"><span style="width:' + (a.rate === null ? 0 : Math.round(a.rate * 100)) + '%"></span></div>' +
      '<div class="eval-meta">确认 ' + a.confirmed + ' · 否决 ' + a.rejected + ' · 待确认 ' + a.pending + '</div>' +
      '<p>只统计推断边。确认/否决都是用户点击产生的标签；没有标签就没有认可率。</p>' +
      '</div>' +
      '<div class="eval-card">' +
      '<div class="eval-label">诊断认可率</div>' +
      '<div class="eval-value">' + (fb.rate === null ? '—' : pct(fb.rate)) + '</div>' +
      '<div class="eval-bar"><span style="width:' + (fb.rate === null ? 0 : Math.round(fb.rate * 100)) + '%"></span></div>' +
      '<div class="eval-meta">认可 ' + fb.agree + ' · 不认可 ' + fb.disagree + '</div>' +
      '<p>每条诊断都可以被当事人当面认可或否决。这一层永远不训练。</p>' +
      '</div>' +
      '<div class="eval-card">' +
      '<div class="eval-label">复盘回放命中率</div>' +
      '<div class="eval-value">' + pct(replay.hitRate) + '</div>' +
      '<div class="eval-bar"><span style="width:' + (replay.hitRate === null ? 0 : Math.round(replay.hitRate * 100)) + '%"></span></div>' +
      '<div class="eval-meta">命中 ' + replay.totalHits + ' / ' + replay.totalExpected + '</div>' +
      '<p>拿已经知道答案的完结任务回放，检验规则能不能复现人总结出来的卡点。</p>' +
      '</div>' +
      '<div class="eval-card">' +
      '<div class="eval-label">当前数据</div>' +
      '<div class="eval-value">' + m.taskCount + '</div>' +
      '<div class="eval-meta">进行中 ' + m.activeTaskCount + ' · 卡点 ' + m.findings.total + '</div>' +
      '<p>通用系统没有“预测准确率”，评估标准是当事人是否认可这套责任结构。</p>' +
      '</div>' +
      '</div>';

    var rulesCoverage = '<div class="panel coverage-panel">' +
      '<div class="panel-head"><div class="panel-title"><h3>规则覆盖</h3>' +
      '<span class="panel-sub">当前数据上每类规则是否被触发</span></div>' +
      '<button class="btn btn-ghost btn-sm" data-action="rerun-acceptance" type="button">重新运行验收</button></div>' +
      '<div class="coverage-list">' +
      m.ruleCoverage.map(function (r) {
        return '<div class="coverage-item ' + (r.count ? 'is-on' : '') + '">' +
          '<span class="rule-badge">' + r.code + '</span><span>' + esc(r.label) + '</span>' +
          '<span class="coverage-count">' + r.count + '</span></div>';
      }).join('') +
      '</div></div>';

    return '<div class="view-head"><div class="head-main">' +
      '<div class="eyebrow">' + L('通用性与评估 · 不靠万能提示词，靠可证伪的结构', 'Validation · falsifiable structure, not a magic prompt') + '</div>' +
      '<div class="head-title-row"><h2>' + L('验收与评估', 'Validation') + '</h2></div>' +
      '<div class="head-meta"><span>五个跨域任务 + 三个复盘回放</span><span class="dot"></span>' +
      '<span>诊断层不训练，只做确定性计算</span></div>' +
      '</div></div>' +
      hero +
      '<div class="panel">' +
      '<div class="panel-head"><div class="panel-title"><h3>通用性验收：五类任务共用一套语法</h3>' +
      '<span class="panel-sub">失败条件：任何一类任务需要新增环节或依赖边类型</span></div></div>' +
      '<div class="table-scroll"><table class="accept-table"><thead><tr>' +
      '<th>任务</th><th>环节数</th><th>允许缺失的环节</th><th>诊断</th><th>关键路径</th><th>结果</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '</div>' +
      rulesCoverage +
      '<div class="panel">' +
      '<div class="panel-head"><div class="panel-title"><h3>复盘回放：拿已知答案的完结任务检验规则</h3>' +
      '<span class="panel-sub">命中率 ' + pct(replay.hitRate) + '（' + replay.totalHits + ' / ' + replay.totalExpected + '）</span></div></div>' +
      '<div class="replay-grid">' + replayCards + '</div>' +
      '</div>' +
      evalPanel +
      '<div class="note-panel">评估标准是“结构认可率”，不是准确率。通用系统没有“预测对了谁”这种 ground truth，只有当事人认可这个责任结构。</div>';
  }

  /* ------------------------------------------------------------------ */

  root.ResViews = {
    esc: esc,
    pct: pct,
    sevLabel: sevLabel,
    taskList: taskList,
    head: head,
    statStrip: statStrip,
    structure: structure,
    roles: roles,
    report: report,
    matrix: matrix,
    acceptance: acceptance,
    emptyState: emptyState
  };
})(typeof window !== 'undefined' ? window : this);
