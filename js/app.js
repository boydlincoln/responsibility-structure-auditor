/*!
 * 责任结构诊断器 · 应用层
 * 状态、事件委托、模态框、导入导出、AI 抽取通道。
 */
(function () {
  'use strict';

  var C = window.RespCore;
  var V = window.ResViews;
  var I = window.ResI18n || {
    t: function (zh) { return zh; },
    toggle: function () {},
    getLocale: function () { return 'zh'; }
  };

  var STORAGE_WARNED = false;

  var state = {
    tasks: [],
    settings: {
      overloadThreshold: 3,
      ai: { baseUrl: '', apiKey: '', model: 'deepseek-chat' }
    },
    feedback: {},
    ui: {
      view: 'report',
      selectedTaskId: null,
      selectedFindingId: null,
      search: '',
      filter: 'all',
      showIgnored: false,
      reportScope: 'task',
      reportSeverity: 'all',
      reportType: 'all',
      reportHideHandled: false,
      matrixScope: 'task',
      matrixBy: 'person',
      dagZoom: 1,
      zen: false
    },
    diag: null,
    acceptanceCache: null
  };

  var lastView = null;
  var dagDrag = null;

  /* ================================================================== */
  /* 初始化与持久化                                                      */
  /* ================================================================== */

  function defaultSettings() {
    return { overloadThreshold: 3, ai: { baseUrl: '', apiKey: '', model: 'deepseek-chat' } };
  }

  function mergeSettings(raw) {
    var d = defaultSettings();
    if (raw && typeof raw === 'object') {
      if (raw.overloadThreshold) d.overloadThreshold = Math.max(2, Number(raw.overloadThreshold) || 3);
      if (raw.ai && typeof raw.ai === 'object') {
        d.ai.baseUrl = String(raw.ai.baseUrl || '');
        d.ai.apiKey = String(raw.ai.apiKey || '');
        d.ai.model = String(raw.ai.model || 'deepseek-chat');
      }
    }
    return d;
  }

  function persist() {
    var ok = ResStore.save(state);
    if (!ok && !STORAGE_WARNED) {
      STORAGE_WARNED = true;
      toast('本地存储不可用：本次修改只在当前页面有效', 'warn');
    }
    var el = document.getElementById('status-storage');
    if (el) {
      el.textContent = ok
        ? I.t('数据已保存在本机浏览器', 'Saved locally')
        : I.t('本次有效（浏览器禁用了本地存储）', 'Session only (local storage disabled)');
    }
  }

  function loadSamples(options) {
    var data = ResSamples.buildSamples(C.todayISO());
    var opts = options || {};
    var existing = {};
    state.tasks.forEach(function (t) { existing[t.id] = true; });
    var added = 0;
    var replaced = 0;
    data.tasks.forEach(function (t) {
      var idx = -1;
      state.tasks.forEach(function (x, i) { if (x.id === t.id) idx = i; });
      if (idx >= 0) {
        state.tasks[idx] = t;
        replaced += 1;
      } else {
        state.tasks.push(t);
        added += 1;
      }
    });
    state.acceptanceCache = null;
    if (!state.ui.selectedTaskId && state.tasks.length) state.ui.selectedTaskId = data.tasks[0].id;
    persist();
    render();
    if (!opts.silent) {
      toast('已载入 ' + added + ' 个示例' + (replaced ? '，重置 ' + replaced + ' 个' : ''));
    }
  }

  function init() {
    var stored = ResStore.load();
    if (stored && stored.tasks && stored.tasks.length) {
      state.tasks = stored.tasks.map(function (raw) {
        var t = C.normalizeTask(raw);
        C.ensureGrammarEdges(t);
        return t;
      });
      state.settings = mergeSettings(stored.settings);
      state.feedback = stored.feedback || {};
      var active = state.tasks.filter(function (t) { return t.status === 'active'; });
      state.ui.selectedTaskId = (active[0] || state.tasks[0]).id;
    } else {
      var data = ResSamples.buildSamples(C.todayISO());
      state.tasks = data.tasks;
      state.ui.selectedTaskId = 'sample-purchase';
      state.ui.view = 'report';
      persist();
    }

    // 支持 #structure / #roles / #report / #matrix / #acceptance 深链接
    var hashView = (location.hash || '').replace('#', '');
    if (['structure', 'roles', 'report', 'matrix', 'acceptance'].indexOf(hashView) >= 0) {
      state.ui.view = hashView;
    }
    // 支持 ?task=<id> 直接定位任务
    try {
      var params = new URLSearchParams(location.search);
      var qTask = params.get('task');
      if (qTask) {
        var exists = state.tasks.some(function (t) { return t.id === qTask; });
        if (exists) state.ui.selectedTaskId = qTask;
      }
      var qMatrixBy = params.get('matrixBy');
      if (qMatrixBy === 'dept' || qMatrixBy === 'person') state.ui.matrixBy = qMatrixBy;
    } catch (e) { /* 忽略非法查询参数 */ }

    bindEvents();
    render();
    if (!ResStore.canPersist()) {
      toast('浏览器禁用了本地存储：本次修改不会保留，请及时导出', 'warn');
    }
  }

  /* ================================================================== */
  /* 诊断与验收                                                          */
  /* ================================================================== */

  function getDiag() {
    return C.diagnose(state.tasks, {
      today: C.todayISO(),
      overloadThreshold: state.settings.overloadThreshold
    });
  }

  function getAcceptance() {
    if (state.acceptanceCache) return state.acceptanceCache;
    var today = C.todayISO();
    var data = ResSamples.buildSamples(today);
    state.acceptanceCache = {
      data: data,
      acc: ResSamples.acceptanceCheck(data.tasks, data.acceptanceIds, { today: today }),
      replay: ResSamples.replayCheck(data.tasks, data.replayIds, null, { today: today })
    };
    return state.acceptanceCache;
  }

  function currentTask() {
    if (!state.ui.selectedTaskId) return null;
    var found = null;
    state.tasks.forEach(function (t) {
      if (t.id === state.ui.selectedTaskId) found = t;
    });
    return found;
  }

  function touch() {
    state.acceptanceCache = null;
    persist();
    render();
  }

  /* ================================================================== */
  /* 渲染                                                                */
  /* ================================================================== */

  function captureFocus() {
    var el = document.activeElement;
    if (!el || !el.getAttribute) return null;
    var nodeId = el.getAttribute('data-node-id');
    var field = el.getAttribute('data-field');
    if (!nodeId || !field) return null;
    return { nodeId: nodeId, field: field };
  }

  function restoreFocus(info) {
    if (!info) return;
    var el = document.querySelector('[data-node-id="' + info.nodeId + '"][data-field="' + info.field + '"]');
    if (el) {
      el.focus();
      if (el.setSelectionRange) {
        try {
          var len = el.value ? el.value.length : 0;
          el.setSelectionRange(len, len);
        } catch (e) { /* number input 不支持 */ }
      }
    }
  }

  function applyChrome() {
    var T = I.t;
    document.title = T('责任结构诊断器', 'Responsibility Structure Auditor');
    var brand = document.querySelector('.brand-text h1');
    if (brand) brand.textContent = T('责任结构诊断器', 'Responsibility Structure Auditor');
    var sub = document.querySelector('.brand-text p');
    if (sub) sub.textContent = T('结构词表封闭 · 业务名词开放', 'Closed grammar · Open domain terms');
    var tabs = {
      structure: ['结构图', 'Structure'],
      roles: ['责任表', 'Roles'],
      report: ['诊断报告', 'Report'],
      matrix: ['人 × 环节', 'People × Stages'],
      acceptance: ['验收与评估', 'Validation']
    };
    Array.prototype.forEach.call(document.querySelectorAll('#tabs .tab'), function (el) {
      var pair = tabs[el.getAttribute('data-view')];
      if (pair) el.textContent = T(pair[0], pair[1]);
    });
    var newBtn = document.getElementById('btn-new');
    if (newBtn) newBtn.innerHTML = '<span aria-hidden="true">＋</span> ' + T('新建任务', 'New task');
    var langBtn = document.getElementById('btn-lang');
    if (langBtn) langBtn.textContent = I.getLocale() === 'en' ? '中文' : 'EN';
    var search = document.getElementById('task-search');
    if (search) search.placeholder = T('搜索任务或领域', 'Search tasks or domains');
    var filter = document.getElementById('task-filter');
    if (filter && filter.options.length >= 3) {
      filter.options[0].textContent = T('全部任务', 'All tasks');
      filter.options[1].textContent = T('进行中', 'Active');
      filter.options[2].textContent = T('已完结', 'Completed');
    }
    var samples = document.getElementById('btn-samples');
    if (samples) samples.textContent = T('载入示例', 'Load samples');
    var imp = document.getElementById('btn-import');
    if (imp) imp.textContent = T('导入', 'Import');
    var exp = document.getElementById('btn-export');
    if (exp) exp.textContent = T('导出', 'Export');
    var settings = document.getElementById('btn-settings');
    if (settings) settings.title = T('设置、AI 抽取与数据管理', 'Settings, AI extraction and data');
    var storage = document.getElementById('status-storage');
    if (storage) storage.textContent = T('数据已保存在本机浏览器', 'Saved locally');
  }

  function renderTabs() {    var tabs = document.querySelectorAll('#tabs .tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-view') === state.ui.view;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }

  function renderTaskList(diag) {
    var el = document.getElementById('task-list');
    if (!el) return;
    el.innerHTML = V.taskList(state.tasks, diag.findings, state.ui.selectedTaskId, state.ui);
    var count = state.tasks.filter(function (t) {
      if (state.ui.filter !== 'all' && t.status !== state.ui.filter) return false;
      var q = C.trim(state.ui.search).toLowerCase();
      if (!q) return true;
      return (t.title + ' ' + t.domain_tag).toLowerCase().indexOf(q) >= 0;
    }).length;
    document.getElementById('task-count').textContent = String(count);
  }

  function renderStatus(diag) {
    var m = diag.metrics;
    var el = document.getElementById('status-acceptance');
    if (el) {
      var a = m.acceptance;
      var txt;
      if (a.rate === null) {
        txt = I.t('结构认可率：暂无足够样本（待确认 ' + a.pending + ' 条）',
          'Acceptance rate: no sample yet (pending ' + a.pending + ')');
      } else {
        txt = I.t('结构认可率：' + V.pct(a.rate) + '（确认 ' + a.confirmed + ' / 否决 ' + a.rejected + '，待确认 ' + a.pending + '）',
          'Acceptance rate: ' + V.pct(a.rate) + ' (confirmed ' + a.confirmed + ' / rejected ' + a.rejected + ', pending ' + a.pending + ')');
      }
      el.textContent = txt;
    }
    var ver = document.getElementById('status-version');
    if (ver) ver.textContent = C.VERSION;
  }

  function renderMain(diag) {
    var task = currentTask();
    var main = document.getElementById('main');
    var scrollTop = lastView === state.ui.view ? main.scrollTop : 0;
    var focus = captureFocus();

    var views = {
      structure: document.getElementById('view-structure'),
      roles: document.getElementById('view-roles'),
      report: document.getElementById('view-report'),
      matrix: document.getElementById('view-matrix'),
      acceptance: document.getElementById('view-acceptance')
    };
    Object.keys(views).forEach(function (k) {
      if (k === state.ui.view) {
        views[k].hidden = false;
      } else {
        views[k].hidden = true;
        views[k].innerHTML = '';
      }
    });

    if (state.ui.view === 'structure') {
      views.structure.innerHTML = task
        ? V.structure(task, diag.findings, state.ui)
        : V.emptyState('还没有选中任务', '从左侧选择一个任务，或载入示例。', emptyActions());
      if (task) {
        var canvas = document.getElementById('dag-canvas');
        if (canvas) {
          state.dagSize = ResDag.render(canvas, task, {
            findings: diag.findings,
            selectedFindingId: state.ui.selectedFindingId,
            showIgnored: state.ui.showIgnored,
            zoom: state.ui.dagZoom
          });
        }
      }
    } else if (state.ui.view === 'roles') {
      views.roles.innerHTML = task
        ? V.roles(task)
        : V.emptyState('还没有选中任务', '从左侧选择一个任务，或载入示例。', emptyActions());
    } else if (state.ui.view === 'report') {
      views.report.innerHTML = V.report(state.tasks, task, diag, state.feedback, state.ui);
    } else if (state.ui.view === 'matrix') {
      views.matrix.innerHTML = task || state.ui.matrixScope === 'all'
        ? V.matrix(state.tasks, task, state.ui)
        : V.emptyState('还没有选中任务', '从左侧选择一个任务，或载入示例。', emptyActions());
    } else if (state.ui.view === 'acceptance') {
      var cache = getAcceptance();
      views.acceptance.innerHTML = V.acceptance(cache.acc, cache.replay, diag, state.feedback, state.tasks);
    }

    main.scrollTop = scrollTop;
    lastView = state.ui.view;
    restoreFocus(focus);
  }

  function emptyActions() {
    return '<button class="btn btn-primary" data-action="load-samples" type="button">载入示例</button>' +
      '<button class="btn btn-ghost" data-action="new-task" type="button">新建任务</button>';
  }

  function render() {
    var diag = getDiag();
    state.diag = diag;
    applyChrome();
    renderTabs();
    renderTaskList(diag);
    renderMain(diag);
    renderStatus(diag);
    try {
      if (location.hash !== '#' + state.ui.view) {
        history.replaceState(null, '', '#' + state.ui.view);
      }
    } catch (e) { /* file:// 下某些浏览器不允许改历史记录 */ }
    var appEl = document.getElementById('app');
    if (appEl) {
      appEl.classList.toggle('is-zen', !!(state.ui.zen && state.ui.view === 'structure'));
    }
  }

  function rerender() {
    render();
  }

  /* ================================================================== */
  /* Toast 与模态框                                                      */
  /* ================================================================== */

  function toast(message, kind) {
    var root = document.getElementById('toast-root');
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'toast' + (kind ? ' toast-' + kind : '');
    el.textContent = message;
    root.appendChild(el);
    setTimeout(function () {
      el.classList.add('is-out');
      setTimeout(function () { el.remove(); }, 220);
    }, 2800);
  }

  var modalState = null;
  var modalStages = [];
  var modalStageMeta = {};

  function renderStagePicker() {
    var box = document.getElementById('stage-picker');
    if (!box) return;
    var seq = modalStages.map(function (stage, i) {
      var builtin = C.STAGE_MAP[stage];
      var customMeta = modalStageMeta[stage];
      var label = builtin ? builtin.label : ((customMeta && customMeta.label) || stage);
      var core = builtin ? builtin.core : (customMeta ? customMeta.core !== false : true);
      return '<div class="stage-seq-item' + (builtin ? '' : ' is-custom') + '">' +
        '<span class="seq">' + String(i + 1).padStart(2, '0') + '</span>' +
        '<span class="seq-name">' + V.esc(label) + '</span>' +
        (!core ? '<span class="seq-tag">旁路</span>' : '') +
        (builtin ? '' : '<span class="seq-tag custom">自定义</span>') +
        '<span class="seq-actions">' +
        '<button type="button" data-action="stage-move" data-stage="' + V.esc(stage) + '" data-dir="-1"' +
        (i === 0 ? ' disabled' : '') + ' aria-label="上移">↑</button>' +
        '<button type="button" data-action="stage-move" data-stage="' + V.esc(stage) + '" data-dir="1"' +
        (i === modalStages.length - 1 ? ' disabled' : '') + ' aria-label="下移">↓</button>' +
        '<button type="button" class="seq-remove" data-action="stage-remove" data-stage="' + V.esc(stage) + '" aria-label="移除">×</button>' +
        '</span></div>';
    }).join('');

    var missing = C.STAGES.filter(function (s) { return modalStages.indexOf(s.key) < 0; });
    var add = missing.length
      ? missing.map(function (s) {
        return '<button type="button" class="stage-add-btn" data-action="stage-add" data-stage="' + s.key + '">＋ ' + s.label + '</button>';
      }).join('')
      : '<span class="muted">内置的七个环节都已在流程里。</span>';

    box.innerHTML = '<div class="stage-seq">' + seq + '</div>' +
      '<div class="stage-add"><span class="stage-add-label">添加：</span>' + add + '</div>' +
      '<div class="stage-custom">' +
      '<input id="custom-stage-name" type="text" maxlength="12" placeholder="自定义环节，如：招标 / 公示">' +
      '<select id="custom-stage-core">' +
      '<option value="core">核心环节</option><option value="bypass">旁路环节</option>' +
      '</select>' +
      '<button type="button" class="btn btn-soft btn-sm" data-action="stage-add-custom">＋ 添加自定义环节</button>' +
      '</div>' +
      '<div class="stage-seq-hint">列表顺序就是流程顺序。自定义环节参与空位、滞延、断链、过载、权责规则；「决策积压」仍只针对内置的「决策」环节。</div>';
  }

  function moveStage(stage, dir) {
    var i = modalStages.indexOf(stage);
    var j = i + Number(dir);
    if (i < 0 || j < 0 || j >= modalStages.length) return;
    var tmp = modalStages[i];
    modalStages[i] = modalStages[j];
    modalStages[j] = tmp;
    renderStagePicker();
  }

  function addStage(stage) {
    if (!C.STAGE_MAP[stage] || modalStages.indexOf(stage) >= 0) return;
    modalStages.push(stage);
    renderStagePicker();
  }

  function removeStage(stage) {
    modalStages = modalStages.filter(function (s) { return s !== stage; });
    if (!C.STAGE_MAP[stage]) delete modalStageMeta[stage];
    renderStagePicker();
  }

  function addCustomStage() {
    var input = document.getElementById('custom-stage-name');
    var name = input ? C.trim(input.value) : '';
    if (!name) {
      toast('请输入自定义环节名称', 'warn');
      return;
    }
    if (C.stageKey(name)) {
      toast('「' + name + '」对应内置环节，请直接从上方添加', 'warn');
      return;
    }
    if (modalStages.indexOf(name) >= 0) {
      toast('这个环节已经在流程里了', 'warn');
      return;
    }
    var coreSel = document.getElementById('custom-stage-core');
    var isCore = !coreSel || coreSel.value === 'core';
    modalStages.push(name);
    modalStageMeta[name] = { label: name, core: isCore };
    renderStagePicker();
  }

  function openModal(opts) {
    modalState = opts;
    var root = document.getElementById('modal-root');
    root.hidden = false;
    root.innerHTML =
      '<div class="modal-backdrop" data-action="close-modal"></div>' +
      '<div class="modal ' + (opts.size ? 'modal-' + opts.size : '') + '" role="dialog" aria-modal="true" aria-label="' + V.esc(opts.title) + '">' +
      '<header class="modal-head"><h2>' + V.esc(opts.title) + '</h2>' +
      '<button class="modal-close" data-action="close-modal" type="button" aria-label="关闭">×</button></header>' +
      '<div class="modal-body">' + (opts.body || '') + '</div>' +
      (opts.foot ? '<footer class="modal-foot">' + opts.foot + '</footer>' : '') +
      '</div>';
    document.body.classList.add('modal-open');
    var first = root.querySelector('input, textarea, select, button');
    if (first) setTimeout(function () { first.focus(); }, 10);
  }

  function closeModal() {
    var root = document.getElementById('modal-root');
    root.hidden = true;
    root.innerHTML = '';
    document.body.classList.remove('modal-open');
    modalState = null;
  }

  /* ================================================================== */
  /* 任务表单                                                            */
  /* ================================================================== */

  function rosterText(task) {
    return (task && task.roster ? task.roster : []).map(function (p) {
      var parts = [p.name];
      var role = p.position || p.dept || '';
      if (role) parts.push(role);
      if (p.dept && p.position) parts.push(p.dept);
      if (p.authority_held !== null && p.authority_held !== undefined) parts.push(String(p.authority_held));
      return parts.join(' | ');
    }).join('\n');
  }

  function openTaskModal(task, isNew) {
    var t = task || null;
    modalStages = (t && t.stages ? t.stages.slice() : ['initiate', 'execute', 'accept']);
    modalStageMeta = t && t.stage_meta ? JSON.parse(JSON.stringify(t.stage_meta)) : {};
    var body =
      '<div id="form-errors" class="form-errors" hidden></div>' +
      '<div class="form-grid">' +
      '<label class="field field-span2"><span>任务标题</span>' +
      '<input id="f-title" type="text" value="' + V.esc(t ? t.title : '') + '" placeholder="例如：采购一批研发测试设备"></label>' +
      '<label class="field"><span>领域标签</span>' +
      '<input id="f-domain" type="text" value="' + V.esc(t ? t.domain_tag : '') + '" placeholder="采购 / 研发 / 招聘 / 法务 / 市场"></label>' +
      '<label class="field"><span>状态</span><select id="f-status">' +
      '<option value="active"' + (!t || t.status !== 'done' ? ' selected' : '') + '>进行中</option>' +
      '<option value="done"' + (t && t.status === 'done' ? ' selected' : '') + '>已完结</option>' +
      '</select></label>' +
      '<label class="field"><span>启动日期</span>' +
      '<input id="f-started" type="date" value="' + V.esc(t ? t.started_at || '' : '') + '">' +
      '<small>时间诊断的基准；留空则不做时间类诊断</small></label>' +
      '<label class="field"><span>截止日期</span>' +
      '<input id="f-deadline" type="date" value="' + V.esc(t ? t.deadline || '' : '') + '"></label>' +
      '<div class="field field-span2"><span>环节顺序 <small>列表顺序就是流程顺序；允许缺失，移除环节会一并移除它的责任位与依赖边</small></span>' +
      '<div id="stage-picker" class="stage-picker"></div></div>' +
      '<label class="field field-span2"><span>人员名单 <small>每行：姓名 | 岗位/部门 | 权限等级</small></span>' +
      '<textarea id="f-roster" rows="5" placeholder="王敏 | 行政专员 | 3&#10;赵强 | 部门负责人 | 4">' + V.esc(rosterText(t)) + '</textarea>' +
      '<div class="roster-preview" id="roster-preview"></div></label>' +
      '<label class="field field-span2"><span>备注 <small>会显示在任务标题下，也可作为 AI 抽取的任务描述</small></span>' +
      '<textarea id="f-note" rows="3">' + V.esc(t ? t.note : '') + '</textarea></label>' +
      '</div>' +
      '<div class="auth-help">权限等级：1 知情 · 2 建议 · 3 经办 · 4 审批 · 5 终审</div>';

    var foot = '<button class="btn btn-ghost" data-action="close-modal" type="button">取消</button>' +
      (t ? '<button class="btn btn-danger-ghost" data-action="delete-task" type="button">删除任务</button>' : '') +
      '<button class="btn btn-primary" data-action="save-task" data-new="' + (isNew ? '1' : '0') + '" type="button">保存</button>';

    openModal({ title: isNew ? '新建任务' : '编辑任务', body: body, foot: foot, size: 'lg' });
    renderStagePicker();
    updateRosterPreview();
  }

  function updateRosterPreview() {
    var ta = document.getElementById('f-roster');
    var out = document.getElementById('roster-preview');
    if (!ta || !out) return;
    var people = C.parsePeople(ta.value);
    if (!people.length) {
      out.innerHTML = '<span class="muted">还没有名单。责任主体可以直接手填，不依赖名单。</span>';
      return;
    }
    out.innerHTML = people.map(function (p) {
      return '<span class="person-chip">' + V.esc(p.name) +
        (p.position ? '<em class="pos">' + V.esc(p.position) + '</em>' : '') +
        (p.authority_held !== null ? '<em>权' + p.authority_held + '</em>' : '') + '</span>';
    }).join('');
  }

  function showFormErrors(errors) {
    var box = document.getElementById('form-errors');
    if (!box) return;
    if (!errors.length) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    box.hidden = false;
    box.innerHTML = '<strong>无法保存：</strong><ul>' +
      errors.map(function (e) { return '<li>' + V.esc(e) + '</li>'; }).join('') + '</ul>';
  }

  function saveTask(isNew) {
    // 新建时必须显式忽略当前选中任务，否则会把正在看的任务覆盖掉
    var t = isNew ? null : currentTask();
    var title = document.getElementById('f-title').value;
    var stages = modalStages.slice();
    var stageSet = {};
    stages.forEach(function (s) { stageSet[s] = true; });

    var prevNodes = t ? t.nodes : [];
    var prevEdges = t ? t.edges : [];
    var nodes = prevNodes.filter(function (n) { return stageSet[n.stage]; });
    var edges = prevEdges.filter(function (e) { return stageSet[e.from] && stageSet[e.to]; });
    var droppedNodes = prevNodes.length - nodes.length;
    var droppedEdges = prevEdges.length - edges.length;

    var raw = {
      id: t ? t.id : undefined,
      title: title,
      domain_tag: document.getElementById('f-domain').value,
      status: document.getElementById('f-status').value,
      started_at: document.getElementById('f-started').value || null,
      deadline: document.getElementById('f-deadline').value || null,
      created_at: t ? t.created_at : C.todayISO(),
      note: document.getElementById('f-note').value,
      stages: stages,
      stage_meta: modalStageMeta,
      roster: C.parsePeople(document.getElementById('f-roster').value),
      nodes: nodes,
      edges: edges,
      replay_expectations: t ? t.replay_expectations : []
    };

    var next = C.normalizeTask(raw);
    // 环节顺序变了：语法默认边必须按新顺序重建，否则会残留旧方向的硬边
    if (t && t.stages.join('|') !== next.stages.join('|')) {
      next.edges = next.edges.filter(function (e) { return e.source !== 'grammar'; });
    }
    C.ensureGrammarEdges(next);
    var v = C.validateTask(next);
    if (!v.ok) {
      showFormErrors(v.errors.map(function (e) { return e.message; }));
      return;
    }

    if (t) {
      var idx = state.tasks.indexOf(t);
      state.tasks[idx] = next;
    } else {
      state.tasks.push(next);
      state.ui.selectedTaskId = next.id;
      state.ui.view = 'roles';
    }
    state.ui.selectedFindingId = null;
    closeModal();
    touch();
    toast('已保存' + (droppedNodes ? '，移除 ' + droppedNodes + ' 个责任位' : '') +
      (droppedEdges ? '、' + droppedEdges + ' 条依赖边' : ''));
    if (!t) {
      setTimeout(function () { focusFirstEmptyHolder(); }, 60);
    }
  }

  function focusFirstEmptyHolder() {
    var input = document.querySelector('#view-roles input[data-field="holder"]');
    if (input) input.focus();
  }

  /** 复制结构作为模板：保留环节、责任位、权限要求与依赖边，清空时间与状态 */
  function duplicateTask() {
    var t = currentTask();
    if (!t) return;
    var copy = C.normalizeTask(JSON.parse(JSON.stringify(t)));
    copy.id = C.uid('task');
    copy.title = t.title + '（副本）';
    copy.status = 'active';
    copy.created_at = C.todayISO();
    copy.started_at = null;
    copy.deadline = null;
    copy.note = '';
    copy.replay_expectations = [];

    copy.nodes.forEach(function (n) {
      n.id = C.uid('node');
      n.status = 'not_started';
      n.started_at = null;
      n.completed_at = null;
      n.actual_days = null;
    });
    copy.edges.forEach(function (e) {
      e.id = C.uid('edge');
      e.started_at = null;
      e.completed_at = null;
      e.actual_days = null;
      if (e.source === 'inferred') e.confirmed = null;
    });

    state.tasks.push(copy);
    state.ui.selectedTaskId = copy.id;
    state.ui.selectedFindingId = null;
    state.ui.view = 'roles';
    state.acceptanceCache = null;
    persist();
    render();
    toast('已复制为新任务：结构保留，时间与状态已清空');
  }

  function deleteTask() {    var t = currentTask();
    if (!t) return;
    if (!window.confirm('删除任务「' + t.title + '」？该操作不可撤销。')) return;
    var idx = state.tasks.indexOf(t);
    if (idx >= 0) state.tasks.splice(idx, 1);
    state.ui.selectedTaskId = state.tasks.length ? state.tasks[0].id : null;
    state.ui.selectedFindingId = null;
    closeModal();
    touch();
    toast('已删除任务');
  }

  /* ================================================================== */
  /* 人员名单                                                            */
  /* ================================================================== */

  function openRosterModal() {
    var t = currentTask();
    if (!t) return;
    var body = '<div class="field"><span>每行：姓名 | 岗位/部门 | 权限等级（1-5，可省略）</span>' +
      '<textarea id="roster-edit" rows="10">' + V.esc(rosterText(t)) + '</textarea></div>' +
      '<div class="roster-preview" id="roster-preview"></div>' +
      '<p class="form-hint">修改名单不会自动改写已指派的责任位；已填的权限等级会保留。</p>';
    var foot = '<button class="btn btn-ghost" data-action="close-modal" type="button">取消</button>' +
      '<button class="btn btn-primary" data-action="save-roster" type="button">保存名单</button>';
    openModal({ title: '人员名单', body: body, foot: foot, size: 'md' });
    updateRosterPreviewFrom('roster-edit');
  }

  function updateRosterPreviewFrom(id) {
    var ta = document.getElementById(id);
    var out = document.getElementById('roster-preview');
    if (!ta || !out) return;
    var people = C.parsePeople(ta.value);
    out.innerHTML = people.length
      ? people.map(function (p) {
        return '<span class="person-chip">' + V.esc(p.name) +
          (p.position ? '<em class="pos">' + V.esc(p.position) + '</em>' : '') +
          (p.authority_held !== null ? '<em>权' + p.authority_held + '</em>' : '') + '</span>';
      }).join('')
      : '<span class="muted">名单为空</span>';
  }

  function saveRoster() {
    var t = currentTask();
    if (!t) return;
    var people = C.parsePeople(document.getElementById('roster-edit').value);
    t.roster = people;
    closeModal();
    touch();
    toast('名单已更新（' + people.length + ' 人）');
  }

  /* ================================================================== */
  /* 责任位                                                              */
  /* ================================================================== */

  function addNode(stage) {
    var t = currentTask();
    if (!t) return;
    var target = stage || (t.stages[0] || 'execute');
    if (t.stages.indexOf(target) < 0) target = t.stages[0];
    var node = C.normalizeNodes([{
      stage: target,
      role: 'owner',
      holder: '',
      granularity: 'person',
      status: 'not_started',
      authority_required: C.ROLE_DEFAULT_REQUIRED.owner
    }], t)[0];
    t.nodes.push(node);
    state.ui.view = 'roles';
    touch();
    setTimeout(function () {
      var input = document.querySelector('[data-node-id="' + node.id + '"][data-field="holder"]');
      if (input) {
        input.focus();
        input.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }, 60);
  }

  function deleteNode(nodeId) {
    var t = currentTask();
    if (!t) return;
    var node = null;
    t.nodes.forEach(function (n) { if (n.id === nodeId) node = n; });
    if (!node) return;
    if (!window.confirm('删除这个责任位？')) return;
    t.nodes = t.nodes.filter(function (n) { return n.id !== nodeId; });
    touch();
    toast('已删除责任位');
  }

  function updateNodeField(nodeId, field, raw) {
    var t = currentTask();
    if (!t) return;
    var node = null;
    t.nodes.forEach(function (n) { if (n.id === nodeId) node = n; });
    if (!node) return;

    if (field === 'holder') node.holder = C.trim(raw);
    else if (field === 'role') node.role = C.roleKey(raw) || node.role;
    else if (field === 'granularity') node.granularity = C.granularityKey(raw) || node.granularity;
    else if (field === 'status') node.status = raw || 'not_started';
    else if (field === 'authority_required' || field === 'authority_held') {
      var n = raw === '' ? null : Math.round(Number(raw));
      node[field] = (n === null || !isFinite(n) || n < 1 || n > 5) ? null : n;
    } else if (field === 'expected_days' || field === 'actual_days') {
      var v = raw === '' ? null : Number(raw);
      node[field] = (v === null || !isFinite(v) || v < 0) ? null : v;
    }
    touch();
  }

  /* ================================================================== */
  /* 依赖边                                                              */
  /* ================================================================== */

  function edgeState(e) {
    if (e.ignored) return '已忽略';
    if (e.confirmed === false) return '已否决';
    if (e.source === 'inferred' && e.confirmed === null) return '待确认';
    return '已确认';
  }

  function openEdgeModal(edgeId) {
    var t = currentTask();
    if (!t) return;
    var e = null;
    (t.edges || []).forEach(function (x) { if (x.id === edgeId) e = x; });
    if (!e) return;
    var stageOptions = t.stages.map(function (s) {
      return '<option value="' + V.esc(s) + '">' + V.esc(C.stageLabelIn(t, s)) + '</option>';
    }).join('');

    var body = '<div id="form-errors" class="form-errors" hidden></div>' +
      '<div class="form-grid">' +
      '<label class="field"><span>从</span><select id="e-from">' + stageOptions + '</select></label>' +
      '<label class="field"><span>到</span><select id="e-to">' + stageOptions + '</select></label>' +
      '<label class="field"><span>类型</span><select id="e-type">' +
      C.EDGE_TYPES.map(function (x) { return '<option value="' + x.key + '">' + x.label + '</option>'; }).join('') +
      '</select></label>' +
      '<label class="field"><span>承诺天数</span><input id="e-days" type="number" min="0" step="0.5"></label>' +
      '<label class="field field-span2"><span>需要的产出物</span><input id="e-artifact" type="text" placeholder="例如：决策结论与资源授权"></label>' +
      '<label class="field"><span>来源</span><select id="e-source">' +
      C.EDGE_SOURCES.map(function (x) { return '<option value="' + x.key + '">' + x.label + '</option>'; }).join('') +
      '</select></label>' +
      '<label class="field"><span>置信度（推断边）</span><input id="e-confidence" type="number" min="0" max="1" step="0.05"></label>' +
      '<label class="field field-span2"><span>备注</span><input id="e-note" type="text"></label>' +
      '</div>' +
      '<p class="form-hint">反向的核心环节依赖会被标记为回退边（例如「审议 → 执行」）。</p>';

    openModal({
      title: '编辑依赖边',
      body: body,
      foot: '<button class="btn btn-ghost" data-action="close-modal" type="button">取消</button>' +
        '<button class="btn btn-primary" data-action="save-edge" data-id="' + V.esc(e.id) + '" type="button">保存</button>',
      size: 'md'
    });
    document.getElementById('e-from').value = e.from;
    document.getElementById('e-to').value = e.to;
    document.getElementById('e-type').value = e.type;
    document.getElementById('e-days').value = e.expected_days === null ? '' : e.expected_days;
    document.getElementById('e-artifact').value = e.artifact || '';
    document.getElementById('e-source').value = e.source;
    document.getElementById('e-confidence').value = e.confidence === null ? '' : e.confidence;
    document.getElementById('e-note').value = e.note || '';
  }

  function saveEdge(edgeId) {
    var t = currentTask();
    if (!t) return;
    var from = document.getElementById('e-from').value;
    var to = document.getElementById('e-to').value;
    if (from === to) {
      showFormErrors(['依赖边的起点和终点不能相同']);
      return;
    }
    var raw = C.normalizeEdges([{
      id: edgeId,
      from: from,
      to: to,
      type: document.getElementById('e-type').value,
      expected_days: document.getElementById('e-days').value === '' ? undefined : Number(document.getElementById('e-days').value),
      artifact: document.getElementById('e-artifact').value,
      source: document.getElementById('e-source').value,
      confidence: document.getElementById('e-confidence').value === '' ? undefined : Number(document.getElementById('e-confidence').value),
      note: document.getElementById('e-note').value
    }], t)[0];

    if (!raw) {
      showFormErrors(['依赖边数据不完整']);
      return;
    }
    var idx = -1;
    t.edges.forEach(function (x, i) { if (x.id === edgeId) idx = i; });
    if (idx >= 0) t.edges[idx] = raw;
    closeModal();
    touch();
    toast('依赖边已更新');
  }

  function addEdge() {
    var t = currentTask();
    if (!t) return;
    if (t.stages.length < 2) {
      toast('至少需要两个环节才能添加依赖边', 'warn');
      return;
    }
    var from = t.stages[0];
    var to = t.stages[1];
    var existing = (t.edges || []).some(function (e) { return e.from === from && e.to === to && !e.fallback; });
    if (existing) {
      toast('这两个环节之间已经有依赖边了', 'warn');
      return;
    }
    var e = C.normalizeEdges([{
      id: C.uid('edge'),
      from: from,
      to: to,
      type: 'deliver',
      source: 'structure',
      confidence: 1,
      confirmed: true
    }], t)[0];
    t.edges.push(e);
    touch();
    setTimeout(function () { openEdgeModal(e.id); }, 30);
  }

  function updateEdgeFlag(edgeId, action, value) {
    var t = currentTask();
    if (!t) return;
    var e = null;
    (t.edges || []).forEach(function (x) { if (x.id === edgeId) e = x; });
    if (!e) return;

    if (action === 'confirm-edge') {
      e.confirmed = value === 'null' ? null : (value === 'true');
      e.ignored = false;
    } else if (action === 'ignore-edge') {
      e.ignored = value === 'true';
    } else if (action === 'delete-edge') {
      if (!window.confirm('删除这条依赖边？')) return;
      t.edges = t.edges.filter(function (x) { return x.id !== edgeId; });
      touch();
      toast('依赖边已删除');
      return;
    }
    touch();
    var label = action === 'delete-edge' ? '已删除' :
      (action === 'ignore-edge' ? (e.ignored ? '已忽略' : '已恢复') :
        (e.confirmed === false ? '已否决：这条依赖不再参与计算' : (e.confirmed === null ? '已重置为待确认' : '已确认')));
    toast(label);
  }

  function syncGrammar() {
    var t = currentTask();
    if (!t) return;
    var r = C.ensureGrammarEdges(t);
    touch();
    toast(r.added || r.removed
      ? '默认依赖边已同步：新增 ' + r.added + ' 条，清理 ' + r.removed + ' 条'
      : '默认依赖边已经是完整的');
  }

  /* ================================================================== */
  /* 矩阵单元格                                                          */
  /* ================================================================== */

  function openMatrixCell(holder, stage) {
    var byDept = state.ui.matrixBy === 'dept';
    var scopeAll = state.ui.matrixScope === 'all';
    var tasks = scopeAll ? state.tasks : [currentTask()].filter(Boolean);
    var items = [];
    tasks.forEach(function (t) {
      (t.nodes || []).forEach(function (n) {
        var isUnassigned = !C.trim(n.holder);
        var match = byDept
          ? (C.trim(n.dept) || '未标注部门') === holder
          : (isUnassigned
            ? holder === '未指派（空位）'
            : C.keyOfHolder(n.holder) === C.keyOfHolder(holder));
        if (match && n.stage === stage) items.push({ task: t, node: n });
      });
    });
    if (!items.length) return;

    var body = '<div class="cell-list">' + items.map(function (x) {
      return '<div class="cell-row">' +
        '<div class="cell-row-main"><strong>' + V.esc(x.node.holder || '未指派') + '</strong>' +
        '<span class="type-tag">' + C.roleLabel(x.node.role) + '</span>' +
        '<span class="muted">' + C.statusLabel(x.node.status) + '</span></div>' +
        '<div class="cell-row-sub">' + V.esc(x.task.title) + ' · ' + C.stageLabel(stage) +
        (x.node.dept ? ' · ' + V.esc(x.node.dept) : '') + '</div>' +
        '<div class="cell-row-meta">' +
        (x.node.authority_required !== null ? '<span>需 ' + C.authorityLabel(x.node.authority_required) + '</span>' : '') +
        (x.node.authority_held !== null ? '<span>持 ' + C.authorityLabel(x.node.authority_held) + '</span>' : '') +
        (x.node.expected_days !== null ? '<span>承诺 ' + x.node.expected_days + ' 天</span>' : '') +
        '</div>' +
        '<button class="mini-btn" data-action="goto-node" data-task="' + V.esc(x.task.id) + '" data-id="' + V.esc(x.node.id) + '" type="button">去编辑</button>' +
        '</div>';
    }).join('') + '</div>';

    openModal({
      title: (byDept ? '部门 · ' : '') + holder + ' · ' + C.stageLabel(stage),
      body: body,
      foot: '<button class="btn btn-ghost" data-action="close-modal" type="button">关闭</button>',
      size: 'md'
    });
  }

  function gotoNode(taskId, nodeId) {
    closeModal();
    state.ui.selectedTaskId = taskId;
    state.ui.view = 'roles';
    render();
    setTimeout(function () {
      var input = document.querySelector('[data-node-id="' + nodeId + '"][data-field="holder"]');
      if (input) {
        input.scrollIntoView({ block: 'center', behavior: 'smooth' });
        input.focus();
      }
    }, 80);
  }

  /* ================================================================== */
  /* 诊断反馈与定位                                                      */
  /* ================================================================== */

  function rateFinding(id, value) {
    if (!id || !value) return;
    if (state.feedback[id] === value) {
      delete state.feedback[id];
      toast('已撤销反馈');
    } else {
      state.feedback[id] = value;
      toast(value === 'agree' ? '已认可这条诊断' : '已标记不认可：它会进入你的评估集');
    }
    persist();
    render();
  }

  function locateFinding(id) {
    var f = null;
    (state.diag.findings || []).forEach(function (x) { if (x.id === id) f = x; });
    if (!f) return;
    state.ui.selectedFindingId = id;
    if (f.taskId) {
      state.ui.selectedTaskId = f.taskId;
      state.ui.view = 'structure';
      render();
      setTimeout(function () {
        var canvas = document.getElementById('dag-canvas');
        if (canvas) canvas.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 60);
    } else {
      state.ui.matrixScope = 'all';
      state.ui.view = 'matrix';
      render();
    }
  }

  /* ================================================================== */
  /* 设置 / AI / 数据                                                    */
  /* ================================================================== */

  function openSettings() {
    var ai = state.settings.ai;
    var body =
      '<div class="settings-section">' +
      '<h3>诊断阈值</h3>' +
      '<div class="form-grid">' +
      '<label class="field"><span>跨任务主责过载阈值</span>' +
      '<input id="s-threshold" type="number" min="2" max="10" value="' + state.settings.overloadThreshold + '">' +
      '<small>同一个人同时担任几个进行中任务的主责时报警，默认 3</small></label>' +
      '</div>' +
      '<button class="btn btn-soft btn-sm" data-action="save-settings" type="button">保存阈值</button>' +
      '</div>' +

      '<div class="settings-section">' +
      '<h3>AI 辅助抽取 <span class="beta">可选</span></h3>' +
      '<p class="settings-desc">模型只做 L1 阶段切分和 L2 责任位实例化，诊断层永远不交给模型。' +
      '推荐“复制提示词 → 任意模型 → 粘贴 JSON”的离线通道；API 通道受浏览器跨域限制，失败时请用复制粘贴。</p>' +
      '<div class="settings-actions">' +
      '<button class="btn btn-soft" data-action="open-prompt" type="button">生成抽取提示词</button>' +
      '<button class="btn btn-soft" data-action="open-json" type="button">粘贴模型返回 JSON</button>' +
      '</div>' +
      '<details class="ai-config"><summary>配置 API 通道（可选）</summary>' +
      '<div class="form-grid">' +
      '<label class="field field-span2"><span>Base URL</span>' +
      '<input id="s-ai-base" type="text" placeholder="https://api.deepseek.com/v1" value="' + V.esc(ai.baseUrl) + '"></label>' +
      '<label class="field"><span>模型</span><input id="s-ai-model" type="text" value="' + V.esc(ai.model) + '"></label>' +
      '<label class="field"><span>API Key</span><input id="s-ai-key" type="password" value="' + V.esc(ai.apiKey) + '" autocomplete="off"></label>' +
      '</div>' +
      '<p class="form-hint">Key 只保存在本机浏览器，不加密。公开机器上不要填写。</p>' +
      '<button class="btn btn-soft btn-sm" data-action="save-ai" type="button">保存 API 配置</button>' +
      '</details>' +
      '</div>' +

      '<div class="settings-section">' +
      '<h3>数据</h3>' +
      '<p class="settings-desc">全部数据保存在本机浏览器（localStorage），不会上传。换电脑请用导出/导入。</p>' +
      '<div class="settings-actions">' +
      '<button class="btn btn-soft" data-action="export-all" type="button">导出全部 JSON</button>' +
      '<button class="btn btn-soft" data-action="trigger-import" type="button">导入 JSON</button>' +
      '<button class="btn btn-soft" data-action="load-samples" type="button">载入示例</button>' +
      '<button class="btn btn-danger-ghost" data-action="clear-data" type="button">清空全部数据</button>' +
      '</div>' +
      '</div>' +

      '<div class="settings-section about">' +
      '<h3>设计约束</h3>' +
      '<ul class="about-list">' +
      '<li><b>结构词表封闭</b>：7 环节、5 责任位、4 依赖边、4 主体粒度；业务名词开放。</li>' +
      '<li><b>空阶段合法</b>：允许环节缺失，系统不会为了好看强制补全。</li>' +
      '<li><b>能力可降级</b>：没有时间戳就不做时间诊断，没有授权等级就不判断有责无权。</li>' +
      '<li><b>诊断层不训练</b>：六类规则是确定性计算，同一份数据永远得到同一份报告。</li>' +
      '<li><b>评估标准</b>：结构认可率，而不是预测准确率；每条推断边都能被确认或否决。</li>' +
      '</ul>' +
      '<p class="about-version">责任结构诊断器 v' + C.VERSION + ' · schema v' + C.SCHEMA_VERSION + '</p>' +
      '</div>';

    openModal({
      title: '设置与数据',
      body: body,
      foot: '<button class="btn btn-ghost" data-action="close-modal" type="button">关闭</button>',
      size: 'lg'
    });
  }

  function saveSettings() {
    var v = Number(document.getElementById('s-threshold').value);
    state.settings.overloadThreshold = isFinite(v) && v >= 2 ? Math.round(v) : 3;
    persist();
    closeModal();
    render();
    toast('阈值已保存');
  }

  function saveAI() {
    state.settings.ai = {
      baseUrl: C.trim(document.getElementById('s-ai-base').value),
      model: C.trim(document.getElementById('s-ai-model').value) || 'deepseek-chat',
      apiKey: C.trim(document.getElementById('s-ai-key').value)
    };
    persist();
    toast('API 配置已保存');
  }

  /* ------------------------------------------------------------------ */
  /* AI 抽取提示词                                                       */
  /* ------------------------------------------------------------------ */

  function buildPrompt(description, people) {
    var L = [];
    L.push('你是「责任结构抽取器」。把任务描述映射到一套封闭词表，只输出一个 JSON 对象，不要解释，不要 markdown 代码块。');
    L.push('');
    L.push('## 封闭词表（必须使用 key，禁止自创）');
    L.push('环节 stages：' + C.STAGES.map(function (s) { return s.key + '=' + s.label; }).join('，'));
    L.push('责任位 roles：' + C.ROLES.map(function (r) { return r.key + '=' + r.label; }).join('，'));
    L.push('依赖边类型 type：' + C.EDGE_TYPES.map(function (e) { return e.key + '=' + e.label; }).join('，'));
    L.push('责任主体粒度 granularity：' + C.GRANULARITIES.map(function (g) { return g.key + '=' + g.label; }).join('，'));
    L.push('节点状态 status：' + C.NODE_STATUS.map(function (s) { return s.key + '=' + s.label; }).join('，'));
    L.push('');
    L.push('## 硬约束');
    L.push('1. 允许环节缺失。只保留任务描述里真实存在的环节，不要为了完整而补环节。');
    L.push('2. 每个环节最多一个 owner（主责）；映射不上时 holder 写空字符串，不要编造人名。');
    L.push('3. 只能使用上面的词表；出现词表外的值视为错误。');
    L.push('4. 推断出来的依赖边必须 source="inferred"，confidence 取 0-1，confirmed=null。');
    L.push('5. 语法默认边不用输出（系统会自动补齐），只输出结构边和推断边。');
    L.push('6. 不要输出任何诊断结论，只输出责任结构。');
    L.push('7. stages 数组的顺序就是流程顺序；不要把「审议」强行放到「决策」之后，例如法定咨询可以先于委员会决定。');
    L.push('');
    L.push('## 输出 JSON 结构');
    L.push('{');
    L.push('  "title": "任务标题",');
    L.push('  "domain_tag": "采购/研发/招聘/法务/市场等自由标签",');
    L.push('  "status": "active",');
    L.push('  "started_at": "YYYY-MM-DD 或 null",');
    L.push('  "deadline": "YYYY-MM-DD 或 null",');
    L.push('  "stages": ["initiate", "decide"],');
    L.push('  "roster": [{"name":"", "position":"", "dept":"", "authority_held":3}],');
    L.push('  "nodes": [{"stage":"execute","role":"owner","holder":"","granularity":"person","authority_required":3,"authority_held":3,"expected_days":5,"actual_days":null,"status":"in_progress","started_at":null,"completed_at":null,"note":""}],');
    L.push('  "edges": [{"from":"decide","to":"execute","type":"decision","artifact":"","expected_days":5,"source":"inferred","confidence":0.6,"confirmed":null}]');
    L.push('}');
    L.push('');
    L.push('## 任务描述');
    L.push(description || '（空）');
    L.push('');
    L.push('## 人员名单（可能为空；格式：姓名 | 岗位/部门 | 权限等级 1-5）');
    L.push(people || '（空）');
    L.push('');
    L.push('只输出 JSON。');
    return L.join('\n');
  }

  function openPromptModal() {
    var t = currentTask();
    var desc = t ? [t.title, t.note].filter(Boolean).join('\n\n') : '';
    var people = t ? rosterText(t) : '';
    var body = '<div class="prompt-grid">' +
      '<label class="field"><span>任务描述（可编辑）</span>' +
      '<textarea id="p-desc" rows="8" placeholder="把任务目标、涉及的人、已知的节点和先后关系写清楚。">' + V.esc(desc) + '</textarea></label>' +
      '<label class="field"><span>人员名单（可空）</span>' +
      '<textarea id="p-people" rows="8" placeholder="王敏 | 行政专员 | 3">' + V.esc(people) + '</textarea></label>' +
      '</div>' +
      '<div class="settings-actions"><button class="btn btn-soft" data-action="generate-prompt" type="button">生成提示词</button>' +
      '<button class="btn btn-ghost" data-action="run-api" type="button">用已配置的 API 直接抽取</button></div>' +
      '<label class="field"><span>提示词 / 模型返回的 JSON</span>' +
      '<textarea id="p-result" rows="14" spellcheck="false" placeholder="点“生成提示词”，把内容复制给任意模型；模型返回的 JSON 会显示在这里。"></textarea></label>' +
      '<div class="settings-actions"><button class="btn btn-ghost" data-action="copy-result" type="button">复制</button>' +
      '<button class="btn btn-primary" data-action="use-result" type="button">把这段 JSON 作为任务导入</button></div>' +
      '<p class="form-hint" id="p-status"></p>';
    openModal({ title: 'AI 辅助抽取（L1 + L2）', body: body, foot: '<button class="btn btn-ghost" data-action="close-modal" type="button">关闭</button>', size: 'lg' });
  }

  function generatePrompt() {
    var desc = document.getElementById('p-desc').value;
    var people = document.getElementById('p-people').value;
    document.getElementById('p-result').value = buildPrompt(desc, people);
    document.getElementById('p-status').textContent = '提示词已生成。复制给任意模型，再把返回的 JSON 粘回这里。';
  }

  function copyResult() {
    var ta = document.getElementById('p-result');
    if (!ta || !ta.value) {
      toast('没有可复制的内容', 'warn');
      return;
    }
    copyText(ta.value).then(function () {
      toast('已复制');
    }).catch(function () {
      ta.select();
      toast('已选中，请按 Ctrl+C 复制');
    });
  }

  function useResult() {
    var text = document.getElementById('p-result').value;
    importTaskJSON(text, 'prompt');
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        ta.remove();
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (e) {
        reject(e);
      }
    });
  }

  async function runApi() {
    var ai = state.settings.ai;
    var status = document.getElementById('p-status');
    if (!ai.baseUrl || !ai.apiKey) {
      status.textContent = '还没有配置 API。先在设置里填写 Base URL 和 Key，或用复制粘贴通道。';
      return;
    }
    var prompt = document.getElementById('p-result').value || buildPrompt(
      document.getElementById('p-desc').value,
      document.getElementById('p-people').value
    );
    document.getElementById('p-result').value = prompt;
    status.textContent = '正在调用 ' + ai.baseUrl + ' …';
    try {
      var res = await fetch(ai.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + ai.apiKey
        },
        body: JSON.stringify({
          model: ai.model || 'deepseek-chat',
          temperature: 0,
          messages: [
            { role: 'system', content: '你是责任结构抽取器，只输出合法 JSON。' },
            { role: 'user', content: prompt }
          ],
          response_format: { type: 'json_object' }
        })
      });
      if (!res.ok) {
        var errText = '';
        try { errText = (await res.text()).slice(0, 300); } catch (e) { errText = ''; }
        throw new Error('HTTP ' + res.status + (errText ? '：' + errText : ''));
      }
      var data = await res.json();
      var content = data && data.choices && data.choices[0] &&
        data.choices[0].message && data.choices[0].message.content;
      if (!content) throw new Error('响应里没有 content');
      document.getElementById('p-result').value = content;
      status.textContent = '已返回。确认 JSON 无误后点“把这段 JSON 作为任务导入”。';
    } catch (e) {
      status.textContent = '调用失败：' + (e && e.message ? e.message : e) +
        '。常见原因是浏览器跨域限制或 Key/地址不正确；请改用复制粘贴通道。';
    }
  }

  /* ------------------------------------------------------------------ */
  /* JSON 导入                                                           */
  /* ------------------------------------------------------------------ */

  function openJsonModal() {
    var body = '<label class="field"><span>粘贴模型返回的 JSON（单个任务、数组，或 {tasks:[...]} 都可以）</span>' +
      '<textarea id="j-input" rows="14" spellcheck="false" placeholder=\'{"title":"...","stages":["initiate","execute"],"nodes":[...],"edges":[...]}\'></textarea></label>' +
      '<div id="j-preview" class="json-preview"></div>';
    openModal({
      title: '粘贴模型返回 JSON',
      body: body,
      foot: '<button class="btn btn-ghost" data-action="close-modal" type="button">取消</button>' +
        '<button class="btn btn-soft" data-action="preview-json" type="button">校验并预览</button>' +
        '<button class="btn btn-primary" data-action="apply-json" type="button">导入</button>',
      size: 'lg'
    });
  }

  function parseTaskPayload(text) {
    var data = JSON.parse(text);
    var list;
    if (Array.isArray(data)) list = data;
    else if (data && Array.isArray(data.tasks)) list = data.tasks;
    else if (data && data.task) list = [data.task];
    else list = [data];
    return list;
  }

  function prepareTasks(text) {
    var list = parseTaskPayload(text);
    var out = [];
    var errors = [];
    list.forEach(function (raw) {
      if (!raw || typeof raw !== 'object') {
        errors.push('存在不是对象的任务');
        return;
      }
      var t = C.normalizeTask(raw);
      C.ensureGrammarEdges(t);
      var v = C.validateTask(t);
      if (!v.ok) {
        errors.push('「' + (t.title || '未命名') + '」：' + v.errors.map(function (e) { return e.message; }).join('；'));
      } else {
        out.push(t);
      }
    });
    return { tasks: out, errors: errors };
  }

  function previewJson() {
    var box = document.getElementById('j-preview');
    var text = document.getElementById('j-input').value;
    if (!text.trim()) {
      box.innerHTML = '<span class="muted">先粘贴 JSON。</span>';
      return;
    }
    var prepared;
    try {
      prepared = prepareTasks(text);
    } catch (e) {
      box.innerHTML = '<div class="json-error">JSON 解析失败：' + V.esc(e.message) + '</div>';
      return;
    }
    if (!prepared.tasks.length) {
      box.innerHTML = '<div class="json-error">无法导入：<ul>' +
        prepared.errors.map(function (e) { return '<li>' + V.esc(e) + '</li>'; }).join('') + '</ul></div>';
      return;
    }
    box.innerHTML = '<div class="json-ok">校验通过，可导入 ' + prepared.tasks.length + ' 个任务：</div>' +
      prepared.tasks.map(function (t) {
        return '<div class="json-task"><strong>' + V.esc(t.title) + '</strong>' +
          '<span>' + t.stages.length + ' 环节 · ' + t.nodes.length + ' 责任位 · ' + t.edges.length + ' 依赖边</span>' +
          '<span class="muted">' + t.stages.map(C.stageLabel).join(' → ') + '</span></div>';
      }).join('') +
      (prepared.errors.length ? '<div class="json-error">另有一些任务无法导入：<ul>' +
        prepared.errors.map(function (e) { return '<li>' + V.esc(e) + '</li>'; }).join('') + '</ul></div>' : '');
  }

  function applyJson() {
    var text = document.getElementById('j-input').value;
    importTaskJSON(text, 'json');
  }

  function importTaskJSON(text, after) {
    var prepared;
    try {
      prepared = prepareTasks(text);
    } catch (e) {
      toast('JSON 解析失败：' + e.message, 'error');
      return;
    }
    if (!prepared.tasks.length) {
      toast('没有可导入的任务：' + (prepared.errors[0] || '未知错误'), 'error');
      return;
    }
    prepared.tasks.forEach(function (t) {
      var idx = -1;
      state.tasks.forEach(function (x, i) { if (x.id === t.id) idx = i; });
      if (idx >= 0) state.tasks[idx] = t;
      else state.tasks.push(t);
    });
    state.ui.selectedTaskId = prepared.tasks[0].id;
    state.ui.view = 'roles';
    closeModal();
    touch();
    toast('已导入 ' + prepared.tasks.length + ' 个任务' + (after === 'prompt' ? '，请检查责任位后保存' : ''));
  }

  /* ------------------------------------------------------------------ */
  /* 导出 / 导入 / 清空                                                  */
  /* ------------------------------------------------------------------ */

  function exportAll() {
    var payload = {
      app: 'resp-graph',
      version: 1,
      exportedAt: new Date().toISOString(),
      tasks: state.tasks,
      // 导出不携带 API Key
      settings: {
        overloadThreshold: state.settings.overloadThreshold,
        ai: { baseUrl: state.settings.ai.baseUrl, model: state.settings.ai.model, apiKey: '' }
      },
      feedback: state.feedback
    };
    var stamp = C.todayISO();
    ResStore.download('责任结构诊断-' + stamp + '.json', JSON.stringify(payload, null, 2));
    toast('已导出 ' + state.tasks.length + ' 个任务');
  }

  function triggerImport() {
    document.getElementById('file-import').click();
  }

  function handleFile(file) {
    ResStore.readFile(file, function (text) {
      var data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        toast('文件不是合法 JSON', 'error');
        return;
      }
      var tasks = [];
      if (Array.isArray(data)) tasks = data;
      else if (data && Array.isArray(data.tasks)) tasks = data.tasks;
      if (!tasks.length) {
        toast('文件里没有 tasks', 'error');
        return;
      }
      var imported = 0;
      var failed = 0;
      tasks.forEach(function (raw) {
        var t = C.normalizeTask(raw);
        C.ensureGrammarEdges(t);
        var v = C.validateTask(t);
        if (!v.ok) {
          failed += 1;
          return;
        }
        var idx = -1;
        state.tasks.forEach(function (x, i) { if (x.id === t.id) idx = i; });
        if (idx >= 0) state.tasks[idx] = t;
        else state.tasks.push(t);
        imported += 1;
      });
      if (data && data.settings) state.settings = mergeSettings(data.settings);
      if (data && data.feedback) state.feedback = data.feedback;
      if (imported && !state.ui.selectedTaskId) state.ui.selectedTaskId = state.tasks[0].id;
      closeModal();
      touch();
      toast('导入 ' + imported + ' 个任务' + (failed ? '，' + failed + ' 个未通过校验' : ''));
    }, function (e) {
      toast('读取失败：' + e.message, 'error');
    });
  }

  function clearData() {
    if (!window.confirm('清空全部任务、反馈和设置？该操作不可撤销，建议先导出。')) return;
    state.tasks = [];
    state.feedback = {};
    state.settings = defaultSettings();
    state.acceptanceCache = null;
    state.ui.selectedTaskId = null;
    state.ui.selectedFindingId = null;
    ResStore.clear();
    closeModal();
    render();
    toast('已清空');
  }

  /* ================================================================== */
  /* 事件委托                                                            */
  /* ================================================================== */

  function bindEvents() {
    document.addEventListener('click', function (e) {
      var trigger = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!trigger) return;
      var tag = trigger.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      handleAction(trigger, e);
    });

    document.addEventListener('change', function (e) {
      var target = e.target;
      if (!target || !target.getAttribute) return;

      if (target.hasAttribute('data-field') && target.hasAttribute('data-node-id')) {
        updateNodeField(target.getAttribute('data-node-id'), target.getAttribute('data-field'), target.value);
        return;
      }
      if (target.getAttribute('data-action')) {
        handleAction(target, e);
      }
    });

    document.addEventListener('input', function (e) {
      var target = e.target;
      if (!target) return;
      if (target.id === 'task-search') {
        clearTimeout(bindEvents._searchTimer);
        bindEvents._searchTimer = setTimeout(function () {
          state.ui.search = target.value;
          renderTaskList(state.diag || getDiag());
        }, 140);
      } else if (target.id === 'f-roster') {
        updateRosterPreview();
      } else if (target.id === 'roster-edit') {
        updateRosterPreviewFrom('roster-edit');
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var root = document.getElementById('modal-root');
        if (root && !root.hidden) {
          closeModal();
        } else if (state.ui.zen) {
          state.ui.zen = false;
          render();
        }
      }
    });

    // 经典画布交互：滚轮缩放（以鼠标位置为锚点）
    document.addEventListener('wheel', function (e) {
      var wrap = e.target.closest ? e.target.closest('.dag-scroll') : null;
      if (!wrap || !state.dagSize) return;
      e.preventDefault();

      var oldZoom = state.ui.dagZoom || 1;
      var step = e.deltaY > 0 ? -0.08 : 0.08;
      var next = Math.max(0.4, Math.min(2, Math.round((oldZoom + step) * 100) / 100));
      if (next === oldZoom) return;

      var rect = wrap.getBoundingClientRect();
      var mx = e.clientX - rect.left;
      var my = e.clientY - rect.top;
      var contentX = (wrap.scrollLeft + mx) / oldZoom;
      var contentY = (wrap.scrollTop + my) / oldZoom;

      state.ui.dagZoom = next;
      render();

      var nextWrap = document.querySelector('.dag-scroll');
      if (nextWrap) {
        nextWrap.scrollLeft = contentX * next - mx;
        nextWrap.scrollTop = contentY * next - my;
      }
    }, { passive: false });

    // 拖拽平移
    document.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      var wrap = e.target.closest ? e.target.closest('.dag-scroll') : null;
      if (!wrap) return;
      if (e.target.closest('.dag-node') || e.target.closest('[data-edge-id]')) return;
      dagDrag = { wrap: wrap, x: e.clientX, y: e.clientY, sl: wrap.scrollLeft, st: wrap.scrollTop };
      wrap.classList.add('is-dragging');
    });

    document.addEventListener('mousemove', function (e) {
      if (!dagDrag) return;
      dagDrag.wrap.scrollLeft = dagDrag.sl - (e.clientX - dagDrag.x);
      dagDrag.wrap.scrollTop = dagDrag.st - (e.clientY - dagDrag.y);
    });

    document.addEventListener('mouseup', function () {
      if (!dagDrag) return;
      dagDrag.wrap.classList.remove('is-dragging');
      dagDrag = null;
    });

    window.addEventListener('hashchange', function () {
      var h = (location.hash || '').replace('#', '');
      if (['structure', 'roles', 'report', 'matrix', 'acceptance'].indexOf(h) >= 0 && h !== state.ui.view) {
        state.ui.view = h;
        state.ui.selectedFindingId = null;
        render();
      }
    });

    document.getElementById('task-filter').addEventListener('change', function (e) {
      state.ui.filter = e.target.value;
      renderTaskList(state.diag || getDiag());
    });

    document.getElementById('btn-new').addEventListener('click', function () {
      openTaskModal(null, true);
    });

    document.getElementById('tabs').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.tab') : null;
      if (!btn) return;
      state.ui.view = btn.getAttribute('data-view');
      state.ui.selectedFindingId = null;
      render();
    });

    document.getElementById('btn-settings').addEventListener('click', openSettings);

    var langBtn = document.getElementById('btn-lang');
    if (langBtn) {
      langBtn.addEventListener('click', function () {
        I.toggle();
        render();
      });
    }

    document.getElementById('btn-samples').addEventListener('click', function () {
      if (state.tasks.length && !window.confirm('载入示例会覆盖同名的示例任务，但保留你自己新建的任务。继续？')) return;
      loadSamples();
      if (!state.ui.selectedTaskId && state.tasks.length) state.ui.selectedTaskId = state.tasks[0].id;
    });

    document.getElementById('btn-import').addEventListener('click', triggerImport);
    document.getElementById('btn-export').addEventListener('click', exportAll);

    document.getElementById('file-import').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (file) handleFile(file);
      e.target.value = '';
    });

    document.addEventListener('click', function (e) {
      if (!e.target.closest) return;
      // 按钮/链接有自己的 data-action，不要再当成“点击节点/边”处理
      if (e.target.closest('[data-action]')) return;
      var node = e.target.closest('.dag-node');
      if (node) {
        var id = node.getAttribute('data-node-id');
        gotoNode(state.ui.selectedTaskId, id);
        return;
      }
      var edge = e.target.closest('[data-edge-id]');
      if (edge) {
        openEdgeModal(edge.getAttribute('data-edge-id'));
      }
    });
  }

  function handleAction(el, evt) {
    var action = el.getAttribute('data-action');
    var id = el.getAttribute('data-id');
    var value = el.getAttribute('data-value');
    var stage = el.getAttribute('data-stage');

    switch (action) {
      case 'select-task':
        state.ui.selectedTaskId = id;
        state.ui.selectedFindingId = null;
        if (state.ui.view === 'acceptance') state.ui.view = 'report';
        render();
        break;
      case 'new-task':
        openTaskModal(null, true);
        break;
      case 'edit-task':
        openTaskModal(currentTask(), false);
        break;
      case 'duplicate-task':
        duplicateTask();
        break;
      case 'delete-task':
        deleteTask();
        break;
      case 'save-task':
        saveTask(el.getAttribute('data-new') === '1');
        break;
      case 'stage-move':
        moveStage(el.getAttribute('data-stage'), el.getAttribute('data-dir'));
        break;
      case 'stage-add':
        addStage(el.getAttribute('data-stage'));
        break;
      case 'stage-remove':
        removeStage(el.getAttribute('data-stage'));
        break;
      case 'stage-add-custom':
        addCustomStage();
        break;
      case 'add-node':
        addNode(stage);
        break;
      case 'delete-node':
        deleteNode(id);
        break;
      case 'edit-roster':
        openRosterModal();
        break;
      case 'save-roster':
        saveRoster();
        break;
      case 'add-edge':
        addEdge();
        break;
      case 'save-edge':
        saveEdge(id);
        break;
      case 'delete-edge':
      case 'ignore-edge':
      case 'confirm-edge':
        updateEdgeFlag(id, action, value);
        break;
      case 'sync-grammar':
        syncGrammar();
        break;
      case 'zoom-in':
        state.ui.dagZoom = Math.min(2, Math.round((state.ui.dagZoom + 0.1) * 10) / 10);
        render();
        break;
      case 'zoom-out':
        state.ui.dagZoom = Math.max(0.5, Math.round((state.ui.dagZoom - 0.1) * 10) / 10);
        render();
        break;
      case 'zoom-fit':
        var wrap = document.querySelector('.dag-scroll');
        if (wrap && state.dagSize && state.dagSize.width) {
          var fitW = (wrap.clientWidth - 24) / state.dagSize.width;
          var fitH = state.dagSize.height ? (wrap.clientHeight - 24) / state.dagSize.height : 1.4;
          var fit = Math.min(fitW, fitH, 1.4);
          state.ui.dagZoom = Math.max(0.4, Math.min(2, Math.round(fit * 20) / 20));
          render();
        }
        break;
      case 'toggle-zen':
        state.ui.zen = !state.ui.zen;
        render();
        if (state.ui.zen) {
          // 进入专注时自动缩放到整棵树可见，之后仍可手动放大
          setTimeout(function () {
            var wrap = document.querySelector('.dag-scroll');
            if (wrap && state.dagSize && state.dagSize.width) {
              var fw = (wrap.clientWidth - 24) / state.dagSize.width;
              var fh = state.dagSize.height ? (wrap.clientHeight - 24) / state.dagSize.height : 1.4;
              var f = Math.min(fw, fh, 1.4);
              state.ui.dagZoom = Math.max(0.4, Math.min(2, Math.round(f * 20) / 20));
              render();
            }
          }, 60);
        }
        break;
      case 'toggle-ignored':
        state.ui.showIgnored = el.checked;
        render();
        break;
      case 'matrix-cell':
        openMatrixCell(el.getAttribute('data-holder'), el.getAttribute('data-stage'));
        break;
      case 'matrix-scope':
        state.ui.matrixScope = value;
        render();
        break;
      case 'matrix-by':
        state.ui.matrixBy = value;
        render();
        break;
      case 'goto-node':
        gotoNode(el.getAttribute('data-task'), id);
        break;
      case 'rate-finding':
        rateFinding(id, value);
        break;
      case 'locate-finding':
        locateFinding(id);
        break;
      case 'rerun-diagnose':
        render();
        toast('已按当前数据重新诊断');
        break;
      case 'rerun-acceptance':
        state.acceptanceCache = null;
        render();
        toast('已重新运行验收');
        break;
      case 'report-scope':
        state.ui.reportScope = value;
        render();
        break;
      case 'report-severity':
        state.ui.reportSeverity = el.value;
        render();
        break;
      case 'report-type':
        state.ui.reportType = el.value;
        render();
        break;
      case 'report-hide-handled':
        state.ui.reportHideHandled = el.checked;
        render();
        break;
      case 'load-samples':
        loadSamples();
        break;
      case 'open-settings':
        openSettings();
        break;
      case 'save-settings':
        saveSettings();
        break;
      case 'save-ai':
        saveAI();
        break;
      case 'open-prompt':
        openPromptModal();
        break;
      case 'generate-prompt':
        generatePrompt();
        break;
      case 'open-json':
        openJsonModal();
        break;
      case 'copy-result':
        copyResult();
        break;
      case 'use-result':
        useResult();
        break;
      case 'run-api':
        runApi();
        break;
      case 'preview-json':
        previewJson();
        break;
      case 'apply-json':
        applyJson();
        break;
      case 'export-all':
        exportAll();
        break;
      case 'trigger-import':
        triggerImport();
        break;
      case 'clear-data':
        clearData();
        break;
      case 'close-modal':
        closeModal();
        break;
      case 'switch-view':
        state.ui.view = value;
        render();
        break;
      default:
        break;
    }
  }

  /* ================================================================== */

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
