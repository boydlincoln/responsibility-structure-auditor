/*!
 * 责任结构诊断器 · 纵向责任树
 * ---------------------------------------------------------------
 * 布局：流程容器居中，回退边与旁路依赖分别走左右两侧通道。
 * 主干：相邻环节的依赖走中间竖线。
 * 缩放：由调用方传入 zoom，整体等比缩放。
 */
(function (root) {
  'use strict';

  var C = root.RespCore;
  var NS = 'http://www.w3.org/2000/svg';

  var ROLE_COLOR = {
    owner: '#4f46e5',
    approver: '#d97706',
    collaborator: '#0891b2',
    informed: '#64748b',
    support: '#059669'
  };

  var EDGE_COLOR = {
    deliver: '#3b82f6',
    decision: '#f59e0b',
    info: '#94a3b8',
    resource: '#10b981'
  };

  var STAGE_ACCENT = {
    initiate: '#6366f1',
    decide: '#f59e0b',
    execute: '#3b82f6',
    review: '#8b5cf6',
    accept: '#10b981',
    support: '#14b8a6',
    inform: '#94a3b8'
  };

  var CUSTOM_ACCENTS = ['#ec4899', '#0ea5e9', '#f97316', '#8b5cf6', '#14b8a6', '#84cc16'];

  function accentFor(task, stage) {
    if (STAGE_ACCENT[stage]) return STAGE_ACCENT[stage];
    var custom = (task.stages || []).filter(function (s) { return !C.STAGE_MAP[s]; });
    var i = custom.indexOf(stage);
    return CUSTOM_ACCENTS[(i < 0 ? 0 : i) % CUSTOM_ACCENTS.length];
  }

  var NODE_W = 176;
  var NODE_H = 64;
  var NODE_GAP = 14;
  var NODE_ROW_GAP = 12;
  var MAX_COLS = 3;
  var LABEL_H = 30;
  var PAD = 30;
  var LEFT_CH = 100;
  var RIGHT_CH = 100;
  var MIN_ROW_W = 300;
  var BOX_PAD_X = 14;
  var BOX_PAD_Y = 12;
  var ROW_GAP = 56;
  var TOP = 18;

  function el(name, attrs) {
    var node = document.createElementNS(NS, name);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (attrs[k] === null || attrs[k] === undefined) return;
        node.setAttribute(k, attrs[k]);
      });
    }
    return node;
  }

  function txt(x, y, str, cls, extra) {
    var t = el('text', Object.assign({ x: x, y: y, class: cls || '' }, extra || {}));
    t.textContent = str;
    return t;
  }

  function truncate(str, n) {
    var s = String(str || '');
    return s.length > n ? s.slice(0, n - 1) + '\u2026' : s;
  }

  function markerDefs() {
    var defs = el('defs');
    var colors = {
      deliver: EDGE_COLOR.deliver,
      decision: EDGE_COLOR.decision,
      info: EDGE_COLOR.info,
      resource: EDGE_COLOR.resource,
      fallback: '#dc2626',
      pending: '#d97706',
      muted: '#cbd5e1'
    };
    Object.keys(colors).forEach(function (key) {
      var m = el('marker', {
        id: 'dag-arrow-' + key,
        viewBox: '0 0 10 10',
        refX: '9',
        refY: '5',
        markerWidth: '7',
        markerHeight: '7',
        orient: 'auto-start-reverse'
      });
      m.appendChild(el('path', { d: 'M0,0 L10,5 L0,10 z', fill: colors[key] }));
      defs.appendChild(m);
    });
    return defs;
  }

  function edgeVisual(e) {
    if (e.ignored) return { color: '#cbd5e1', marker: 'muted', dash: '2 5', opacity: 0.5 };
    if (e.confirmed === false) return { color: '#cbd5e1', marker: 'muted', dash: '2 4', opacity: 0.55 };
    if (e.fallback) return { color: '#dc2626', marker: 'fallback', dash: '6 4', opacity: 0.95 };
    if (e.source === 'inferred' && e.confirmed === null) {
      return { color: '#d97706', marker: 'pending', dash: '3 3', opacity: 1 };
    }
    return { color: EDGE_COLOR[e.type] || '#94a3b8', marker: e.type, dash: '', opacity: 0.95 };
  }

  /** 在 (x,y) 处画一个责任位节点 */
  function drawNode(parent, n, x, y, hit) {
    var g = el('g', {
      class: 'dag-node role-' + n.role + ' gran-' + (n.granularity || 'person') +
        (hit ? ' is-hit' : '') +
        (n.status === 'done' ? ' is-done' : ''),
      transform: 'translate(' + x + ',' + y + ')'
    });
    g.setAttribute('data-node-id', n.id);
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', (n.holder || '未指派') + ' ' + C.roleLabel(n.role));

    g.appendChild(el('rect', { x: 0, y: 0, width: NODE_W, height: NODE_H, rx: 10, class: 'dag-node-bg' }));
    g.appendChild(el('rect', {
      x: 0, y: 0, width: 5, height: NODE_H, rx: 2.5,
      fill: ROLE_COLOR[n.role] || '#64748b', class: 'dag-node-stripe'
    }));

    var holder = n.holder || '未指派';
    g.appendChild(txt(15, 24, truncate(holder, 13), 'dag-node-holder' + (n.holder ? '' : ' is-empty')));

    var metaParts = [C.roleLabel(n.role)];
    if (n.granularity === 'department') metaParts.push('部门');
    else if (n.granularity === 'external') metaParts.push('外部');
    else if (n.granularity === 'position') metaParts.push('岗位');
    if (n.dept && n.granularity !== 'department' && n.dept !== '外部') metaParts.push(n.dept);
    g.appendChild(txt(15, 44, truncate(metaParts.join(' · '), 18), 'dag-node-meta'));

    var gap = n.authority_required !== null && n.authority_held !== null &&
      n.authority_required > n.authority_held;
    if (n.authority_required !== null && n.authority_held !== null) {
      g.appendChild(txt(NODE_W - 10, 24, '权 ' + n.authority_required + '/' + n.authority_held,
        'dag-node-auth' + (gap ? ' is-gap' : ''), { 'text-anchor': 'end' }));
    } else if (n.authority_required !== null) {
      g.appendChild(txt(NODE_W - 10, 24, '需 ' + C.authorityLabel(n.authority_required),
        'dag-node-auth', { 'text-anchor': 'end' }));
    }

    var dotColor = n.status === 'done' ? '#059669' :
      (n.status === 'blocked' ? '#dc2626' :
        (n.status === 'in_progress' ? '#d97706' : '#94a3b8'));
    g.appendChild(el('circle', { cx: NODE_W - 14, cy: 46, r: 5, fill: dotColor, class: 'dag-node-dot' }));

    g.appendChild(el('title')).textContent = holder + ' · ' + C.roleLabel(n.role) +
      ' · ' + C.statusLabel(n.status) + (n.dept ? ' · ' + n.dept : '');
    parent.appendChild(g);
    return g;
  }

  function render(container, task, opts) {
    opts = opts || {};
    container.innerHTML = '';
    if (!task) return { width: 0, height: 0 };

    var zoom = Math.max(0.4, Math.min(2.5, Number(opts.zoom) || 1));
    var findings = (opts.findings || []).filter(function (f) { return f.taskId === task.id; });
    var selected = null;
    if (opts.selectedFindingId) {
      findings.forEach(function (f) {
        if (f.id === opts.selectedFindingId) selected = f;
      });
    }

    var hitNodes = {};
    var hitEdges = {};
    var hitStages = {};
    if (selected) {
      (selected.refs.nodeIds || []).forEach(function (id) { hitNodes[id] = true; });
      (selected.refs.edgeIds || []).forEach(function (id) { hitEdges[id] = true; });
      (selected.refs.stages || []).forEach(function (s) { hitStages[s] = true; });
      if (selected.stage) hitStages[selected.stage] = true;
    }

    var stages = (task.stages || []).filter(function (s) { return C.stageInfo(task, s); });
    var stageIndex = {};
    stages.forEach(function (s, i) { stageIndex[s] = i; });

    var rows = stages.map(function (stage, i) {
      var nodes = (task.nodes || []).filter(function (n) { return n.stage === stage; });
      nodes.sort(function (a, b) {
        var ao = a.role === 'owner' ? 0 : 1;
        var bo = b.role === 'owner' ? 0 : 1;
        if (ao !== bo) return ao - bo;
        var ad = a.dept || '';
        var bd = b.dept || '';
        if (ad !== bd) return ad.localeCompare(bd);
        var ra = C.ROLE_MAP[a.role] ? C.ROLE_MAP[a.role].order : 9;
        var rb = C.ROLE_MAP[b.role] ? C.ROLE_MAP[b.role].order : 9;
        if (ra !== rb) return ra - rb;
        return String(a.holder).localeCompare(String(b.holder));
      });
      var n = nodes.length;
      var cols = Math.min(Math.max(n, 1), MAX_COLS);
      var lines = n ? Math.ceil(n / MAX_COLS) : 1;
      var nodesH = n
        ? lines * NODE_H + (lines - 1) * NODE_ROW_GAP
        : NODE_H;
      return {
        stage: stage,
        index: i,
        nodes: nodes,
        cols: cols,
        lines: lines,
        width: Math.max(MIN_ROW_W, cols * NODE_W + (cols - 1) * NODE_GAP + 2 * BOX_PAD_X),
        height: LABEL_H + nodesH + 2 * BOX_PAD_Y
      };
    });

    var maxRowW = MIN_ROW_W;
    rows.forEach(function (r) { if (r.width > maxRowW) maxRowW = r.width; });
    rows.forEach(function (r) { r.width = maxRowW; });

    var boxX = PAD + LEFT_CH;
    var width = PAD * 2 + LEFT_CH + maxRowW + RIGHT_CH;
    var yCursor = TOP;
    rows.forEach(function (r) {
      r.y = yCursor;
      yCursor += r.height + ROW_GAP;
    });
    var height = Math.max(yCursor - ROW_GAP, TOP + NODE_H) + 10;

    var svg = el('svg', {
      class: 'dag-svg',
      width: width * zoom,
      height: height * zoom,
      viewBox: '0 0 ' + width + ' ' + height,
      role: 'img',
      'aria-label': task.title + ' 的责任结构树'
    });
    container.style.width = (width * zoom) + 'px';
    container.style.height = (height * zoom) + 'px';
    svg.appendChild(markerDefs());

    function anchorX() {
      return boxX + BOX_PAD_X + NODE_W / 2;
    }

    // 边分类：主干 / 左侧回退 / 右侧旁路
    var leftSeq = 0;
    var rightSeq = 0;
    var edges = (task.edges || []).filter(function (e) {
      return (C.edgeActive(e) || opts.showIgnored) &&
        stageIndex[e.from] !== undefined && stageIndex[e.to] !== undefined;
    });
    edges.forEach(function (e) {
      var fi = stageIndex[e.from];
      var ti = stageIndex[e.to];
      var reverse = e.fallback || ti < fi;
      var far = Math.abs(ti - fi) > 1;
      if (e.type === 'info') {
        e.__mode = 'right';
      } else if (reverse) {
        e.__mode = 'left';
      } else if (far) {
        e.__mode = 'right';
      } else {
        e.__mode = 'direct';
      }
      if (e.__mode === 'left') {
        e.__ch = leftSeq;
        leftSeq += 1;
      } else if (e.__mode === 'right') {
        e.__ch = rightSeq;
        rightSeq += 1;
      }
    });

    // 1) 流程容器（居中）
    rows.forEach(function (r) {
      var meta = C.stageInfo(task, r.stage) || { label: r.stage, core: true };
      var owners = r.nodes.filter(function (n) { return n.role === 'owner' && C.trim(n.holder); });
      var isBypass = !meta.core;
      var isHit = hitStages[r.stage];
      var accent = accentFor(task, r.stage);

      if (isHit) {
        svg.appendChild(el('rect', {
          x: boxX - 4, y: r.y - 4, width: r.width + 8, height: r.height + 8,
          rx: 15, class: 'dag-box-glow'
        }));
      }
      svg.appendChild(el('rect', {
        x: boxX, y: r.y, width: r.width, height: r.height, rx: 12,
        class: 'dag-box' + (isBypass ? ' is-bypass' : '') + (isHit ? ' is-hit' : '')
      }));
      svg.appendChild(el('rect', {
        x: boxX + 14, y: r.y, width: Math.max(r.width - 28, 20), height: 4, rx: 2,
        fill: accent, class: 'dag-box-accent'
      }));

      // 容器内顶部：环节名 + 主责
      svg.appendChild(el('rect', {
        x: boxX + 4, y: r.y + 8, width: 4, height: 14, rx: 2, fill: accent
      }));
      svg.appendChild(txt(boxX + 14, r.y + 21,
        String(r.index + 1).padStart(2, '0') + '  ' + meta.label, 'dag-row-title'));
      var subText = owners.length
        ? '主责 ' + truncate(owners[0].holder, 8) + (owners.length > 1 ? ' 等' : '')
        : (r.stage === 'inform' ? '只做知会' : '缺主责');
      svg.appendChild(txt(boxX + 100, r.y + 21, subText, 'dag-row-sub' + (owners.length ? '' : ' is-warn')));
      if (isBypass) {
        svg.appendChild(txt(boxX + r.width - 12, r.y + 21, '旁路', 'dag-row-tag', { 'text-anchor': 'end' }));
      }

      if (!r.nodes.length) {
        svg.appendChild(el('rect', {
          x: boxX + BOX_PAD_X, y: r.y + LABEL_H + BOX_PAD_Y,
          width: r.width - 2 * BOX_PAD_X, height: NODE_H,
          rx: 10, class: 'dag-empty'
        }));
        svg.appendChild(txt(boxX + r.width / 2, r.y + LABEL_H + BOX_PAD_Y + 27, '空位', 'dag-empty-title', { 'text-anchor': 'middle' }));
        svg.appendChild(txt(boxX + r.width / 2, r.y + LABEL_H + BOX_PAD_Y + 45, '无责任主体', 'dag-empty-sub', { 'text-anchor': 'middle' }));
      }
    });

    // 2) 依赖边
    edges.forEach(function (e) {
      var fromRow = rows[stageIndex[e.from]];
      var toRow = rows[stageIndex[e.to]];
      if (!fromRow || !toRow) return;

      var visual = edgeVisual(e);
      var marker = 'url(#dag-arrow-' + visual.marker + ')';
      var d;
      var labelX;
      var labelY;
      var anchor;
      var w = e.type === 'info' ? 1.4 : (e.fallback ? 2.8 : 2.2);
      var opacity = e.type === 'info' ? 0.55 : visual.opacity;

      if (e.__mode === 'direct') {
        var x = anchorX();
        var y1 = fromRow.y + fromRow.height;
        var y2 = toRow.y;
        var mid = (y1 + y2) / 2;
        // 经典流程图：主干用直角竖线
        d = 'M' + x + ',' + y1 + ' L ' + x + ',' + y2;
        labelX = x + 10;
        labelY = mid + 3;
        anchor = 'start';
      } else if (e.__mode === 'left') {
        var lchx = PAD + 30 + (e.__ch % 4) * 15;
        var ly1 = fromRow.y + fromRow.height / 2;
        var ly2 = toRow.y + toRow.height / 2;
        // 左侧通道：直角折线 出 → 竖 → 回
        d = 'M' + boxX + ',' + ly1 + ' H ' + lchx + ' V ' + ly2 + ' H ' + boxX;
        labelX = lchx;
        labelY = (ly1 + ly2) / 2 + 3;
        anchor = 'middle';
      } else {
        var rx = boxX + maxRowW;
        var rchx = rx + 30 + (e.__ch % 4) * 15;
        var ry1 = fromRow.y + fromRow.height / 2;
        var ry2 = toRow.y + toRow.height / 2;
        // 右侧通道：直角折线 出 → 竖 → 回
        d = 'M' + rx + ',' + ry1 + ' H ' + rchx + ' V ' + ry2 + ' H ' + rx;
        labelX = rchx;
        labelY = (ry1 + ry2) / 2 + 3;
        anchor = 'middle';
      }

      var edgeEl = el('path', {
        d: d,
        fill: 'none',
        stroke: visual.color,
        'stroke-width': w,
        'stroke-dasharray': visual.dash || null,
        opacity: opacity,
        'marker-end': marker,
        class: 'dag-edge' + (hitEdges[e.id] ? ' is-hit' : '') + (e.fallback ? ' is-fallback' : '')
      });
      edgeEl.setAttribute('data-edge-id', e.id);
      svg.appendChild(edgeEl);

      var labelParts = [];
      if (e.type !== 'info') {
        labelParts.push(C.edgeTypeLabel(e.type));
        if (e.fallback) labelParts.push('驳回');
        if (e.confirmed === null && e.source === 'inferred') labelParts.push('待确认');
        if (e.ignored) labelParts.push('已忽略');
        if (e.confirmed === false) labelParts.push('已否决');
      }
      if (labelParts.length) {
        var label = txt(labelX, labelY, labelParts.join(' · '),
          'dag-edge-label' + (hitEdges[e.id] ? ' is-hit' : ''), { 'text-anchor': anchor });
        // 标签与所属线条同色，一眼能对上
        label.style.fill = visual.color;
        label.setAttribute('data-edge-label', e.id);
        svg.appendChild(label);
      }
    });

    // 3) 节点
    rows.forEach(function (r) {
      var startX = boxX + BOX_PAD_X;
      r.nodes.forEach(function (n, j) {
        var col = j % MAX_COLS;
        var line = Math.floor(j / MAX_COLS);
        drawNode(
          svg,
          n,
          startX + col * (NODE_W + NODE_GAP),
          r.y + LABEL_H + BOX_PAD_Y + line * (NODE_H + NODE_ROW_GAP),
          !!(hitNodes[n.id] || hitStages[n.stage])
        );
      });
    });

    container.appendChild(svg);
    return { width: width, height: height };
  }

  root.ResDag = { render: render, NODE_W: NODE_W, NODE_H: NODE_H };
})(typeof window !== 'undefined' ? window : this);
