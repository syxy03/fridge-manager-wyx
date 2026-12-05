(function (global) {
  'use strict';

  var doc = global.document;
  var Storage = global.FridgeStorage;
  var Ingredients = global.FridgeIngredients;
  var UI = global.FridgeUI;
  var Recipes = global.FridgeRecipes;
  var Quick = global.FridgeQuick;
  var Suggest = global.FridgeSuggest;

  var state = {
    items: Storage.loadItems(),
    settings: Storage.loadSettings(),
    quick: Storage.loadQuick() || Quick.defaults(),
    filters: { status: 'all', category: 'all', location: 'all' },
    search: '',
    stats: { total: 0, soon: 0, expired: 0 },
    managing: false,
    selected: Object.create(null),
    tab: 'home'
  };

  var suggestRows = [];
  var suggestActive = -1;
  var lastFilled = Object.create(null);

  function urgencyRank(entry) {
    if (entry.status === 'expired') return 0;
    if (entry.status === 'soon') return 1;
    if (entry.status === 'unknown') return 3;
    return 2;
  }

  function homeSort(a, b) {
    var ra = urgencyRank(a);
    var rb = urgencyRank(b);
    if (ra !== rb) return ra - rb;
    var av = a.remaining === null ? 9999 : a.remaining;
    var bv = b.remaining === null ? 9999 : b.remaining;
    if (av !== bv) return av - bv;
    return String(a.data.name).localeCompare(String(b.data.name), 'zh-CN');
  }

  function render() {
    var stats = Ingredients.stats(state.items);
    state.stats = stats;
    UI.renderStats(stats);
    UI.renderFilters(state.items, state.filters);
    state.filters.status = UI.el('filterStatus').value;
    state.filters.category = UI.el('filterCategory').value;
    state.filters.location = UI.el('filterLocation').value;

    var sorted = Ingredients.filterAndSort(state.items, { status: 'all', category: 'all', location: 'all' });
    var alerts = sorted.filter(function (entry) { return entry.status !== 'fresh'; });
    alerts.sort(homeSort);
    var fresh = sorted.filter(function (entry) { return entry.status === 'fresh'; });
    UI.renderHome(alerts, fresh, stats);

    var timelineEntries = sorted.filter(function (entry) {
      return entry.remaining !== null && entry.remaining >= 0 && entry.remaining <= 7;
    });
    UI.renderTimeline(timelineEntries);

    renderLibrary();
    updateBatchBar();
    renderOverview();
  }

  function renderLibrary() {
    var filtered = Ingredients.filterAndSort(state.items, state.filters);
    var keyword = state.search.toLowerCase();
    if (keyword) {
      filtered = filtered.filter(function (entry) {
        var data = entry.data;
        return [data.name, data.category, data.quantity, data.location, data.note].some(function (value) {
          return String(value || '').toLowerCase().indexOf(keyword) >= 0;
        });
      });
    }
    UI.renderList(filtered, {
      total: state.items.length,
      soon: state.stats.soon,
      expired: state.stats.expired,
      searching: !!keyword,
      selected: state.selected
    });
  }

  function renderOverview() {
    var sorted = Ingredients.filterAndSort(state.items, { status: 'all', category: 'all', location: 'all' });
    var today = Ingredients.today();
    var timeline = [];
    for (var i = 0; i < 7; i++) {
      var day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      var key = Ingredients.formatDate(day);
      var label = i === 0 ? '今天' : (i === 1 ? '明天' : (i === 2 ? '后天' : key.slice(5)));
      var count = 0;
      for (var j = 0; j < sorted.length; j++) {
        if (sorted[j].expiryText === key && sorted[j].remaining >= 0) count++;
      }
      timeline.push({ label: label, count: count });
    }

    var catMap = Object.create(null);
    for (var k = 0; k < state.items.length; k++) {
      var cat = state.items[k].category || '未分类';
      catMap[cat] = (catMap[cat] || 0) + 1;
    }
    var categories = Object.keys(catMap).map(function (name) {
      return { label: name, count: catMap[name] };
    }).sort(function (a, b) { return b.count - a.count; }).slice(0, 6);

    var logs = Storage.loadLogs();
    var weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    var recentConsumed = 0;
    for (var m = 0; m < logs.length; m++) {
      if (logs[m].action !== '消耗' && logs[m].action !== '批量消耗') continue;
      var at = new Date(logs[m].at).getTime();
      if (!isNaN(at) && at >= weekAgo) recentConsumed++;
    }

    UI.renderDataViews({
      timeline: timeline,
      categories: categories,
      consumed: Storage.loadCounters().consumed,
      recentConsumed: recentConsumed
    });
  }

  function persist() {
    if (!Storage.saveItems(state.items)) {
      UI.toast('保存失败：浏览器存储不可用或已满', { type: 'error' });
      return false;
    }
    return true;
  }

  function findItem(id) {
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].id === id) return state.items[i];
    }
    return null;
  }

  function selectedIds() {
    var ids = [];
    for (var id in state.selected) {
      if (Object.prototype.hasOwnProperty.call(state.selected, id) && state.selected[id] && findItem(id)) {
        ids.push(id);
      }
    }
    return ids;
  }

  function clearSelection() {
    state.selected = Object.create(null);
  }

  function updateBatchBar() {
    UI.renderBatchBar(state.managing, selectedIds().length);
  }

  function toggleManage(active) {
    state.managing = typeof active === 'boolean' ? active : !state.managing;
    if (!state.managing) clearSelection();
    render();
  }

  function setAllSelected(checked) {
    var boxes = doc.querySelectorAll ? doc.querySelectorAll('input[data-check-id]') : [];
    for (var i = 0; i < boxes.length; i++) {
      var id = boxes[i].getAttribute('data-check-id');
      if (!id) continue;
      boxes[i].checked = checked;
      if (checked) state.selected[id] = true;
      else delete state.selected[id];
    }
    updateBatchBar();
  }

  function onCheckChange(event) {
    var box = event.target;
    if (!box || typeof box.getAttribute !== 'function') return;
    var id = box.getAttribute('data-check-id');
    if (!id) return;
    if (box.checked) state.selected[id] = true;
    else delete state.selected[id];
    updateBatchBar();
  }

  function batchConsume() {
    var ids = selectedIds();
    if (!ids.length) {
      UI.toast('请先选择要消耗的食材', { type: 'error' });
      return;
    }
    var removed = [];
    for (var i = 0; i < ids.length; i++) {
      for (var j = 0; j < state.items.length; j++) {
        if (state.items[j].id === ids[i]) {
          removed.push({ item: state.items[j], index: j });
          break;
        }
      }
    }
    removed.sort(function (a, b) { return b.index - a.index; });
    for (var k = 0; k < removed.length; k++) state.items.splice(removed[k].index, 1);
    Storage.bumpConsumed(removed.length);
    Storage.appendLog('批量消耗', '', '消耗 ' + removed.length + ' 件');
    persist();
    clearSelection();
    render();
    UI.toast('已消耗 ' + removed.length + ' 件食材', {
      actionLabel: '撤销',
      onAction: function () {
        var restore = removed.slice().sort(function (a, b) { return a.index - b.index; });
        for (var m = 0; m < restore.length; m++) {
          state.items.splice(Math.min(restore[m].index, state.items.length), 0, restore[m].item);
        }
        Storage.bumpConsumed(-removed.length);
        Storage.appendLog('撤销批量消耗', '', '恢复 ' + removed.length + ' 件');
        persist();
        render();
        UI.toast('已恢复 ' + removed.length + ' 件食材');
      }
    });
  }

  function batchDelete() {
    var ids = selectedIds();
    if (!ids.length) {
      UI.toast('请先选择要删除的食材', { type: 'error' });
      return;
    }
    UI.showConfirm({
      title: '批量删除',
      message: '确定删除选中的 ' + ids.length + ' 件食材吗？此操作不可撤销。',
      confirmText: '确认删除',
      onConfirm: function () {
        state.items = state.items.filter(function (row) { return ids.indexOf(row.id) < 0; });
        Storage.appendLog('批量删除', '', '删除 ' + ids.length + ' 件');
        persist();
        clearSelection();
        render();
        UI.toast('已删除 ' + ids.length + ' 件食材');
      }
    });
  }

  function openAddModal() {
    resetSuggest();
    UI.renderQuickChips(state.quick);
    UI.openItemModal(null);
  }

  function applyQuick(name) {
    var preset = Quick.find(name, state.quick);
    if (!preset) return;
    UI.el('fName').value = preset.name;
    UI.el('fCategory').value = preset.category;
    UI.el('fQuantity').value = preset.quantity;
    UI.el('fLocation').value = preset.location;
    UI.el('fPurchaseDate').value = Ingredients.formatDate(Ingredients.today());
    UI.el('fShelfLife').value = String(preset.shelfLifeDays);
    UI.clearFormError();
    UI.highlightQuick(preset.name);
  }

  function onQuickClick(event) {
    var chip = event.target.closest ? event.target.closest('[data-quick]') : null;
    if (!chip) return;
    applyQuick(chip.getAttribute('data-quick'));
  }

  function candidates() {
    return Suggest.build(state.quick, state.items);
  }

  function resetSuggest() {
    suggestRows = [];
    suggestActive = -1;
    lastFilled = Object.create(null);
    UI.hideNameSuggest();
  }

  function refreshSuggest(activeIndex) {
    var keyword = String(UI.el('fName').value || '').trim();
    if (!keyword) {
      suggestRows = [];
      suggestActive = -1;
      UI.hideNameSuggest();
      return;
    }
    suggestRows = Suggest.search(keyword, candidates(), 6);
    suggestActive = typeof activeIndex === 'number' ? activeIndex : -1;
    UI.renderNameSuggest(suggestRows, suggestActive);
  }

  function moveSuggest(step) {
    if (!suggestRows.length) return;
    var next = suggestActive + step;
    if (next < 0) next = suggestRows.length - 1;
    if (next >= suggestRows.length) next = 0;
    suggestActive = next;
    UI.renderNameSuggest(suggestRows, suggestActive);
  }

  // 只填空白字段；同时记住本次自动填入的值，换选另一条建议时可覆盖，
  // 但用户手动改过的内容不会被冲掉。
  function applySuggestion(row) {
    if (!row) return;
    UI.el('fName').value = row.name;
    var pairs = [
      ['fCategory', row.category],
      ['fQuantity', row.quantity],
      ['fLocation', row.location],
      ['fShelfLife', row.shelfLifeDays ? String(row.shelfLifeDays) : '']
    ];
    for (var i = 0; i < pairs.length; i++) {
      var id = pairs[i][0];
      var incoming = pairs[i][1];
      if (!incoming) continue;
      var node = UI.el(id);
      var current = String(node.value || '').trim();
      if (!current || current === lastFilled[id]) {
        node.value = incoming;
        lastFilled[id] = incoming;
      }
    }
    var dateNode = UI.el('fPurchaseDate');
    if (!dateNode.value) dateNode.value = Ingredients.formatDate(Ingredients.today());
    UI.clearFormError();
    UI.highlightQuick(row.name);
    suggestRows = [];
    suggestActive = -1;
    UI.hideNameSuggest();
  }

  function autoFillByName(name) {
    var target = String(name || '').trim();
    if (!target) return false;
    if (String(UI.el('fShelfLife').value || '').trim()) return false;
    var row = Suggest.findByName(target, candidates());
    if (!row || !row.shelfLifeDays) return false;
    applySuggestion(row);
    return true;
  }

  function onNameInput(event) {
    if (event && event.isComposing) return;
    refreshSuggest(-1);
  }

  function onNameChange() {
    if (UI.el('itemModal').classList.contains('hidden')) return;
    var name = String(UI.el('fName').value || '').trim();
    if (!name) return;
    if (!autoFillByName(name)) return;
    UI.toast('已按常用信息补全，可直接保存', { duration: 2600 });
  }

  function onNameKeydown(event) {
    var key = event.key;
    if (key === 'ArrowDown') {
      if (!suggestRows.length) refreshSuggest(-1);
      if (!suggestRows.length) return;
      event.preventDefault();
      moveSuggest(1);
      return;
    }
    if (key === 'ArrowUp') {
      if (!suggestRows.length) return;
      event.preventDefault();
      moveSuggest(-1);
      return;
    }
    if (key === 'Escape') {
      resetSuggest();
      return;
    }
    if (key === 'Enter' && suggestRows.length) {
      event.preventDefault();
      applySuggestion(suggestRows[suggestActive >= 0 ? suggestActive : 0]);
    }
  }

  function onSuggestClick(event) {
    var item = event.target.closest ? event.target.closest('[data-suggest]') : null;
    if (!item) return;
    var pool = suggestRows.length ? suggestRows : candidates();
    applySuggestion(Suggest.findByName(item.getAttribute('data-suggest'), pool));
  }

  function onFormSubmit(event) {
    event.preventDefault();
    var values = UI.getFormValues();
    var error = UI.validateForm(values);
    if (error) {
      UI.showFormError(error.message, error.field);
      return;
    }
    var days = Number(values.shelfLifeDays);
    if (values.id) {
      var item = findItem(values.id);
      if (!item) {
        UI.showFormError('未找到要编辑的食材', null);
        return;
      }
      item.name = values.name;
      item.category = values.category;
      item.quantity = values.quantity;
      item.location = values.location;
      item.purchaseDate = values.purchaseDate;
      item.shelfLifeDays = days;
      item.note = values.note;
      Storage.appendLog('编辑', item.name, '更新了食材信息');
      UI.toast('已保存修改');
    } else {
      state.items.push({
        id: Storage.uid(),
        name: values.name,
        category: values.category,
        quantity: values.quantity,
        location: values.location,
        purchaseDate: values.purchaseDate,
        shelfLifeDays: days,
        note: values.note,
        createdAt: new Date().toISOString()
      });
      Storage.appendLog('添加', values.name, '分类：' + (values.category || '未分类'));
      UI.toast('食材已添加');
    }
    persist();
    UI.closeModal('itemModal');
    render();
  }

  function consumeItem(id) {
    var index = -1;
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].id === id) { index = i; break; }
    }
    if (index < 0) return;
    var removed = state.items.splice(index, 1)[0];
    Storage.bumpConsumed(1);
    Storage.appendLog('消耗', removed.name, '标记已消耗');
    persist();
    render();
    UI.toast('已标记消耗：' + removed.name, {
      actionLabel: '撤销',
      onAction: function () {
        state.items.splice(Math.min(index, state.items.length), 0, removed);
        Storage.bumpConsumed(-1);
        Storage.appendLog('撤销消耗', removed.name, '已恢复到列表');
        persist();
        render();
        UI.toast('已恢复：' + removed.name);
      }
    });
  }

  function deleteItem(id) {
    var item = findItem(id);
    if (!item) return;
    UI.showConfirm({
      title: '删除食材',
      message: '确定删除「' + item.name + '」吗？此操作不可撤销。',
      confirmText: '确认删除',
      onConfirm: function () {
        state.items = state.items.filter(function (row) { return row.id !== id; });
        Storage.appendLog('删除', item.name, '从列表移除');
        persist();
        render();
        UI.toast('已删除：' + item.name);
      }
    });
  }

  function onListClick(event) {
    var button = event.target.closest ? event.target.closest('button[data-action]') : null;
    if (!button) return;
    var action = button.getAttribute('data-action');
    var id = button.getAttribute('data-id');
    if (action === 'edit') {
      var item = findItem(id);
      if (item) {
        resetSuggest();
        UI.openItemModal(item);
      }
    } else if (action === 'consume') {
      consumeItem(id);
    } else if (action === 'delete') {
      deleteItem(id);
    }
  }

  function onImportFile(event) {
    var file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var raw = String(reader.result || '').replace(/^\uFEFF/, '');
      var result = Storage.parseImport(raw);
      if (result.error) {
        UI.toast(result.error, { type: 'error', duration: 6000 });
        return;
      }
      UI.showConfirm({
        title: '导入食材',
        message: '文件中解析到 ' + result.items.length + ' 件食材' +
          (result.skipped ? '（跳过 ' + result.skipped + ' 条无效记录）' : '') + '，请选择导入方式。',
        confirmText: '开始导入',
        danger: false,
        importModes: true,
        onConfirm: function (mode) {
          if (mode === 'replace') {
            state.items = result.items.slice();
          } else {
            var map = Object.create(null);
            for (var i = 0; i < state.items.length; i++) map[state.items[i].id] = i;
            for (var j = 0; j < result.items.length; j++) {
              var incoming = result.items[j];
              if (Object.prototype.hasOwnProperty.call(map, incoming.id)) {
                state.items[map[incoming.id]] = incoming;
              } else {
                map[incoming.id] = state.items.length;
                state.items.push(incoming);
              }
            }
          }
          Storage.appendLog('导入', '', '导入 ' + result.items.length + ' 件（' +
            (mode === 'replace' ? '覆盖' : '合并') + '）');
          persist();
          render();
          UI.toast('导入完成，共 ' + state.items.length + ' 件食材');
        }
      });
    };
    reader.onerror = function () { UI.toast('读取文件失败', { type: 'error' }); };
    reader.readAsText(file, 'utf-8');
  }

  var recipeList = [];
  var recipeSel = Object.create(null);

  function pickerRank(entry) {
    if (entry.status === 'soon') return 0;
    if (entry.status === 'fresh') return 1;
    if (entry.status === 'expired') return 2;
    return 3;
  }

  function pickerSort(a, b) {
    var ra = pickerRank(a);
    var rb = pickerRank(b);
    if (ra !== rb) return ra - rb;
    var av = a.remaining === null ? 9999 : a.remaining;
    var bv = b.remaining === null ? 9999 : b.remaining;
    if (av !== bv) return ra === 2 ? bv - av : av - bv;
    return String(a.data.name).localeCompare(String(b.data.name), 'zh-CN');
  }

  function selectSoon() {
    var has = false;
    for (var i = 0; i < recipeList.length; i++) {
      if (recipeList[i].status === 'soon') {
        recipeSel[recipeList[i].data.id] = true;
        has = true;
      }
    }
    return has;
  }

  function openRecipePicker() {
    if (!state.items.length) {
      UI.toast('冰箱里还没有食材，先添加一样吧', { type: 'error' });
      return;
    }
    recipeList = state.items.map(Ingredients.decorate).sort(pickerSort);
    recipeSel = Object.create(null);
    selectSoon();
    UI.renderRecipePicker(recipeList, recipeSel);
  }

  function setPickerAll(value) {
    recipeSel = Object.create(null);
    if (value) {
      for (var i = 0; i < recipeList.length; i++) recipeSel[recipeList[i].data.id] = true;
    }
    UI.renderRecipePicker(recipeList, recipeSel);
  }

  function runRecipe(useSoonOnly) {
    var picked = [];
    for (var i = 0; i < recipeList.length; i++) {
      if (useSoonOnly ? recipeList[i].status === 'soon' : recipeSel[recipeList[i].data.id]) {
        picked.push(recipeList[i]);
      }
    }
    if (!picked.length) {
      UI.toast(useSoonOnly ? '当前没有临期食材（0–3 天内到期）' : '请至少选择一样食材', { type: 'error' });
      return;
    }
    var key = String(state.settings.apiKey || '').trim();
    if (!key) {
      UI.toast('请先在「我的」页填写百炼 API Key', { type: 'error' });
      UI.closeModal('recipeModal');
      openSettings();
      return;
    }
    var names = picked.map(function (entry) { return entry.data.name; });
    var subtitle = '根据选中的 ' + picked.length + ' 种食材生成 · ' +
      (names.length > 5 ? names.slice(0, 5).join('、') + ' 等' : names.join('、'));
    UI.renderRecipeLoading(subtitle);
    Recipes.recommend(picked, key).then(function (recipes) {
      UI.renderRecipes(recipes, subtitle);
    }).catch(function (err) {
      UI.renderRecipeError(err && err.message ? err.message : '生成失败，请稍后重试。');
    });
  }

  function scanImage() {
    var key = String(state.settings.apiKey || '').trim();
    if (!key) {
      UI.toast('请先在设置页填写百炼 API Key', { type: 'error' });
      return;
    }
    var input = UI.el('scanFile');
    var file = input.files && input.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      UI.toast('图片请小于 5MB', { type: 'error' });
      input.value = '';
      return;
    }
    var button = UI.el('btnScan');
    button.disabled = true;
    UI.toast('正在识别图片…');
    var reader = new FileReader();
    reader.onload = function () {
      Recipes.recognizeImage(String(reader.result || ''), key)
        .then(function (result) {
          var nameNode = UI.el('fName');
          if (!nameNode.value.trim()) nameNode.value = result.name;
          if (!UI.el('fCategory').value.trim()) UI.el('fCategory').value = result.category;
          var filled = autoFillByName(nameNode.value.trim());
          UI.toast(filled ? '识别完成，已补全保质期等信息，请核对' : '识别完成，请核对信息');
        })
        .catch(function (err) {
          UI.toast(err && err.message ? err.message : '识别失败，请重试', { type: 'error' });
        })
        .then(function () {
          button.disabled = false;
          input.value = '';
        });
    };
    reader.onerror = function () {
      button.disabled = false;
      input.value = '';
      UI.toast('读取图片失败', { type: 'error' });
    };
    reader.readAsDataURL(file);
  }

  function saveQuickList() {
    if (!Storage.saveQuick(state.quick)) {
      UI.toast('保存失败：浏览器存储不可用', { type: 'error' });
      return false;
    }
    return true;
  }

  function submitQuickForm(event) {
    event.preventDefault();
    var values = UI.getQuickFormValues();
    if (!values.name) {
      UI.showQuickFormError('请填写标签名称');
      return;
    }
    var days = Number(values.shelfLifeDays);
    if (!Number.isInteger(days) || days < 1) {
      UI.showQuickFormError('保质期天数需为大于 0 的整数');
      return;
    }
    var row = Quick.normalize(values);
    if (!row) {
      UI.showQuickFormError('标签信息无效，请检查');
      return;
    }
    for (var i = 0; i < state.quick.length; i++) {
      if (state.quick[i].name === row.name) {
        UI.showQuickFormError('已有同名标签');
        return;
      }
    }
    state.quick.push(row);
    if (!saveQuickList()) return;
    UI.setQuickFormOpen(false);
    UI.renderQuickManager(state.quick);
    UI.renderQuickChips(state.quick);
    Storage.appendLog('设置', '', '添加快捷标签 ' + row.name);
    UI.toast('标签「' + row.name + '」已添加');
  }

  function onQuickRemove(event) {
    var button = event.target.closest ? event.target.closest('[data-quick-remove]') : null;
    if (!button) return;
    var name = button.getAttribute('data-quick-remove');
    state.quick = state.quick.filter(function (row) { return row.name !== name; });
    if (!saveQuickList()) return;
    UI.renderQuickManager(state.quick);
    UI.renderQuickChips(state.quick);
    Storage.appendLog('设置', '', '删除快捷标签 ' + name);
    UI.toast('已删除标签「' + name + '」');
  }

  function resetQuick() {
    UI.showConfirm({
      title: '恢复默认标签',
      message: '将清除你添加的标签与删除记录，恢复内置的常买食材列表。确定吗？',
      confirmText: '恢复默认',
      danger: false,
      onConfirm: function () {
        Storage.resetQuick();
        state.quick = Quick.defaults();
        UI.renderQuickManager(state.quick);
        UI.renderQuickChips(state.quick);
        UI.setQuickFormOpen(false);
        Storage.appendLog('设置', '', '恢复默认快捷标签');
        UI.toast('已恢复默认标签');
      }
    });
  }

  function openSettings() {
    UI.setApiKeyInput(state.settings.apiKey);
    UI.renderLogs(Storage.loadLogs());
    UI.renderQuickManager(state.quick);
    UI.showTab('settings');
    state.tab = 'settings';
  }

  function onTabClick(event) {
    var tab = event.target.closest ? event.target.closest('.tab-item') : null;
    if (!tab) return;
    var name = tab.getAttribute('data-tab');
    if (!name) return;
    if (name !== 'library' && state.managing) toggleManage(false);
    state.tab = name;
    if (name === 'settings') openSettings();
    else UI.showTab(name);
  }

  function bindEvents() {
    doc.addEventListener('click', onTabClick);
    doc.addEventListener('click', onQuickClick);
    doc.addEventListener('click', onQuickRemove);
    doc.addEventListener('click', onListClick);
    doc.addEventListener('change', onCheckChange);

    UI.el('btnQuickAdd').addEventListener('click', openAddModal);
    UI.el('btnEmptyAdd').addEventListener('click', openAddModal);
    UI.el('itemForm').addEventListener('submit', onFormSubmit);
    UI.el('itemForm').addEventListener('input', function (event) {
      if (event.target && event.target.id !== 'fId') UI.highlightQuick(null);
    });

    doc.addEventListener('click', onSuggestClick);
    var nameInput = UI.el('fName');
    nameInput.addEventListener('input', onNameInput);
    nameInput.addEventListener('keydown', onNameKeydown);
    nameInput.addEventListener('change', onNameChange);
    nameInput.addEventListener('focus', function () {
      if (String(nameInput.value || '').trim()) refreshSuggest(-1);
    });
    nameInput.addEventListener('blur', function () {
      global.setTimeout(function () { UI.hideNameSuggest(); }, 160);
    });

    UI.el('btnManage').addEventListener('click', function () { toggleManage(); });
    UI.el('btnExitManage').addEventListener('click', function () { toggleManage(false); });
    UI.el('btnSelectAll').addEventListener('click', function () { setAllSelected(true); });
    UI.el('btnSelectNone').addEventListener('click', function () { setAllSelected(false); });
    UI.el('btnBatchConsume').addEventListener('click', batchConsume);
    UI.el('btnBatchDelete').addEventListener('click', batchDelete);

    UI.el('searchInput').addEventListener('input', function () {
      state.search = String(this.value || '').trim();
      renderLibrary();
    });

    ['filterStatus', 'filterCategory', 'filterLocation'].forEach(function (id) {
      UI.el(id).addEventListener('change', function () {
        state.filters.status = UI.el('filterStatus').value;
        state.filters.category = UI.el('filterCategory').value;
        state.filters.location = UI.el('filterLocation').value;
        render();
      });
    });

    UI.el('btnImport').addEventListener('click', function () { UI.el('importFile').click(); });
    UI.el('importFile').addEventListener('change', onImportFile);
    UI.el('btnExport').addEventListener('click', function () {
      if (!state.items.length) {
        UI.toast('还没有食材可以导出', { type: 'error' });
        return;
      }
      Storage.exportJSON(state.items);
      Storage.appendLog('导出', '', '导出 ' + state.items.length + ' 件');
      UI.toast('已导出 ' + state.items.length + ' 件食材');
    });

    UI.el('btnToggleKey').addEventListener('click', function () {
      var input = UI.el('apiKeyInput');
      var shown = input.type === 'text';
      input.type = shown ? 'password' : 'text';
      UI.el('btnToggleKey').textContent = shown ? '显示' : '隐藏';
    });
    UI.el('btnSaveKey').addEventListener('click', function () {
      var value = UI.el('apiKeyInput').value.trim();
      state.settings.apiKey = value;
      if (Storage.saveSettings(state.settings)) {
        Storage.appendLog('设置', '', value ? '更新 API Key' : '清除 API Key');
        UI.toast(value ? 'API Key 已保存在本机' : '已清除本机 API Key');
      } else {
        UI.toast('保存失败：浏览器存储不可用', { type: 'error' });
      }
    });
    UI.el('btnClearLogs').addEventListener('click', function () {
      UI.showConfirm({
        title: '清空操作日志',
        message: '确定清空本机保存的最近 50 条操作记录吗？此操作不可撤销。',
        confirmText: '确认清空',
        onConfirm: function () {
          Storage.clearLogs();
          UI.renderLogs(Storage.loadLogs());
          renderOverview();
          UI.toast('操作日志已清空');
        }
      });
    });

    UI.el('btnToggleQuickForm').addEventListener('click', function () {
      UI.setQuickFormOpen(UI.el('quickForm').classList.contains('hidden'));
    });
    UI.el('btnCancelQuickForm').addEventListener('click', function () { UI.setQuickFormOpen(false); });
    UI.el('quickForm').addEventListener('submit', submitQuickForm);
    UI.el('btnResetQuick').addEventListener('click', resetQuick);

    UI.el('btnRecipe').addEventListener('click', openRecipePicker);
    UI.el('btnRecipePick').addEventListener('click', openRecipePicker);
    UI.el('btnRecipeRetry').addEventListener('click', function () { runRecipe(false); });
    UI.el('btnRecipeSoon').addEventListener('click', function () { runRecipe(true); });
    UI.el('btnRecipeGenerate').addEventListener('click', function () { runRecipe(false); });
    UI.el('btnPickerAll').addEventListener('click', function () { setPickerAll(true); });
    UI.el('btnPickerNone').addEventListener('click', function () { setPickerAll(false); });
    UI.el('pickerList').addEventListener('change', function (event) {
      var box = event.target;
      var id = box && typeof box.getAttribute === 'function' ? box.getAttribute('data-pick-id') : null;
      if (!id) return;
      if (box.checked) recipeSel[id] = true;
      else delete recipeSel[id];
      var row = box.closest ? box.closest('.pick-row') : null;
      if (row) row.classList.toggle('on', !!box.checked);
      UI.updatePickerCount(recipeList, recipeSel);
    });
    UI.el('btnScan').addEventListener('click', function () { UI.el('scanFile').click(); });
    UI.el('scanFile').addEventListener('change', scanImage);
  }

  function start() {
    UI.init();
    UI.renderQuickChips(state.quick);
    UI.showTab('home');
    bindEvents();
    render();
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
  else start();
})(window);
