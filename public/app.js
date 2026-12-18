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
  input.placeholder = input.required ? '0…' : 'No history…';
  inputs[key] = input;
  wrapper.append(input);
  el('history').append(wrapper);
}
for (const [name, input] of Object.entries(inputs)) input.name=name;
for (const name of ['budget','minutes','rank']) {
  el(name).name=name;
  el(name).autocomplete='off';
}
for (let i=0;i<64;i++) el('scale').append(tag('i'));

async function api(path, data) {
  const options = data ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {};
  const response = await fetch('/api/'+path,{...options,signal:AbortSignal.timeout(20000)});
  if (response.status===429) throw new Error('Too many requests. Try again in one minute.');
  if (response.status===400 && data) {
    const problem=await response.json();
    throw Object.assign(new Error(problem.error),{field:problem.field});
  }
  if (!response.ok) throw new Error('Service unavailable. Try again.');
  return response.json();
}

const modelGuide = {
  3: ['Model C', 'Model C pairs two payment details with one measure of recent activity. This gives us a simple starting point for testing richer history.'],
  7: ['Challenger 7', 'The challenger adds four inputs to test how much we can learn from outgoing payments alone.'],
  12: ['Final 12', 'The final model adds five inputs to capture money arriving in the account and how it compares with money going out.']
};
function explainModel(size) {
  const [name, purpose]=modelGuide[size];
  const budget=el('budget').value;
  const hits=metrics.models.find(m=>m.name===name)['hits'+budget];
  el('model-result').textContent=size+' inputs · '+hits+' detections over two days';
  el('model-purpose').textContent=purpose;
  document.querySelectorAll('.choices button').forEach(button=>{
    button.setAttribute('aria-pressed',String(button.dataset.size===size));
  });
  document.querySelectorAll('.layers > div').forEach((group,index)=>{
    group.hidden=[3,7,12][index]>Number(size);
  });
}
for(const button of document.querySelectorAll('.choices button')) {
  button.onclick=()=>explainModel(button.dataset.size);
}

