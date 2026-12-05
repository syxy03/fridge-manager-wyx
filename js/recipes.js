(function (global) {
  'use strict';

  var BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
  var MODEL = 'qwen-plus';
  // 百炼视觉模型改名较频繁：优先用当前默认的 qwen3-vl-plus，遇到「模型不存在」再退回旧名
  var VISION_MODELS = ['qwen3-vl-plus', 'qwen-vl-plus'];

  function normalizeList(value) {
    if (Array.isArray(value)) {
      return value.map(function (v) { return String(v).trim(); }).filter(Boolean);
    }
    if (typeof value === 'string' && value.trim()) {
      return value.split(/[\n；;、,，]+/).map(function (v) { return v.trim(); }).filter(Boolean);
    }
    return [];
  }

  function parseContent(content) {
    if (Array.isArray(content)) {
      content = content.map(function (part) {
        return typeof part === 'string' ? part : (part && part.text ? part.text : '');
      }).join('');
    }
    if (typeof content !== 'string' || !content.trim()) return null;

    var text = content.trim();
    var fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
    if (fenced) text = fenced[1].trim();

    var parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      var start = text.indexOf('{');
      var end = text.lastIndexOf('}');
      if (start >= 0 && end > start) {
        try { parsed = JSON.parse(text.slice(start, end + 1)); } catch (e2) { parsed = null; }
      }
    }
    if (!parsed) {
      return [{
        name: 'AI 菜谱推荐',
        ingredientsText: '模型返回了非结构化内容，原文如下：',
        stepsText: text.slice(0, 2000)
      }];
    }

    var rows = Array.isArray(parsed) ? parsed : (parsed.recipes || parsed.data || parsed.result);
    if (!Array.isArray(rows)) return null;
    var recipes = rows.slice(0, 3).map(function (row) {
      if (!row || typeof row !== 'object') return null;
      var name = String(row.name || row.title || '').trim();
      var ingredients = normalizeList(row.ingredients || row.ingredientsText || row.material);
      var steps = normalizeList(row.steps || row.stepsText || row.instructions);
      if (!name && !ingredients.length && !steps.length) return null;
      return {
        name: name || '未命名菜谱',
        ingredients: ingredients,
        steps: steps
      };
    }).filter(Boolean);
    return recipes.length ? recipes : null;
  }

  function errorFromResponse(status, body) {
    var detail = '';
    try {
      var parsed = typeof body === 'string' ? JSON.parse(body) : body;
      detail = parsed && parsed.error && (parsed.error.message || parsed.error.code) || '';
    } catch (err) { detail = ''; }
    if (status === 401 || status === 403) return new Error('API Key 无效或无权限，请在设置页检查密钥。');
    if (status === 429) return new Error('调用过于频繁或额度不足，请稍后再试。');
    if (status >= 500) return new Error('百炼服务暂时不可用，请稍后重试。');
    return new Error('接口返回错误（' + status + '）' + (detail ? '：' + detail : ''));
  }

  function requestChat(payload, apiKey) {
    var options = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      body: JSON.stringify(payload)
    };

    var controller = typeof global.AbortController === 'function' ? new global.AbortController() : null;
    var timer = null;
    if (controller) {
      options.signal = controller.signal;
      timer = global.setTimeout(function () { controller.abort(); }, 60000);
    }

    return fetch(BASE_URL + '/chat/completions', options)
      .then(function (response) {
        return response.text().then(function (text) {
          if (!response.ok) throw errorFromResponse(response.status, text);
          var data;
          try { data = JSON.parse(text); } catch (err) { throw new Error('模型返回内容无法解析。'); }
          var message = data && data.choices && data.choices[0] && data.choices[0].message;
          if (!message || message.content === null || message.content === undefined) {
            throw new Error('模型没有返回内容。');
          }
          return message.content;
        });
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') throw new Error('请求超时，请检查网络后重试。');
        if (err instanceof TypeError || (err && err.name === 'TypeError')) {
          throw new Error('无法连接百炼接口，请检查网络或浏览器跨域设置。');
        }
        throw err;
      })
      .then(function (result) {
        if (timer) global.clearTimeout(timer);
        return result;
      }, function (err) {
        if (timer) global.clearTimeout(timer);
        throw err;
      });
  }

  function recommend(entries, apiKey) {
    var items = entries.map(function (entry) {
      return {
        name: entry.data.name,
        category: entry.data.category || '未分类',
        quantity: entry.data.quantity || '未填写',
        location: entry.data.location || '未填写',
        expiryDate: entry.expiryText,
        remainingDays: entry.remaining,
        note: entry.data.note || ''
      };
    });

    var system = '你是一位擅长家庭快手菜的中餐厨师。用户会给出一批即将到期的冰箱食材。' +
      '请优先用这些食材设计 2 到 3 道家常菜，可额外使用少量油盐酱醋、葱姜蒜等常备调料，不要引入昂贵或罕见食材。' +
      '每道菜给出菜名、用料清单和简明步骤。' +
      '只输出一个 JSON 对象，不要输出 Markdown 或解释文字，格式为：' +
      '{"recipes":[{"name":"菜名","ingredients":["用料1","用料2"],"steps":["步骤1","步骤2"]}]}';

    var payload = {
      model: MODEL,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: '以下是我的临期食材，请给出 2-3 道菜谱：\n' + JSON.stringify(items, null, 2) }
      ],
      temperature: 0.7,
      response_format: { type: 'json_object' }
    };

    return requestChat(payload, apiKey).then(function (content) {
      var recipes = parseContent(content);
      if (!recipes) throw new Error('模型没有返回可用的菜谱，请重试。');
      return recipes;
    });
  }

  function recognizeImage(dataUrl, apiKey) {
    var system = '你是食材识别助手。只输出 JSON 对象，不要输出 Markdown 或解释文字，' +
      '格式为：{"name":"食材名称","category":"分类"}。' +
      '分类只能是：蔬菜、水果、肉类、海鲜、蛋奶、主食、调味品、其他。无法识别时 name 返回空字符串。';
    var userContent = [
      { type: 'image_url', image_url: { url: dataUrl } },
      { type: 'text', text: '请识别图片中的食材，只返回 JSON，包含 name 和 category 两个字段。' }
    ];

    function isModelMissing(err) {
      var msg = String((err && err.message) || '');
      return /model not exist/i.test(msg) || /model_not_found/i.test(msg) || /model.*not.*support/i.test(msg);
    }

    function attempt(index) {
      var payload = {
        model: VISION_MODELS[index],
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userContent }
        ],
        temperature: 0.2
      };
      return requestChat(payload, apiKey).catch(function (err) {
        if (isModelMissing(err)) {
          if (index + 1 < VISION_MODELS.length) return attempt(index + 1);
          throw new Error('当前账号或地域没有可用的视觉模型（已尝试 ' + VISION_MODELS.join('、') +
            '）。请在百炼控制台确认已开通图像理解模型，或改用文字添加食材。');
        }
        throw err;
      });
    }

    return attempt(0).then(function (content) {
      var text = typeof content === 'string' ? content : JSON.stringify(content);
      var trimmed = text.trim();
      var fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
      if (fenced) trimmed = fenced[1].trim();
      var parsed = null;
      try {
        parsed = JSON.parse(trimmed);
      } catch (err) {
        var start = trimmed.indexOf('{');
        var end = trimmed.lastIndexOf('}');
        if (start >= 0 && end > start) {
          try { parsed = JSON.parse(trimmed.slice(start, end + 1)); } catch (e2) { parsed = null; }
        }
      }
      if (!parsed) throw new Error('识别结果无法解析，请重试。');
      var name = String(parsed.name || '').trim().slice(0, 40);
      var category = String(parsed.category || '').trim().slice(0, 20);
      if (!name) throw new Error('没有识别到食材，请手动填写。');
      var allowed = ['蔬菜', '水果', '肉类', '海鲜', '蛋奶', '主食', '调味品', '其他'];
      if (allowed.indexOf(category) < 0) category = '其他';
      return { name: name, category: category };
    });
  }

  global.FridgeRecipes = { recommend: recommend, recognizeImage: recognizeImage };
})(window);
