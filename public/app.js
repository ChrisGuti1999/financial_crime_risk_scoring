'use strict';
const el = id => document.getElementById(id);
const count = n => n.toLocaleString('en-US');
const pct = n => (100*n).toFixed(2)+'%';
const usd = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const fields = {
  outgoing_txn_count_24h:'Outgoing · 24h', time_since_last_outgoing_txn_minutes:'Last outgoing · min',
  outgoing_1h:'Outgoing · 1h', recipients_24h:'Recipients · 24h', incoming_24h:'Incoming · 24h',
  senders_24h:'Senders · 24h', count_ratio:'In/out count ratio', incoming_gap_min:'Last incoming · min',
  mean_paid_24h:'Mean paid · USD', usd_ratio:'In/out USD ratio'
};
let metrics, original, page = 1, day = '2022-09-09', request = 0, revision = 0, contributions;
const inputs = {'Amount Paid':el('amount'), 'Payment Format':el('format')};
function tag(name, text, cls) {
  const node = document.createElement(name);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
for (const [key,label] of Object.entries(fields)) {
  const wrapper = tag('label',label);
  const input = tag('input');
  input.type = 'number';
  input.min = 0;
  input.required = !/ratio|minutes|gap|mean/.test(key);
  input.step = input.required ? 1 : 'any';
  input.placeholder = 'No history';
  inputs[key] = input;
  wrapper.append(input);
  el('history').append(wrapper);
}
for (let i=0;i<64;i++) el('scale').append(tag('i'));

async function api(path, data) {
  const options = data ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {};
  const response = await fetch('/api/'+path,options);
  if (!response.ok) throw new Error('Request failed');
  return response.json();
}

function compare() {
  if (!metrics) return;
  const key = 'hits'+el('budget').value;
  const reviews = 2*Number(el('budget').value);
  const baseline = metrics.models.find(m=>m.name==='Model C')[key];
  const final = metrics.models.find(m=>m.name==='Final 12')[key];
  el('gain').textContent = Math.round(100*(final/baseline-1))+'%';
  el('hours').textContent = el('minutes').checkValidity() ?
    count(reviews)+' reviews · '+count(+(reviews*el('minutes').valueAsNumber/60).toFixed(1))+' hours over two days' :
    'Enter 1–1,440 whole minutes.';
  el('performance').replaceChildren();
  for (const [index,m] of metrics.models.entries()) {
    const hits = m[key];
    const label = {'Final 12':'Final model · 12 inputs','Challenger 7':'Challenger · 7 inputs','Model C':'Benchmark · 3 inputs'}[m.name];
    if (!el('bar'+index)) {
      const line = tag('div',undefined,'flex');
      const number = tag('b');
      number.id = 'hits'+index;
      line.append(tag('span',label),number);
      const bar = tag('progress');
      bar.max = metrics.positives;
      bar.value = 0;
      bar.id = 'bar'+index;
      bar.setAttribute('aria-label',label);
      if(index) bar.className='minus';
      el('counts').append(line,bar);
    }
    el('hits'+index).textContent = hits;
    el('bar'+index).value = hits;
    el('performance').append(tag('strong',label),tag('p',
      (metrics.positives-hits)+' missed · '+pct(hits/reviews)+' precision · '+pct(hits/metrics.positives)+' recall · '+
      m.ap.toFixed(4)+' mean AP · '+m.roc_auc.toFixed(4)+' mean ROC AUC'));
  }
}
function chart(id,values) {
  const target = el(id);
  target.replaceChildren();
  if (!values) return;
  const all = id==='global' || el('show').getAttribute('aria-expanded')==='true';
  const ordered = Object.entries(values).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]));
  for(const [key,value] of ordered.slice(0,all?12:3)) {
    const line = tag('div',undefined,'driver');
    const bar = tag('progress');
    bar.max = Math.abs(ordered[0][1]) || 1;
    bar.value = Math.abs(value);
    if(value<0) bar.className='minus';
    bar.setAttribute('aria-hidden','true');
    line.append(tag('span',fields[key] || key),bar,tag('b',(id==='local' && value>0?'+':'')+value.toFixed(3)));
    target.append(line);
  }
}
function display(score, shap, edited=false) {
  el('score').textContent = score.toPrecision(5);
  el('delta').textContent = edited ? 'from '+original.score.toPrecision(5) : '';
  [...el('scale').children].forEach((tick,i)=>tick.classList.toggle('lit',i<Math.round(score*64)));
  contributions=shap;
  chart('local',shap);
  el('show').disabled = !shap;
}
async function simulate(edited) {
  const token = ++revision;
  const data = {};
  for (const [key,input] of Object.entries(inputs)) {
    data[key] = input === el('format') ? input.value : input.value==='' ? null : input.valueAsNumber;
  }
  el('submit').disabled=true;
  el('issue').textContent='Calculating score and explanation…';
  try {
    const result = await api('predict',data);
    if (token!==revision) return;
    display(result.score,result.shap,edited);
    el('issue').textContent=edited?'Simulated result · the original ranking is unchanged.':'Showing the original payment.';
  } catch {
    if (token===revision) el('issue').textContent='Unable to calculate. Check the inputs and try again.';
  } finally {
    if(token===revision) el('submit').disabled=false;
  }
}
function select(row) {
  revision++;
  original=row;
  el('inputs').disabled=false;
  el('submit').disabled=false;
  el('rank').value=row.rank;
  el('selected').textContent=Number(day.slice(-2))+' SEP · #'+count(row.rank);
  for (const tr of el('rows').children) {
    const active = +tr.dataset.rank===row.rank;
    tr.classList.toggle('active',active);
    tr.querySelector('button').setAttribute('aria-pressed',String(active));
  }
  for (const [key,input] of Object.entries(inputs)) input.value = row.features[key] ?? '';
  display(row.score,row.shap);
  el('issue').textContent='Edit a payment to simulate a new score. The queue stays fixed.';
  if(!row.shap) simulate(false);
}
async function queue(date,rank=1) {
  const token=++request;
  const n = Math.ceil(rank/10);
  el('error').hidden=true;
  el('prev').disabled=el('next').disabled=true;
  el('range').textContent='Loading payments…';
  try {
    const data=await api('transactions?day='+date+'&page='+n);
    if(token!==request) return;
    page=n;
    day=date;
    for (const btn of el('days').children) btn.setAttribute('aria-pressed',String(btn.dataset.day===date));
    el('rows').replaceChildren();
    el('rank').max=data.total;
    for(const row of data.transactions) {
      const tr=el('rows').insertRow();
      tr.dataset.rank=row.rank;
      const button=tag('button',String(row.rank).padStart(2,'0'));
      button.setAttribute('aria-label','Inspect rank '+row.rank);
      tr.insertCell().append(button);
      for(const v of [row.payment_format,usd.format(row.amount),row.score.toPrecision(4)]) tr.insertCell().textContent=v;
      tr.onclick=()=>select(row);
    }
    el('range').textContent=count(data.transactions[0].rank)+'–'+count(data.transactions.at(-1).rank)+' of '+count(data.total);
    el('prev').disabled=n===1;
    el('next').disabled=n*10>=data.total;
    const selected = data.transactions.find(r=>r.rank===rank) || data.transactions[0];
    select(selected);
    const list = document.querySelector('.list');
    list.scrollTop=0;
    if (list.scrollHeight>list.clientHeight && selected.rank%10!==1) list.scrollTop=((selected.rank-1)%10)*el('rows').firstChild.offsetHeight;
  } catch {
    if(token!==request) return;
    el('error').hidden=false;
    el('range').textContent='Load failed';
    el('retry').onclick=()=>queue(date,rank);
  }
}
el('rank').onchange=()=>{
  if(el('rank').checkValidity() && el('rank').value) queue(day,el('rank').valueAsNumber);
  else el('rank').value=original?.rank||1;
};
el('prev').onclick=()=>queue(day,(page-2)*10+1);
el('next').onclick=()=>queue(day,page*10+1);
for(const button of el('days').children) button.onclick=()=>queue(button.dataset.day);
el('form').onsubmit=e=>{e.preventDefault();simulate(true)};
el('form').oninput=()=>{
  revision++;
  el('submit').disabled=false;
  el('issue').textContent='Inputs changed. Simulate to update the score and explanation.';
};
el('reset').onclick=()=>select(original);
el('show').onclick=()=>{
  const all=el('show').getAttribute('aria-expanded')!=='true';
  el('show').setAttribute('aria-expanded',String(all));
  el('show').textContent=all?'Show less':'See all';
  chart('local',contributions);
};
el('minutes').oninput=el('budget').onchange=compare;
async function start() {
  try {
    metrics=await api('metrics');
    el('format').replaceChildren(...metrics.payment_formats.map(f=>new Option(f,f)));
    compare();
    chart('global',metrics.importance);
    await queue(day);
  } catch {
    el('error').hidden=false;
    el('retry').onclick=start;
  }
}
start();
