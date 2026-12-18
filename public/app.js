'use strict';
const el = id => document.getElementById(id);
const count = n => Number(n).toLocaleString('en-GB');
const pct = n => (100*n).toFixed(2)+'%';
const score = n => Number(n).toPrecision(5);
const money = new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const labels = {
  outgoing_txn_count_24h:'Outgoing payments · 24h',
  time_since_last_outgoing_txn_minutes:'Last outgoing · min',
  outgoing_1h:'Outgoing payments · 1h', recipients_24h:'Recipients · 24h',
  incoming_24h:'Incoming payments · 24h', senders_24h:'Senders · 24h',
  count_ratio:'Payment count ratio', incoming_gap_min:'Incoming gap · min',
  mean_paid_24h:'Mean paid · 24h', usd_ratio:'USD ratio'
};
let metrics, selected, page = 1, request = 0, revision = 0;

function node(tag, text) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  return item;
}

async function api(path, options) {
  const response = await fetch('/api/'+path, options);
  if (!response.ok) throw new Error('Request failed');
  return response.json();
}

function compare() {
  if (!metrics) return;
  const budget = Number(el('budget').value);
  const reviews = budget * 2;
  const minutes = el('minutes');
  const hours = minutes.checkValidity()
    ? count(Number((minutes.valueAsNumber * reviews / 60).toFixed(1)))+' review hours'
    : 'Enter 1–1,440 whole minutes per review';
  el('summary').textContent = count(reviews)+' reviews over two days · '+hours;
  el('comparison').replaceChildren();
  for (const model of metrics.models) {
    const hits = Number(model['hits'+budget]);
    const tr = node('tr');
    if (model.name === 'Final 12') tr.className = 'selected';
    for (const value of [model.name,hits,metrics.positives-hits,pct(hits/reviews),
      pct(hits/metrics.positives),Number(model.ap).toFixed(4),Number(model.roc_auc).toFixed(4)]) {
      tr.append(node('td',value));
    }
    el('comparison').append(tr);
  }
}

function chart(id, values) {
  const target = el(id);
  target.replaceChildren();
  if (!values) {
    target.textContent = 'Individual explanations are available for the first 239 payments each day.';
    return;
  }
  const entries = Object.entries(values).sort((a,b)=> Math.abs(b[1])-Math.abs(a[1]));
  const peak = Math.abs(entries[0]?.[1]) || 1;
  for (const [key,raw] of entries) {
    const value = Number(raw);
    const row = node('div');
    row.className = value < 0 ? 'feature negative' : 'feature';
    const bar = node('progress');
    bar.max = peak;
    bar.value = Math.abs(value);
    bar.setAttribute('aria-hidden','true');
    const sign = id === 'local' && value > 0 ? '+' : '';
    row.append(node('span',labels[key] ?? key),bar,node('b',sign+value.toFixed(4)));
    target.append(row);
  }
}

function resetSimulation() {
  revision++;
  el('submit').disabled = !selected;
  el('issue').textContent = '';
  el('score').textContent = '—';
}

function selectRow(row, tr) {
  selected = row;
  resetSimulation();
  for (const line of el('rows').children) {
    line.classList.toggle('selected',line === tr);
    line.querySelector('button').setAttribute('aria-pressed',String(line === tr));
  }
  const title = el('day').selectedOptions[0].text+' · Rank '+count(row.rank);
  el('selection').textContent = el('localTitle').textContent = title;
  el('amount').value = row.amount;
  el('format').value = row.payment_format;
  el('original').textContent = score(row.score);
  el('inputs').replaceChildren();
  for (const [key,value] of Object.entries(row.features)) {
    if (key === 'Amount Paid' || key === 'Payment Format') continue;
    el('inputs').append(node('dt',labels[key] ?? key),node('dd',value ?? 'Missing'));
  }
  chart('local',row.shap);
}

async function showPage(n) {
  const token = ++request;
  selected = null;
  resetSimulation();
  el('prev').disabled = el('next').disabled = true;
  el('rows').replaceChildren();
  el('local').replaceChildren();
  el('inputs').replaceChildren();
  el('form').reset();
  el('original').textContent = '—';
  el('localTitle').textContent = el('selection').textContent = 'Select a payment';
  el('page').textContent = 'Loading…';
  el('error').textContent = '';
  try {
    const data = await api('transactions?day='+el('day').value+'&page='+n);
    if (token !== request) return;
    const pages = Math.ceil(data.total/10);
    page = n;
    for (const row of data.transactions) {
      const tr = node('tr');
      const rank = node('td');
      const button = node('button',count(row.rank));
      button.setAttribute('aria-label','Inspect rank '+row.rank);
      rank.append(button);
      tr.append(rank);
      for (const value of [row.payment_format,money.format(row.amount),count(row.velocity),score(row.score)]) {
        tr.append(node('td',value));
      }
      tr.onclick = () => selectRow(row,tr);
      el('rows').append(tr);
    }
    if (data.transactions.length) selectRow(data.transactions[0],el('rows').firstElementChild);
    el('page').textContent = pages ? count(page)+' of '+count(pages) : 'No payments';
    el('prev').disabled = page <= 1;
    el('next').disabled = page >= pages;
  } catch {
    if (token === request) {
      const retry = node('button','Retry loading payments');
      retry.onclick = () => showPage(n);
      el('page').replaceChildren(retry);
    }
  }
}

el('form').oninput = resetSimulation;
el('form').onsubmit = async event => {
  event.preventDefault();
  if (!selected) return;
  const token = ++revision;
  el('submit').disabled = true;
  el('issue').textContent = '';
  el('score').textContent = '…';
  const features = {...selected.features,'Amount Paid':el('amount').valueAsNumber,
    'Payment Format':el('format').value};
  try {
    const data = await api('predict',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(features)});
    if (token === revision) el('score').textContent = score(data.score);
  } catch {
    if (token === revision) {
      el('score').textContent = '—';
      el('issue').textContent = 'Unable to score this payment. Check the inputs and retry.';
    }
  } finally {
    if (token === revision) el('submit').disabled = false;
  }
};

el('prev').onclick = () => showPage(page-1);
el('next').onclick = () => showPage(page+1);
el('minutes').oninput = el('budget').onchange = compare;
async function start() {
  try {
    metrics = await api('metrics');
    const model = metrics.models.find(m => m.name === 'Final 12');
    el('count').textContent = count(metrics.validation_count);
    el('positives').textContent = count(metrics.positives);
    el('ap').textContent = Number(model.ap).toFixed(4);
    el('auc').textContent = Number(model.roc_auc).toFixed(4);
    el('format').replaceChildren(...metrics.payment_formats.map(name => new Option(name,name)));
    compare();
    chart('global',metrics.importance);
    el('day').onchange = () => showPage(1);
    await showPage(1);
  } catch {
    el('error').textContent = 'Results unavailable. Refresh to retry.';
    el('page').textContent = 'Unavailable';
  }
}
start();
