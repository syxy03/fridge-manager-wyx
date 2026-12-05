(function (global) {
  'use strict';

  var doc = global.document;
  var pendingConfirm = null;

  function el(id) { return doc.getElementById(id); }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function syncModalLock() {
    var masks = doc.querySelectorAll('.modal-mask');
    var open = false;
    for (var i = 0; i < masks.length; i++) {
      if (!masks[i].classList.contains('hidden')) { open = true; break; }
    }
    if (doc.body) doc.body.classList.toggle('modal-open', open);
  }

  function openModal(id) {
    var node = el(id);
    if (node) node.classList.remove('hidden');
    syncModalLock();
  }

  function closeModal(id) {
    var node = el(id);
    if (node) node.classList.add('hidden');
    if (id === 'itemModal') hideNameSuggest();
    syncModalLock();
  }

  function showTab(name) {
    var views = { home: 'viewHome', library: 'viewLibrary', settings: 'viewSettings' };
    Object.keys(views).forEach(function (key) {
      el(views[key]).classList.toggle('hidden', key !== name);
    });
    var tabs = doc.querySelectorAll('.tab-item');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('active', tabs[i].getAttribute('data-tab') === name);
    }
    el('btnQuickAdd').classList.toggle('hidden', name === 'settings');
    global.scrollTo(0, 0);
  }

  function renderStats(stats) {
    el('statTotal').textContent = stats.total;
    el('statSoon').textContent = stats.soon;
    el('statExpired').textContent = stats.expired;
  }

  function fillSelect(node, values, current, allLabel) {
    var html = '<option value="all">' + escapeHtml(allLabel) + '</option>';
    for (var i = 0; i < values.length; i++) {
      html += '<option value="' + escapeHtml(values[i]) + '">' + escapeHtml(values[i]) + '</option>';
    }
    node.innerHTML = html;
    node.value = values.indexOf(current) >= 0 ? current : 'all';
  }

  function renderFilters(items, filters) {
    var F = global.FridgeIngredients;
    fillSelect(el('filterCategory'), F.options(items, 'category'), filters.category, '全部分类');
    fillSelect(el('filterLocation'), F.options(items, 'location'), filters.location, '全部位置');
    el('filterStatus').value = filters.status || 'all';
  }

  function priorityOf(entry) {
    if (entry.status === 'unknown' || entry.remaining === null) return '未知';
    if (entry.remaining <= 1) return '高';
    if (entry.remaining <= 3) return '中';
    return '低';
  }

  function cardHtml(entries, selected, withCheck) {
    var F = global.FridgeIngredients;
    selected = selected || {};
    var html = '';
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      var item = entry.data;
      var statusLabel = entry.status === 'expired' ? '已过期' :
        (entry.status === 'soon' ? '临期' : (entry.status === 'unknown' ? '日期异常' : '保鲜中'));
      html += '<article class="food-card status-' + entry.status + '">';
      if (withCheck !== false) {
        html += '<label class="card-check"><input type="checkbox" data-check-id="' + escapeHtml(item.id) + '"' +
          (selected[item.id] ? ' checked' : '') + '> 选择</label>';
      }
      html += '<div class="card-top"><div class="card-title">' + escapeHtml(item.name) + '</div>' +
        '<span class="badge status-' + entry.status + '">' + statusLabel + '</span></div>';
      html += '<p class="days-line"><strong class="status-' + entry.status + '-text">' +
        escapeHtml(F.statusText(entry)) + '</strong> · 到期日 ' + escapeHtml(entry.expiryText) + '</p>';
      html += '<div class="card-meta">';
      html += '<span>分类：' + escapeHtml(item.category || '未分类') + '　数量：' +
        escapeHtml(item.quantity || '未填写') + '　紧急度：' + priorityOf(entry) + '</span>';
      html += '<span>位置：' + escapeHtml(item.location || '未填写') + '</span>';
      html += '<span>购买：' + escapeHtml(item.purchaseDate) + '　保质：' + escapeHtml(item.shelfLifeDays) + ' 天</span>';
      html += '</div>';
      if (item.note) html += '<div class="card-note">' + escapeHtml(item.note) + '</div>';
      html += '<div class="card-foot">';
      html += '<button type="button" class="btn btn-primary" data-action="consume" data-id="' + escapeHtml(item.id) + '">已消耗</button>';
      html += '<button type="button" class="btn" data-action="edit" data-id="' + escapeHtml(item.id) + '">编辑</button>';
      html += '<button type="button" class="btn btn-small-danger" data-action="delete" data-id="' + escapeHtml(item.id) + '">删除</button>';
      html += '</div></article>';
    }
    return html;
  }

  function todayLabel() {
    var d = new Date();
    var week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + week[d.getDay()];
  }

  function greetingFor(stats) {
    var expired = stats.expired || 0;
    var soon = stats.soon || 0;
    if (expired > 0 && soon > 0) return '今天有 ' + (expired + soon) + ' 件食材需要处理';
    if (expired > 0) return '有 ' + expired + ' 件食材已过期，先清理一下';
    if (soon > 0) return '今天有 ' + soon + ' 件食材快到期了';
    return '冰箱状态良好，没有要紧的食材';
  }

  function greetingSubFor(stats) {
    if (stats.expired > 0) return '过期的先清理，临期的优先吃掉';
    if (stats.soon > 0) return '先看看下面这些，别让它们坏在冰箱里';
    return '没有需要马上处理的食材，放心吃、慢慢吃';
  }

  function renderHome(alerts, fresh, stats) {
    el('homeDate').textContent = todayLabel();
    el('homeGreeting').textContent = greetingFor(stats);
    el('homeGreetingSub').textContent = greetingSubFor(stats);
    el('homeCards').innerHTML = cardHtml(alerts, null, false);
    el('homeCards').classList.toggle('hidden', alerts.length === 0);
    el('homeEmpty').classList.toggle('hidden', alerts.length !== 0);
    el('homeAlertCount').textContent = alerts.length + ' 件';
    el('freshSummary').textContent = '保鲜中 · ' + fresh.length + ' 件 · 展开查看';
    el('freshList').innerHTML = cardHtml(fresh, null, false);
    el('freshFold').classList.toggle('hidden', !fresh.length);
  }

  function renderList(entries, info) {
    info = info || {};
    var total = info.total || 0;
    var grid = el('cardList');
    grid.innerHTML = cardHtml(entries, info.selected, true);
    grid.classList.toggle('hidden', entries.length === 0);

    var empty = el('emptyState');
    empty.classList.toggle('hidden', entries.length !== 0);
    if (entries.length === 0) {
      if (total === 0) {
        el('emptyText').textContent = '冰箱还空着，先添加一件食材吧';
      } else if (info.searching) {
        el('emptyText').textContent = '没找到匹配的食材，换个关键词试试';
      } else {
        el('emptyText').textContent = '没有符合条件的食材，换个筛选条件试试';
      }
      el('btnEmptyAdd').classList.toggle('hidden', total !== 0);
    }
    el('listCount').textContent = '共 ' + entries.length + ' 件（临期 ' + (info.soon || 0) +
      ' · 过期 ' + (info.expired || 0) + '）· 按到期日排序';
    el('librarySubtitle').textContent = total ? '共 ' + total + ' 件食材，按到期日排序' : '所有食材都在这里';
  }

  function relativeDay(n) {
    if (n === 0) return '今天';
    if (n === 1) return '明天';
    if (n === 2) return '后天';
    return n + ' 天后';
  }

  function renderTimeline(entries) {
    var fold = el('timelineFold');
    fold.classList.toggle('hidden', !entries.length);
    if (!entries.length) return;

    var groups = Object.create(null);
    for (var i = 0; i < entries.length; i++) {
      var key = entries[i].expiryText;
      if (!groups[key]) groups[key] = [];
      groups[key].push(entries[i]);
    }
    var keys = Object.keys(groups).sort();
    var html = '<ul class="timeline-list">';
    for (var j = 0; j < keys.length; j++) {
      var row = groups[keys[j]];
      var names = [];
      for (var k = 0; k < row.length; k++) names.push(row[k].data.name);
      html += '<li class="timeline-row"><span class="timeline-date">' +
        escapeHtml(keys[j].slice(5)) + ' · ' + relativeDay(row[0].remaining) + '</span>' +
        '<span class="timeline-items">' + escapeHtml(names.join('、')) + '</span>' +
        '<span class="timeline-count">' + row.length + ' 件</span></li>';
    }
    html += '</ul>';
    el('timelineBody').innerHTML = html;
    el('timelineSummary').textContent = '未来 7 天到期 · ' + entries.length + ' 件 · 展开查看';
  }

  function barRows(rows, max) {
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var width = max > 0 ? Math.round(rows[i].count / max * 100) : 0;
      html += '<div class="bar-row"><span class="bar-label">' + escapeHtml(rows[i].label) + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="width:' + width + '%"></span></span>' +
        '<span class="bar-value">' + rows[i].count + '</span></div>';
    }
    return html;
  }

  function renderDataViews(payload) {
    var html = '';
    var max = 1;
    for (var i = 0; i < payload.timeline.length; i++) {
      if (payload.timeline[i].count > max) max = payload.timeline[i].count;
    }
    html += '<div class="chart-card"><h3>未来 7 天到期</h3>';
    var hasSoon = false;
    for (var j = 0; j < payload.timeline.length; j++) {
      if (payload.timeline[j].count > 0) hasSoon = true;
    }
    html += hasSoon ? barRows(payload.timeline, max) : '<p class="muted">未来 7 天没有到期食材</p>';
    html += '</div>';

    html += '<div class="chart-card"><h3>分类占比</h3>';
    if (!payload.categories.length) {
      html += '<p class="muted">暂无分类数据</p>';
    } else {
      var catMax = 1;
      for (var k = 0; k < payload.categories.length; k++) {
        if (payload.categories[k].count > catMax) catMax = payload.categories[k].count;
      }
      html += barRows(payload.categories, catMax);
    }
    html += '</div>';

    html += '<div class="chart-card"><h3>消耗统计</h3><div class="metric-value">' +
      payload.consumed + '</div><p class="metric-hint">累计标记消耗（件）</p>' +
      '<p class="metric-hint">近 7 天消耗 ' + payload.recentConsumed + ' 件</p></div>';

    el('chartGrid').innerHTML = html;
  }

  function renderLogs(logs) {
    el('logSummary').textContent = '操作日志 · ' + logs.length + ' 条';
    var html = '';
    if (!logs.length) {
      html = '<li class="muted">暂无记录</li>';
    } else {
      for (var i = 0; i < logs.length; i++) {
        var log = logs[i];
        var at = new Date(log.at);
        var stamp = isNaN(at.getTime()) ? '—' :
          String(at.getMonth() + 1).padStart(2, '0') + '-' + String(at.getDate()).padStart(2, '0') +
          ' ' + String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0');
        html += '<li><span class="log-time">' + escapeHtml(stamp) + '</span>' +
          '<span class="log-action">' + escapeHtml(log.action) + '</span>' +
          '<span class="log-target">' + escapeHtml(log.target || '—') + '</span>' +
          '<span class="log-detail">' + escapeHtml(log.detail || '') + '</span></li>';
      }
    }
    el('logList').innerHTML = html;
  }

  function renderBatchBar(active, count) {
    doc.body.classList.toggle('managing', !!active);
    el('batchBar').classList.toggle('hidden', !active);
    el('batchCount').textContent = '已选 ' + (count || 0) + ' 件';
    el('btnBatchConsume').disabled = !count;
    el('btnBatchDelete').disabled = !count;
  }

  function renderQuickChips(custom) {
    var presets = global.FridgeQuick ? global.FridgeQuick.list(custom) : [];
    var html = '';
    for (var i = 0; i < presets.length; i++) {
      html += '<button type="button" class="quick-chip" data-quick="' + escapeHtml(presets[i].name) + '">' +
        escapeHtml(presets[i].name) + '</button>';
    }
    if (!html) html = '<span class="muted">还没有标签，去「我的」里添加</span>';
    el('quickChips').innerHTML = html;
  }

  function highlightQuick(name) {
    var chips = el('quickChips').querySelectorAll ? el('quickChips').querySelectorAll('[data-quick]') : [];
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('active', chips[i].getAttribute('data-quick') === name);
    }
  }

  function renderNameSuggest(rows, activeIndex) {
    var box = el('nameSuggest');
    if (!box) return;
    if (!rows || !rows.length) {
      box.innerHTML = '';
      box.classList.add('hidden');
      return;
    }
    var S = global.FridgeSuggest;
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var meta = S ? S.describe(row) : '';
      html += '<button type="button" role="option" class="suggest-item' +
        (i === activeIndex ? ' active' : '') + '" data-suggest="' + escapeHtml(row.name) + '"' +
        (i === activeIndex ? ' aria-selected="true"' : '') + '>' +
        '<span class="suggest-name">' + escapeHtml(row.name) + '</span>' +
        '<span class="suggest-meta">' + escapeHtml(meta || '无更多信息') + '</span>' +
        '<span class="suggest-tag' + (row.source === 'history' ? ' is-history' : '') + '">' +
        (row.source === 'history' ? '上次' : '常用') + '</span></button>';
    }
    box.innerHTML = html;
    box.classList.remove('hidden');
  }

  function hideNameSuggest() {
    var box = el('nameSuggest');
    if (!box) return;
    box.innerHTML = '';
    box.classList.add('hidden');
  }

  function renderQuickManager(rows) {
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var name = escapeHtml(rows[i].name);
      html += '<span class="quick-tag">' + name +
        '<button type="button" class="quick-tag-remove" data-quick-remove="' + name +
        '" aria-label="删除标签 ' + name + '">×</button></span>';
    }
    if (!html) html = '<p class="muted">还没有标签，点下面「添加标签」创建常用食材。</p>';
    el('quickManageList').innerHTML = html;
  }

  function setQuickFormOpen(open) {
    el('quickForm').classList.toggle('hidden', !open);
    el('btnToggleQuickForm').textContent = open ? '收起表单' : '＋ 添加标签';
    if (open) {
      el('quickFormError').classList.add('hidden');
      el('qName').focus();
    } else {
      if (el('quickForm').reset) el('quickForm').reset();
      el('quickFormError').classList.add('hidden');
    }
  }

  function showQuickFormError(message) {
    el('quickFormError').textContent = message;
    el('quickFormError').classList.remove('hidden');
  }

  function clearFormError() {
    el('formError').classList.add('hidden');
    var fields = el('itemForm').querySelectorAll('input, textarea');
    for (var i = 0; i < fields.length; i++) fields[i].classList.remove('invalid');
  }

  function clearForm() {
    var form = el('itemForm');
    if (form.reset) form.reset();
    el('fId').value = '';
    el('fPurchaseDate').value = '';
    clearFormError();
    highlightQuick(null);
    hideNameSuggest();
  }

  function openItemModal(item) {
    clearForm();
    el('quickSection').classList.toggle('hidden', !!item);
    el('itemModalTitle').textContent = item ? '编辑食材' : '添加食材';
    if (item) {
      el('fId').value = item.id || '';
      el('fName').value = item.name || '';
      el('fCategory').value = item.category || '';
      el('fQuantity').value = item.quantity || '';
      el('fLocation').value = item.location || '';
      el('fPurchaseDate').value = item.purchaseDate || '';
      el('fShelfLife').value = item.shelfLifeDays || '';
      el('fNote').value = item.note || '';
    }
    openModal('itemModal');
    el('fName').focus();
  }

  function getFormValues() {
    return {
      id: el('fId').value,
      name: el('fName').value.trim(),
      category: el('fCategory').value.trim(),
      quantity: el('fQuantity').value.trim(),
      location: el('fLocation').value.trim(),
      purchaseDate: el('fPurchaseDate').value.trim(),
      shelfLifeDays: el('fShelfLife').value.trim(),
      note: el('fNote').value.trim()
    };
  }

  function getQuickFormValues() {
    return {
      name: el('qName').value.trim(),
      category: el('qCategory').value.trim(),
      quantity: el('qQuantity').value.trim(),
      location: el('qLocation').value.trim(),
      shelfLifeDays: el('qShelfLife').value.trim()
    };
  }

  function validateForm(values) {
    if (!values.name) return { field: 'fName', message: '请填写食材名称' };
    if (!values.purchaseDate || !global.FridgeIngredients.parseDate(values.purchaseDate)) {
      return { field: 'fPurchaseDate', message: '请选择有效的购买日期' };
    }
    var days = Number(values.shelfLifeDays);
    if (!Number.isInteger(days) || days < 1) {
      return { field: 'fShelfLife', message: '保质期天数需为大于 0 的整数' };
    }
    return null;
  }

  function showFormError(message, fieldId) {
    var box = el('formError');
    box.textContent = message;
    box.classList.remove('hidden');
    var fields = el('itemForm').querySelectorAll('input, textarea');
    for (var i = 0; i < fields.length; i++) fields[i].classList.remove('invalid');
    if (fieldId) {
      var field = el(fieldId);
      if (field) {
        field.classList.add('invalid');
        field.focus();
      }
    }
  }

  function showConfirm(options) {
    pendingConfirm = options.onConfirm || null;
    el('confirmTitle').textContent = options.title || '确认操作';
    el('confirmMessage').textContent = options.message || '';
    var ok = el('btnConfirmOk');
    ok.textContent = options.confirmText || '确认';
    ok.className = 'btn ' + (options.danger === false ? 'btn-primary' : 'btn-danger');
    el('confirmExtra').classList.toggle('hidden', !options.importModes);
    if (options.importModes) {
      var radios = doc.getElementsByName('importMode');
      for (var i = 0; i < radios.length; i++) radios[i].checked = radios[i].value === 'merge';
    }
    openModal('confirmModal');
  }

  function toast(message, options) {
    options = options || {};
    var node = doc.createElement('div');
    node.className = 'toast' + (options.type === 'error' ? ' toast-error' : '');
    var text = doc.createElement('span');
    text.textContent = message;
    node.appendChild(text);
    if (options.actionLabel && typeof options.onAction === 'function') {
      var button = doc.createElement('button');
      button.type = 'button';
      button.textContent = options.actionLabel;
      button.addEventListener('click', function () {
        options.onAction();
        node.remove();
      });
      node.appendChild(button);
    }
    el('toastStack').appendChild(node);
    global.setTimeout(function () { node.remove(); }, options.duration || 4500);
  }

  function setRecipeMode(mode) {
    var picker = mode === 'picker';
    el('recipePicker').classList.toggle('hidden', !picker);
    el('recipeContent').classList.toggle('hidden', picker);
    el('btnRecipeSoon').classList.toggle('hidden', !picker);
    el('btnRecipeGenerate').classList.toggle('hidden', !picker);
    el('btnRecipeClose').classList.toggle('hidden', picker);
    el('btnRecipePick').classList.toggle('hidden', mode !== 'result');
    el('btnRecipeRetry').classList.toggle('hidden', mode === 'picker' || mode === 'loading');
  }

  function pickRowHtml(entry, checked) {
    var F = global.FridgeIngredients;
    var item = entry.data;
    var statusLabel = entry.status === 'expired' ? '已过期' :
      (entry.status === 'soon' ? '临期' : (entry.status === 'unknown' ? '日期异常' : '保鲜中'));
    var meta = [];
    if (item.location) meta.push(item.location);
    if (item.quantity) meta.push(item.quantity);
    return '<label class="pick-row' + (checked ? ' on' : '') + '">' +
      '<input type="checkbox" data-pick-id="' + escapeHtml(item.id) + '"' + (checked ? ' checked' : '') + '>' +
      '<span class="pick-main"><span class="pick-line"><span class="pick-name">' + escapeHtml(item.name) + '</span>' +
      '<span class="badge status-' + entry.status + '">' + statusLabel + '</span></span>' +
      '<span class="pick-meta">' + escapeHtml(meta.join(' · ') || '未填写位置') + ' · ' +
      escapeHtml(F.statusText(entry)) + '</span></span></label>';
  }

  function updatePickerCount(entries, selected) {
    var total = entries.length;
    var count = 0;
    for (var i = 0; i < total; i++) if (selected[entries[i].data.id]) count++;
    el('pickerCount').innerHTML = '已选 <strong>' + count + '</strong> / 共 ' + total + ' 件';
    var quick = el('btnRecipeSoon');
    var hasSoon = false;
    for (var j = 0; j < total; j++) if (entries[j].status === 'soon') { hasSoon = true; break; }
    quick.disabled = !hasSoon;
    quick.title = hasSoon ? '勾选全部 0–3 天内到期的食材并生成' : '当前没有临期食材';
    return count;
  }

  function renderRecipePicker(entries, selected) {
    el('recipeSubtitle').textContent = '勾选想用的食材，AI 按你的选择配菜';
    var html = '';
    for (var i = 0; i < entries.length; i++) {
      html += pickRowHtml(entries[i], !!selected[entries[i].data.id]);
    }
    el('pickerList').innerHTML = html ||
      '<p class="muted" style="padding:16px 10px">冰箱里还没有食材。</p>';
    el('pickerList').scrollTop = 0;
    updatePickerCount(entries, selected);
    setRecipeMode('picker');
    openModal('recipeModal');
  }

  function renderRecipeLoading(subtitle) {
    el('recipeSubtitle').textContent = subtitle || '';
    el('recipeContent').innerHTML = '<div class="recipe-loading"><span class="spinner"></span>正在为你搭配菜谱，请稍候…</div>';
    setRecipeMode('loading');
    openModal('recipeModal');
  }

  function renderRecipes(recipes, subtitle) {
    el('recipeSubtitle').textContent = subtitle || '';
    var html = '';
    for (var i = 0; i < recipes.length; i++) {
      var r = recipes[i] || {};
      html += '<article class="recipe-card"><h3>' + escapeHtml(r.name || '未命名菜谱') + '</h3>';
      html += '<h4>用料</h4><ul>';
      var ingredients = Array.isArray(r.ingredients) ? r.ingredients : [];
      for (var j = 0; j < ingredients.length; j++) html += '<li>' + escapeHtml(ingredients[j]) + '</li>';
      if (!ingredients.length) html += '<li>' + escapeHtml(r.ingredientsText || '—') + '</li>';
      html += '</ul><h4>步骤</h4><ol>';
      var steps = Array.isArray(r.steps) ? r.steps : [];
      for (var k = 0; k < steps.length; k++) html += '<li>' + escapeHtml(steps[k]) + '</li>';
      if (!steps.length) html += '<li>' + escapeHtml(r.stepsText || '—') + '</li>';
      html += '</ol></article>';
    }
    el('recipeContent').innerHTML = html || '<p class="muted">模型没有返回可用菜谱，请重试。</p>';
    setRecipeMode('result');
  }

  function renderRecipeError(message) {
    el('recipeSubtitle').textContent = '';
    el('recipeContent').innerHTML = '<div class="recipe-error">' + escapeHtml(message) + '</div>';
    setRecipeMode('result');
  }

  function setApiKeyInput(value) {
    el('apiKeyInput').value = value || '';
    el('apiKeyInput').type = 'password';
    el('btnToggleKey').textContent = '显示';
  }

  function init() {
    doc.addEventListener('click', function (event) {
      var closer = event.target.closest ? event.target.closest('[data-close]') : null;
      if (closer) closeModal(closer.getAttribute('data-close'));
      if (event.target.classList && event.target.classList.contains('modal-mask')) {
        closeModal(event.target.id);
      }
    });
    el('btnConfirmOk').addEventListener('click', function () {
      var callback = pendingConfirm;
      pendingConfirm = null;
      closeModal('confirmModal');
      if (typeof callback === 'function') {
        var checked = doc.querySelector('input[name="importMode"]:checked');
        callback(checked ? checked.value : null);
      }
    });
  }

  global.FridgeUI = {
    init: init,
    el: el,
    escapeHtml: escapeHtml,
    openModal: openModal,
    closeModal: closeModal,
    showTab: showTab,
    showView: showTab,
    renderStats: renderStats,
    renderFilters: renderFilters,
    renderList: renderList,
    renderHome: renderHome,
    renderTimeline: renderTimeline,
    renderBatchBar: renderBatchBar,
    renderQuickChips: renderQuickChips,
    highlightQuick: highlightQuick,
    renderNameSuggest: renderNameSuggest,
    hideNameSuggest: hideNameSuggest,
    renderQuickManager: renderQuickManager,
    setQuickFormOpen: setQuickFormOpen,
    showQuickFormError: showQuickFormError,
    renderDataViews: renderDataViews,
    renderLogs: renderLogs,
    clearForm: clearForm,
    clearFormError: clearFormError,
    openItemModal: openItemModal,
    getFormValues: getFormValues,
    getQuickFormValues: getQuickFormValues,
    validateForm: validateForm,
    showFormError: showFormError,
    showConfirm: showConfirm,
    toast: toast,
    renderRecipePicker: renderRecipePicker,
    updatePickerCount: updatePickerCount,
    renderRecipeLoading: renderRecipeLoading,
    renderRecipes: renderRecipes,
    renderRecipeError: renderRecipeError,
    setApiKeyInput: setApiKeyInput
  };
})(window);
