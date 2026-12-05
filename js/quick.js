(function (global) {
  'use strict';

  // 常买食材预设：数量与保质期是常见家庭用量的参考值，点击后仍可修改。
  var PRESETS = [
    { name: '鸡蛋', category: '蛋奶', quantity: '10 个', location: '冷藏室', shelfLifeDays: 30 },
    { name: '牛奶', category: '蛋奶', quantity: '1 盒', location: '冷藏室', shelfLifeDays: 7 },
    { name: '酸奶', category: '蛋奶', quantity: '4 杯', location: '冷藏室', shelfLifeDays: 14 },
    { name: '苹果', category: '水果', quantity: '4 个', location: '保鲜抽屉', shelfLifeDays: 14 },
    { name: '香蕉', category: '水果', quantity: '1 把', location: '保鲜抽屉', shelfLifeDays: 5 },
    { name: '西红柿', category: '蔬菜', quantity: '3 个', location: '保鲜抽屉', shelfLifeDays: 7 },
    { name: '青菜', category: '蔬菜', quantity: '1 把', location: '保鲜抽屉', shelfLifeDays: 5 },
    { name: '黄瓜', category: '蔬菜', quantity: '2 根', location: '保鲜抽屉', shelfLifeDays: 7 },
    { name: '土豆', category: '蔬菜', quantity: '1 袋', location: '保鲜抽屉', shelfLifeDays: 30 },
    { name: '猪肉', category: '肉类', quantity: '500g', location: '冷冻室', shelfLifeDays: 180 },
    { name: '鸡肉', category: '肉类', quantity: '500g', location: '冷冻室', shelfLifeDays: 180 },
    { name: '豆腐', category: '豆制品', quantity: '1 盒', location: '冷藏室', shelfLifeDays: 5 },
    { name: '大米', category: '主食', quantity: '1 袋', location: '储物柜', shelfLifeDays: 365 },
    { name: '面包', category: '主食', quantity: '1 袋', location: '门架', shelfLifeDays: 7 }
  ];

  function defaults() {
    return PRESETS.map(function (row) {
      return {
        name: row.name,
        category: row.category,
        quantity: row.quantity,
        location: row.location,
        shelfLifeDays: row.shelfLifeDays
      };
    });
  }

  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var name = String(raw.name || '').trim().slice(0, 20);
    var days = Number(raw.shelfLifeDays);
    if (!name || !Number.isInteger(days) || days < 1) return null;
    return {
      name: name,
      category: String(raw.category || '').trim().slice(0, 20),
      quantity: String(raw.quantity || '').trim().slice(0, 30),
      location: String(raw.location || '').trim().slice(0, 20),
      shelfLifeDays: days
    };
  }

  function list(custom) {
    return Array.isArray(custom) ? custom : defaults();
  }

  function find(name, custom) {
    var target = String(name || '').trim();
    var rows = list(custom);
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].name === target) return rows[i];
    }
    return null;
  }

  global.FridgeQuick = { defaults: defaults, normalize: normalize, list: list, find: find };
})(window);