function compare() {
  if (!metrics) return;
  const key = 'hits'+el('budget').value;
  const reviews = 2*Number(el('budget').value);
  explainModel(document.querySelector('.choices [aria-pressed="true"]').dataset.size);
  el('cutoff').textContent='At the selected budget, the top '+count(reviews/2)+' payments each day go to review. There’s no automatic flag at 0.5. Simulations leave the original ranking unchanged.';
  const baseline = metrics.models.find(m=>m.name==='Model C')[key];
  const final = metrics.models.find(m=>m.name==='Final 12')[key];
  const change = baseline ? Math.round(100*(final/baseline-1)) : null;
  el('gain').replaceChildren(change ? Math.abs(change)+'% '+(change>0?'more':'fewer') : final+' total',
    tag('br'),tag('em','detections.'));
  el('evidence').textContent = final+' labelled payments found versus '+baseline+' for the benchmark. '+
    pct(final/metrics.positives)+' recall.'+(key==='hits239'?' All selected payments were ACH.':'');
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
  el('score').textContent = score.toPrecision(4);
  el('delta').textContent = edited ? 'from '+original.score.toPrecision(4) : '';
  [...el('scale').children].forEach((tick,i)=>tick.classList.toggle('lit',i<Math.round(score*64)));
  contributions=shap;
  chart('local',shap);
  el('show').disabled = !shap;
}
function clearProblem() {
  el('issue').classList.remove('problem');
  for (const input of Object.values(inputs)) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }
}
function clearScore() {
  el('score').textContent='—';
  el('delta').textContent='';
  el('scale').querySelectorAll('.lit').forEach(tick=>tick.classList.remove('lit'));
  contributions=null;
  chart('local',null);
  el('show').disabled=true;
}
el('form').addEventListener('invalid',e=>{
  if (el('advanced').contains(e.target)) el('advanced').open=true;
},true);
async function simulate(edited) {
  clearProblem();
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
    if (!Number.isFinite(result.score) || !validDrivers(result.shap)) throw new Error();
    display(result.score,result.shap,edited);
    el('issue').textContent=edited?'Simulated result · the original ranking is unchanged.':'Showing the original payment.';
  } catch (error) {
    if (token!==revision) return;
    const input=inputs[error.field];
    el('issue').classList.add('problem');
    el('issue').textContent=input || error.message.startsWith('Too many') ? error.message :
      'Couldn’t calculate the score and explanation. Try again or reset the payment.';
    if(input) {
      el('advanced').open=true;
      input.setAttribute('aria-invalid','true');
      input.setAttribute('aria-describedby','issue');
      input.focus();
    }
  } finally {
    if(token===revision) el('submit').disabled=false;
  }
}
function select(row) {
  revision++;
  clearProblem();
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
  const focusAfter = document.activeElement;
  el('error').hidden=true;
  el('prev').disabled=el('next').disabled=true;
  el('range').textContent='Loading payments…';
  try {
    const data=await api('transactions?day='+date+'&page='+n);
    if(token!==request) return;
    if (!data.transactions?.length || !data.transactions.some(r=>r.rank===rank) ||
        data.transactions.some(r=>!r.features || !Number.isFinite(r.score))) throw new Error();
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
    if ([el('next'),el('prev'),el('retry')].includes(focusAfter) && document.activeElement===document.body)
      el('rows').querySelector('.active button').focus({preventScroll:true});
    const list = document.querySelector('.list');
    list.scrollTop=0;
    if (list.scrollHeight>list.clientHeight && selected.rank%10!==1) list.scrollTop=((selected.rank-1)%10)*el('rows').firstChild.offsetHeight;
  } catch (error) {
    if(token!==request) return;
    el('errorText').textContent=error.message.startsWith('Too many')?error.message:
      original?'Couldn’t load that page. The previous selection is still shown.':'Couldn’t load the payments.';
    el('rank').value=original?.rank||1;
    el('prev').disabled=!original || page===1;
    el('next').disabled=!original || page*10>=Number(el('rank').max);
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
el('form').onsubmit=e=>{e.preventDefault();clearScore();simulate(true)};
el('form').oninput=()=>{
  revision++;
  clearProblem();
  clearScore();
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
function validDrivers(values) {
  return Object.keys(inputs).every(k=>Number.isFinite(values?.[k]));
}
function validReport(report) {
  return Number.isInteger(report?.positives) && report.positives>0 &&
    report.payment_formats?.length && validDrivers(report.importance) &&
    report.models?.length===3 && ['Final 12','Challenger 7','Model C'].every(name=>{
      const model=report.models.find(m=>m.name===name);
      return Number.isFinite(model?.ap) && Number.isFinite(model?.roc_auc) &&
        ['hits239','hits500','hits1803'].every(key=>Number.isInteger(model[key]) &&
          model[key]>=0 && model[key]<=report.positives);
    });
}
async function start() {
  el('error').hidden=true;
  el('metricsStatus').textContent='Loading results…';
  el('range').textContent='Loading payments…';
  try {
    const report=await api('metrics');
    if (!validReport(report)) throw new Error();
    metrics=report;
    el('format').replaceChildren(...metrics.payment_formats.map(f=>new Option(f,f)));
    compare();
    chart('global',metrics.importance);
    el('total').textContent='Labelled payments found out of '+count(metrics.positives);
    el('comparison').hidden=false;
    el('metricsStatus').hidden=true;
    for(const control of [el('budget'),el('rank'),...el('days').children]) control.disabled=false;
  } catch (error) {
    metrics=null;
    el('range').textContent='Payments unavailable';
    el('metricsStatus').replaceChildren('Results unavailable. ',tag('a','Retry loading results'));
    const link=el('metricsStatus').lastChild;
    link.href='#explore';
    link.onclick=start;
    el('global').textContent='Feature data unavailable.';
    el('errorText').textContent=error.message.startsWith('Too many')?error.message:'We couldn’t load the test data.';
    el('error').hidden=false;
    el('retry').onclick=start;
    return;
  }
  await queue(day);
}
start();
