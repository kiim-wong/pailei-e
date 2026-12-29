'use strict';

function append(parent, tag, className, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent.append(element);
  return element;
}

function position(value) {
  return value.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + '%';
}

function renderStock(parent, stock, estimated) {
  const row = append(parent, 'tr', 'stock');
  const name = append(row, 'th', 'name', stock.name);
  name.scope = 'row';
  append(name, 'span', 'code', stock.code);
  append(row, 'td', 'weight', position(stock.weight));
  const entry = append(row, 'td', 'entry', stock.entry?.toFixed(4) ?? '—');
  if (estimated && stock.entry !== null) append(entry, 'span', 'exit-date', '分钟估价');
  const exit = append(row, 'td', 'exit', stock.exit?.toFixed(2) ?? '—');
  if (stock.exit_date) append(exit, 'span', 'exit-date', stock.exit_date.slice(5));
  if (stock.open === true && stock.net === null) {
    const quote = append(row.cells[2], 'small', 'quote');
    quote.dataset.code = stock.code;
  }
  if (stock.net === null) {
    append(row, 'td', 'pending', stock.status);
  } else {
    const sign = stock.net > 0 ? '+' : '';
    const tone = stock.net > 0 ? 'up' : stock.net < 0 ? 'down' : '';
    append(row, 'td', 'profit ' + tone, sign + stock.net.toFixed(2) + '%');
  }
}

const periods = document.getElementById('records');
const range = document.getElementById('range');
function render(days) {
  periods.replaceChildren();
  range.textContent = days.length ? days.at(-1).date.replaceAll('-', '.') + ' — ' + days[0].date.replaceAll('-', '.') : '';
  if (!days.length) append(periods, 'p', 'empty', '等待首个交易日出池');
  const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'Asia/Shanghai' });
  for (const day of days) {
    const group = append(periods, 'article', 'day');
    const summary = append(group, 'header', 'summary');
    const heading = append(summary, 'h2', 'date', day.date.slice(5).replace('-', '/'));
    append(heading, 'span', 'weekday', weekday.format(new Date(day.date)));
    if (day.source) heading.title = day.source;
    const positionBox = append(summary, 'div', 'total');
    append(positionBox, 'span', 'label', '建议总仓位');
    append(positionBox, 'strong', '', day.total == null ? '—' : position(day.total));
    if (day.risk) append(positionBox, 'span', 'risk', day.risk);
    else if (day.source && !day.source.includes('稳健双因子')) append(positionBox, 'span', 'risk', '原策略');
    const meter = append(positionBox, 'div', 'meter');
    meter.style.setProperty('--weight', (day.total ?? 0) + '%');
    if (!day.rows.length) {
      append(group, 'p', 'empty', day.status || '当日空仓');
      continue;
    }
    const table = append(group, 'table', 'stocks');
    table.setAttribute('aria-label', day.date + ' 开仓明细');
    const header = table.createTHead().insertRow();
    for (const text of ['股票 / 代码', '建议仓位', '开仓价', '次日卖价', '次日净收益']) {
      append(header, 'th', '', text).scope = 'col';
    }
    const body = table.createTBody();
    for (const stock of day.rows) renderStock(body, stock, day.source?.includes('分钟估价'));
  }
}

let previous = '';
let sessionDate = '';
async function refresh() {
  const notice = document.getElementById('notice');
  try {
    const response = await fetch('./data.json', {cache: 'no-store', signal: AbortSignal.timeout(10000)});
    if (!response.ok) throw new Error('策略数据不可用');
    const raw = await response.text();
    if (raw !== previous) {
      const days = JSON.parse(raw).slice(0, 7);
      render(days);
      sessionDate = days[0]?.date || '';
      previous = raw;
    }
    notice.textContent = '';
  } catch {
    clearQuotes(document.querySelectorAll('.quote'));
    notice.textContent = '策略数据更新失败，已暂停取价，1 分钟后重试。';
    return;
  }
  await updateQuotes(document.querySelectorAll('.quote'), sessionDate);
}

refresh();
setInterval(refresh, 60000);
