'use strict';

// 隔离第三方返回的脚本，行情变量只通过 postMessage 传回。
function quoteFrame(url, expression) {
  return new Promise(resolve => {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.sandbox = 'allow-scripts';
    const finish = data => {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      frame.remove();
      resolve(data);
    };
    const receive = event => {
      if (event.source === frame.contentWindow && Array.isArray(event.data)) finish(event.data);
    };
    const timer = setTimeout(() => finish([]), 6500);
    window.addEventListener('message', receive);
    frame.srcdoc = '<!doctype html><meta charset="utf-8"><script>let bars=[];function saveQuote(v){bars=v;}</script>' +
      '<script charset="gbk" src="' + url + '"></script><script>parent.postMessage(' + expression + ',"*")</script>';
    document.body.append(frame);
  });
}

function parseQuote(price, stamp) {
  price = Number(price);
  if (!Number.isFinite(price) || price <= 0 || !/^[0-9]{14}$/.test(stamp)) return null;
  const time = stamp.slice(4, 6) + '/' + stamp.slice(6, 8) + ' ' + stamp.slice(8, 10) + ':' + stamp.slice(10, 12);
  return {price, time, stamp};
}

async function tencent(keys) {
  const values = await quoteFrame('https://qt.gtimg.cn/q=' + keys.join(',') + '?_=' + Date.now(),
    JSON.stringify(keys) + '.map(k=>window["v_"+k])');
  return keys.map((key, i) => {
    const fields = typeof values[i] === 'string' ? values[i].split('~') : [];
    return fields[2] === key.slice(2) ? parseQuote(fields[3], fields[30]) : null;
  });
}

async function sina(key) {
  const rows = await quoteFrame('https://quotes.sina.cn/cn/api/jsonp_v2.php/saveQuote/CN_MarketDataService.getKLineData' +
    '?symbol=' + key + '&scale=1&datalen=1&_=' + Date.now(), 'bars');
  const bar = rows.at(-1);
  return bar && typeof bar.day === 'string' ? parseQuote(bar.close, bar.day.replace(/[-: ]/g, '')) : null;
}

const beijing = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23'
});

// 只有交易日历确认交易后，worker 才会发布当天的记录。
function inSession(sessionDate, now = new Date()) {
  const clock = beijing.format(now);
  if (clock.slice(0, 10) !== sessionDate) return false;
  const weekday = new Date(sessionDate + 'T00:00:00Z').getUTCDay();
  const hhmm = clock.slice(11, 16);
  return weekday >= 1 && weekday <= 5 &&
    ((hhmm >= '09:30' && hhmm < '11:30') || (hhmm >= '13:00' && hhmm < '15:00'));
}

function clearQuotes(nodes) {
  for (const node of nodes) {
    node.textContent = '';
    node.title = '';
  }
}

async function updateQuotes(nodes, sessionDate, now = null) {
  const current = () => now || new Date();
  if (!inSession(sessionDate, current())) return clearQuotes(nodes);
  const sessionStamp = sessionDate.replaceAll('-', '');
  const pending = new Map();
  for (const node of nodes) {
    const code = node.dataset.code;
    if (!/^[0-9]{6}[.](SH|SZ)$/.test(code)) continue;
    const key = code.slice(-2).toLowerCase() + code.slice(0, 6);
    if (!pending.has(key)) pending.set(key, []);
    pending.get(key).push(node);
  }
  if (!pending.size) return;
  const keys = Array.from(pending.keys());
  const primary = await tencent(keys);
  if (!inSession(sessionDate, current())) return clearQuotes(nodes);
  await Promise.all(keys.map(async (key, i) => {
    let quote = primary[i];
    let source = '腾讯财经';
    if (!quote || !quote.stamp.startsWith(sessionStamp)) {
      if (!inSession(sessionDate, current())) return clearQuotes(nodes);
      quote = await sina(key);
      if (!inSession(sessionDate, current())) return clearQuotes(nodes);
      if (!quote?.stamp.startsWith(sessionStamp)) quote = null;
      source = '新浪财经 · 1分钟线';
    }
    for (const node of pending.get(key)) {
      node.textContent = quote ? '现价 ' + quote.price.toFixed(2) : '报价暂缺';
      node.title = quote ? source + ' · ' + quote.time : '';
      if (quote) append(node, 'span', '', quote.time);
    }
  }));
}
