(function (global) {
  'use strict';

  var MS_DAY = 24 * 60 * 60 * 1000;

  function parseDate(text) {
    if (typeof text !== 'string') return null;
    var parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
    if (!parts) return null;
    var date = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
    if (date.getFullYear() !== Number(parts[1]) ||
        date.getMonth() !== Number(parts[2]) - 1 ||
        date.getDate() !== Number(parts[3])) return null;
    return date;
  }

  function formatDate(date) {
    var m = String(date.getMonth() + 1).padStart(2, '0');
    var d = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + '-' + m + '-' + d;
  }

  function today() {
    var now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function expiryDate(item) {
    var bought = parseDate(item.purchaseDate);
    if (!bought) return null;
    var days = Number(item.shelfLifeDays);
    if (!Number.isFinite(days)) return null;
    return new Date(bought.getFullYear(), bought.getMonth(), bought.getDate() + Math.floor(days));
  }

  function remainingDays(item) {
    var expiry = expiryDate(item);
    if (!expiry) return null;
    return Math.round((expiry.getTime() - today().getTime()) / MS_DAY);
  }

  function statusOf(item) {
    var left = remainingDays(item);
    if (left === null) return 'unknown';
    if (left < 0) return 'expired';
    if (left <= 3) return 'soon';
    return 'fresh';
  }

  function decorate(item) {
    var left = remainingDays(item);
    var expiry = expiryDate(item);
    return {
      data: item,
      remaining: left,
      expiryText: expiry ? formatDate(expiry) : '—',
      status: statusOf(item)
    };
  }

  function statusText(entry) {
    if (entry.remaining === null) return '日期异常';
    if (entry.remaining < 0) return '已过期 ' + Math.abs(entry.remaining) + ' 天';
    if (entry.remaining === 0) return '今天到期';
    if (entry.status === 'soon') return '剩 ' + entry.remaining + ' 天';
    return '剩 ' + entry.remaining + ' 天';
  }

  function stats(items) {
    var result = { total: items.length, soon: 0, expired: 0 };
    for (var i = 0; i < items.length; i++) {
      var status = statusOf(items[i]);
      if (status === 'soon') result.soon++;
      if (status === 'expired') result.expired++;
    }
    return result;
  }

  function filterAndSort(items, filters) {
    filters = filters || {};
    var list = items.map(decorate);
    if (filters.status && filters.status !== 'all') {
      list = list.filter(function (entry) { return entry.status === filters.status; });
    }
    if (filters.category && filters.category !== 'all') {
      list = list.filter(function (entry) { return entry.data.category === filters.category; });
    }
    if (filters.location && filters.location !== 'all') {
      list = list.filter(function (entry) { return entry.data.location === filters.location; });
    }
    list.sort(function (a, b) {
      var av = a.expiryText === '—' ? '9999-12-31' : a.expiryText;
      var bv = b.expiryText === '—' ? '9999-12-31' : b.expiryText;
      if (av < bv) return -1;
      if (av > bv) return 1;
      return String(a.data.name).localeCompare(String(b.data.name), 'zh-CN');
    });
    return list;
  }

  function options(items, field) {
    var seen = Object.create(null);
    var result = [];
    for (var i = 0; i < items.length; i++) {
      var value = String(items[i][field] || '').trim();
      if (value && !seen[value]) {
        seen[value] = true;
        result.push(value);
      }
    }
    result.sort(function (a, b) { return a.localeCompare(b, 'zh-CN'); });
    return result;
  }

  function soonEntries(items) {
    return items.map(decorate).filter(function (entry) {
      return entry.status === 'soon' && entry.remaining !== null;
    });
  }

  global.FridgeIngredients = {
    parseDate: parseDate,
    formatDate: formatDate,
    today: today,
    expiryDate: expiryDate,
    remainingDays: remainingDays,
    statusOf: statusOf,
    statusText: statusText,
    decorate: decorate,
    stats: stats,
    filterAndSort: filterAndSort,
    options: options,
    soonEntries: soonEntries
  };
})(window);
