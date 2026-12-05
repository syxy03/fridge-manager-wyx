(function (global) {
  'use strict';

  var ITEMS_KEY = 'fridge.items.v1';
  var SETTINGS_KEY = 'fridge.settings.v1';
  var LOG_KEY = 'fridge.logs.v1';
  var COUNTER_KEY = 'fridge.stats.v1';
  var QUICK_KEY = 'fridge.quick.v1';

  function uid() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'item-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function read(key, fallback) {
    try {
      var raw = global.localStorage.getItem(key);
      if (!raw) return fallback;
      var value = JSON.parse(raw);
      return value == null ? fallback : value;
    } catch (err) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  function loadItems() {
    var value = read(ITEMS_KEY, []);
    return Array.isArray(value) ? value : [];
  }

  function saveItems(items) {
    return write(ITEMS_KEY, items);
  }

  function loadSettings() {
    var value = read(SETTINGS_KEY, {});
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { apiKey: '' };
    return { apiKey: typeof value.apiKey === 'string' ? value.apiKey : '' };
  }

  function saveSettings(settings) {
    return write(SETTINGS_KEY, { apiKey: String(settings.apiKey || '').trim() });
  }

  function loadLogs() {
    var value = read(LOG_KEY, []);
    return Array.isArray(value) ? value.slice(0, 50) : [];
  }

  function appendLog(action, target, detail) {
    var logs = loadLogs();
    logs.unshift({
      at: new Date().toISOString(),
      action: String(action || ''),
      target: String(target || ''),
      detail: String(detail || '')
    });
    if (logs.length > 50) logs = logs.slice(0, 50);
    write(LOG_KEY, logs);
    return logs;
  }

  function clearLogs() {
    write(LOG_KEY, []);
  }

  function loadCounters() {
    var value = read(COUNTER_KEY, {});
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { consumed: 0 };
    var count = Number(value.consumed);
    return { consumed: Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0 };
  }

  function bumpConsumed(delta) {
    var counters = loadCounters();
    counters.consumed = Math.max(0, counters.consumed + delta);
    write(COUNTER_KEY, counters);
    return counters.consumed;
  }

  // 返回 null 表示尚未自定义，使用内置预设；返回数组则用自定义列表（可为空数组）。
  function loadQuick() {
    var value = read(QUICK_KEY, null);
    if (!Array.isArray(value)) return null;
    var rows = [];
    for (var i = 0; i < value.length; i++) {
      var row = global.FridgeQuick ? global.FridgeQuick.normalize(value[i]) : null;
      if (row) rows.push(row);
    }
    return rows;
  }

  function saveQuick(rows) {
    return write(QUICK_KEY, rows);
  }

  function resetQuick() {
    return write(QUICK_KEY, null);
  }

  function todayStamp() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function exportJSON(items) {
    var payload = {
      app: 'fridge-manager',
      version: 1,
      exportedAt: new Date().toISOString(),
      items: items
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = '冰箱食材备份_' + todayStamp() + '.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function asText(value, maxLength) {
    if (value === null || value === undefined) return '';
    return String(value).trim().slice(0, maxLength);
  }

  function normalizeItem(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var name = asText(raw.name, 40);
    var purchaseDate = asText(raw.purchaseDate, 10);
    var days = Number(raw.shelfLifeDays);
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) return null;
    if (!Number.isFinite(days) || days < 1) return null;
    var parsed = new Date(purchaseDate + 'T00:00:00');
    if (isNaN(parsed.getTime())) return null;

    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
      name: name,
      category: asText(raw.category, 20),
      quantity: asText(raw.quantity, 30),
      location: asText(raw.location, 20),
      purchaseDate: purchaseDate,
      shelfLifeDays: Math.floor(days),
      note: asText(raw.note, 200),
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString()
    };
  }

  function parseImport(text) {
    var data;
    var cleanText = String(text || '').replace(/^\uFEFF/, '');
    try {
      data = JSON.parse(cleanText);
    } catch (err) {
      return { error: '文件不是有效的 JSON，请重新选择备份文件。' };
    }
    var rows = Array.isArray(data) ? data : (data && Array.isArray(data.items) ? data.items : null);
    if (!rows) return { error: 'JSON 中没有找到食材列表。' };

    var items = [];
    var skipped = 0;
    for (var i = 0; i < rows.length; i++) {
      var item = normalizeItem(rows[i]);
      if (item) items.push(item);
      else skipped++;
    }
    if (!items.length) return { error: '没有可用的食材记录，请检查文件字段是否完整。' };
    return { items: items, skipped: skipped };
  }

  global.FridgeStorage = {
    uid: uid,
    loadItems: loadItems,
    saveItems: saveItems,
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    loadLogs: loadLogs,
    appendLog: appendLog,
    clearLogs: clearLogs,
    loadCounters: loadCounters,
    bumpConsumed: bumpConsumed,
    loadQuick: loadQuick,
    saveQuick: saveQuick,
    resetQuick: resetQuick,
    exportJSON: exportJSON,
    parseImport: parseImport
  };
})(window);
