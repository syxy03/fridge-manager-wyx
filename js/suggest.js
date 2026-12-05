(function (global) {
  'use strict';

  // 名称自动补全的候选合并与匹配：快捷标签（预设）+ 历史食材（用户自己填过的）。
  // 历史记录更贴近真实习惯，同名时优先用它的分类、位置与保质期。

  function normalize(text) {
    return String(text === null || text === undefined ? '' : text)
      .toLowerCase()
      .replace(/[\s\u3000]+/g, '');
  }

  function scoreOf(name, keyword) {
    var n = normalize(name);
    var k = normalize(keyword);
    if (!k || !n) return 0;
    if (n === k) return 100;
    var idx = n.indexOf(k);
    if (idx === 0) return 80;
    if (idx > 0) return Math.max(40, 60 - idx);
    return 0;
  }

  function historyRows(items) {
    var map = Object.create(null);
    var rows = [];
    var list = Array.isArray(items) ? items : [];
    for (var i = 0; i < list.length; i++) {
      var src = list[i] || {};
      var name = String(src.name || '').trim();
      if (!name) continue;
      var key = normalize(name);
      var row = map[key];
      if (!row) {
        row = map[key] = {
          name: name,
          category: '',
          quantity: '',
          location: '',
          shelfLifeDays: 0,
          count: 0,
          source: 'history'
        };
        rows.push(row);
      }
      row.count += 1;
      if (src.category) row.category = String(src.category).trim();
      if (src.quantity) row.quantity = String(src.quantity).trim();
      if (src.location) row.location = String(src.location).trim();
      var days = Number(src.shelfLifeDays);
      if (Number.isInteger(days) && days > 0) row.shelfLifeDays = days;
    }
    return rows;
  }

  function build(presets, items) {
    var map = Object.create(null);
    var rows = [];
    var list = Array.isArray(presets) ? presets : [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i] || {};
      var name = String(p.name || '').trim();
      if (!name) continue;
      var key = normalize(name);
      if (map[key]) continue;
      var row = {
        name: name,
        category: String(p.category || '').trim(),
        quantity: String(p.quantity || '').trim(),
        location: String(p.location || '').trim(),
        shelfLifeDays: Number(p.shelfLifeDays) > 0 ? Math.round(Number(p.shelfLifeDays)) : 0,
        count: 1,
        source: 'preset'
      };
      map[key] = row;
      rows.push(row);
    }

    var hist = historyRows(items);
    for (var j = 0; j < hist.length; j++) {
      var h = hist[j];
      var hKey = normalize(h.name);
      var exist = map[hKey];
      if (!exist) {
        map[hKey] = h;
        rows.push(h);
        continue;
      }
      exist.category = h.category || exist.category;
      exist.quantity = h.quantity || exist.quantity;
      exist.location = h.location || exist.location;
      exist.shelfLifeDays = h.shelfLifeDays || exist.shelfLifeDays;
      exist.count += h.count;
      exist.source = 'history';
    }
    return rows;
  }

  function search(keyword, candidates, limit) {
    var rows = Array.isArray(candidates) ? candidates : [];
    var max = limit > 0 ? limit : 6;
    var scored = [];
    for (var i = 0; i < rows.length; i++) {
      var score = scoreOf(rows[i].name, keyword);
      if (score > 0) scored.push({ score: score, row: rows[i] });
    }
    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (b.row.count !== a.row.count) return b.row.count - a.row.count;
      if (a.row.name.length !== b.row.name.length) return a.row.name.length - b.row.name.length;
      return String(a.row.name).localeCompare(String(b.row.name), 'zh-CN');
    });
    var out = [];
    for (var j = 0; j < scored.length && out.length < max; j++) out.push(scored[j].row);
    return out;
  }

  function findByName(name, candidates) {
    var key = normalize(name);
    if (!key) return null;
    var rows = Array.isArray(candidates) ? candidates : [];
    for (var i = 0; i < rows.length; i++) {
      if (normalize(rows[i].name) === key) return rows[i];
    }
    return null;
  }

  function describe(row) {
    if (!row) return '';
    var parts = [];
    if (row.category) parts.push(row.category);
    if (row.location) parts.push(row.location);
    if (row.shelfLifeDays) parts.push(row.shelfLifeDays + ' 天');
    return parts.join(' · ');
  }

  global.FridgeSuggest = {
    normalize: normalize,
    build: build,
    search: search,
    findByName: findByName,
    describe: describe
  };
})(window);
