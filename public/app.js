'use strict';
const el = id => document.getElementById(id);
const count = n => n.toLocaleString('en-US');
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

const views={
  simulator:['Transaction','simulator','Edit a synthetic payment and see how three AML models respond.'],
  comparison:['Model','comparison','Compare the same payment across three frozen XGBoost models.'],
  capacity:['Review','capacity','Explore the trade-off between investigation time and detection coverage.'],
  research:['Research','notes','How we built and evaluated the models on synthetic AML data.']
};
function navigate(){
  const alias={explore:'simulator',impact:'capacity'};
  const hash=location.hash.slice(1);
  if(hash==='workspace')return;
  const view=Object.hasOwn(views,hash)?hash:Object.hasOwn(alias,hash)?alias[hash]:'simulator';
  for(const key of Object.keys(views)) el(key).hidden=key!==view;
  for(const link of document.querySelectorAll('.links a')){
    if(link.hash==='#'+view) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  [el('title').textContent,el('accent').textContent,el('lead').textContent]=views[view];
  window.scrollTo({top:0,behavior:'instant'});
}
window.addEventListener('hashchange',navigate);
navigate();

const models=['Model C','Challenger 7','Final 12'];
const labels=['Benchmark','Challenger','Final'];
const features=[
  ['Amount Paid','Amount paid · USD'],['Payment Format','Payment format'],
  ['outgoing_txn_count_24h','Outgoing payments · 24h'],
  ['time_since_last_outgoing_txn_minutes','Minutes since last outgoing payment'],
  ['outgoing_1h','Outgoing payments · 1h'],['recipients_24h','Distinct recipients · 24h'],
  ['mean_paid_24h','Mean USD payment · 24h'],['incoming_24h','Incoming payments · 24h'],
  ['senders_24h','Distinct senders · 24h'],['incoming_gap_min','Minutes since last incoming payment'],
  ['count_ratio','In/out count ratio · 24h'],['usd_ratio','In/out USD ratio · 24h']
];
const gap=features[3][0], total=features[2][0];
const sliderConfig={ [gap]:[1,180,'Last outgoing payment','min'], outgoing_1h:[0,20,'Payments sent','1h'], recipients_24h:[0,25,'Distinct recipients','24h'] };
const ranges={};
for(const [key,label] of Object.entries(fields)){
  const input=tag('input');
  input.type='number';
  input.min=key===gap||key==='incoming_gap_min'?1:0;
  input.required=!/ratio|minutes|gap|mean/.test(key);
  input.step=/ratio|mean/.test(key)?'any':1;
  input.placeholder=input.required?'0':'None';
  inputs[key]=input;
  if(sliderConfig[key]){
    const [min,max,name,unit]=sliderConfig[key];
    const group=tag('div',undefined,'control');
    const caption=tag('label',undefined,'flex');
    const title=tag('span',name);
    title.append(' ',tag('small',unit==='min'?'minutes ago':'last '+unit));
    caption.append(title,input);
    const range=tag('input');
    Object.assign(range,{type:'range',min,max,step:1});
    range.setAttribute('aria-label',name+' · '+unit);
    ranges[key]=range;
    group.append(caption,range);
    el('sliders').append(group);
  }else{
    const wrapper=tag('label',label);
    wrapper.append(input);
    el('history').append(wrapper);
  }
}
for (const [name,input] of Object.entries(inputs)) input.name=name;
function values(){
  return Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,
    input===el('format')?input.value:input.value===''?null:input.valueAsNumber]));
}
function sync(){
  const data=values();
  for(const [key,input] of Object.entries(inputs)) {
    input.closest('label').classList.toggle('changed',data[key]!==original.features[key]);
  }
  for(const [key,range] of Object.entries(ranges)){
    range.max=Math.max(+range.max,data[key]||0);
    range.value=data[key]??range.min;
    range.style.setProperty('--fill',100*(range.value-range.min)/(range.max-range.min)+'%');
  }
  return data;
}
// Slider edits maintain a feasible history. Never infer a USD amount from a count.
function adjust(key){
  const put=(k,n)=>{inputs[k].value=n??''};
  const data=values();
  const hour=data.outgoing_1h, last=data[gap], recipients=data.recipients_24h;
  if(key===gap) put('outgoing_1h',last<=60?Math.max(1,hour):0);
  if(key==='outgoing_1h'){
    if(hour && (!last||last>60)) put(gap,60);
    if(!hour && last && last<=60) put(gap,61);
  }
  const n=Math.max(data[total],+inputs.outgoing_1h.value,recipients,key===gap?1:0);
  put(total,n);
  if(n && (!+inputs[gap].value||+inputs[gap].value>1440)) put(gap,1440);
  if(!recipients){put('count_ratio',null);put('usd_ratio',null)}
  else if(data.incoming_24h!==null){
    const external=data.count_ratio?Math.round(data.incoming_24h/data.count_ratio):0;
    if(!external || external<recipients) put('count_ratio',data.incoming_24h/recipients);
  }
}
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

const fmt=n=>Number.isFinite(n)?n.toPrecision(4):'—';
let scores, timer;
const ticks=[];
for(let i=0;i<=80;i++){
  const line=document.createElementNS('http://www.w3.org/2000/svg','line');
  for(const [attr,value] of Object.entries({x1:160,x2:160,y1:11,y2:i%10?26:31,
      transform:'rotate('+(i*2.25-90)+' 160 160)'})) line.setAttribute(attr,value);
  el('arc').append(line);
  ticks.push(line);
}
function matrix(){
  if(!metrics)return;
  const table=tag('table');
  table.setAttribute('aria-label','Model comparison on the selected payment and held-out data');
  const header=table.createTHead().insertRow();
  for(const label of ['Input or metric',...labels]) header.append(tag('th',label));
  const body=table.createTBody();
  function row(name,items,cls=''){
    const tr=body.insertRow();
    tr.className=cls;
    const th=tag('th',name);
    th.scope='row';
    tr.append(th);
    items.forEach(value=>{const cell=tr.insertCell();cell.textContent=value;
      if(cls==='feature') cell.setAttribute('aria-label',value==='✓'?'Included':'Excluded')});
    return tr;
  }
  row('Original score',models.map(m=>fmt(original?.scores[m])));
  row('Current score',models.map(m=>fmt(scores?.[m])),'current');
  row('Total inputs',[3,7,12],'rule');
  features.forEach(([k,name],i)=>{
    const tr=row(name,[3,7,12].map(n=>i<n?'✓':'—'),'feature');
    if(inputs[k].closest('label').classList.contains('changed')) tr.classList.add('edited');
  });
  const ordered=models.map(name=>metrics.models.find(m=>m.name===name));
  row('Mean AP',ordered.map(m=>m.ap.toFixed(4)),'rule');
  row('Mean ROC AUC',ordered.map(m=>m.roc_auc.toFixed(4)));
  for(const budget of [239,500,1803]) row('Found at '+count(budget)+'/day',ordered.map(m=>m['hits'+budget]),budget===getBudget()?'current':'');
  el('matrix').replaceChildren(table);
  el('matrixContext').textContent=original?
    el('selected').textContent+' · '+(scores?'Three scores for the same payment. Each model uses only the inputs marked below.':'Waiting for a valid simulation. Check the payment inputs.'):'Loading payment…';
  el('cutoff').textContent='At the selected capacity, the top '+count(getBudget())+' payments each day go to review. There’s no automatic flag at 0.5. Simulations leave the queue unchanged.';
}
document.addEventListener('budgetchange',matrix);
function validScores(data){return models.every(name=>Number.isFinite(data?.[name])&&data[name]>=0&&data[name]<=1)}
function display(next,shap){
  scores=next;
  const value=next?.['Final 12'];
  el('score').textContent=el('newScore').textContent=fmt(value);
  el('score').classList.toggle('long',fmt(value).length>7);
  el('original').textContent=fmt(original.score);
  const diff=value-original.score;
  const delta=!next?'Updating…':Math.abs(diff)<0.000001?'Unchanged':(diff>0?'+':'−')+Math.abs(diff).toPrecision(3);
  el('delta').textContent=delta;
  el('mini').textContent=fmt(value)+'  ·  '+delta;
  ticks.forEach((tick,i)=>tick.classList.toggle('lit',!!next&&value>0&&i<=value*80));
  contributions=shap;
  chart('local',shap);
  el('show').disabled=!shap;
  el('summaryScores').replaceChildren(...models.map((name,i)=>{
    const item=tag('div',labels[i]);
    item.append(tag('b',fmt(next?.[name])));
    return item;
  }));
  matrix();
}
function problem(message,key){
  el('issue').classList.add('problem');
  el('issue').textContent=message;
  if(key && inputs[key]){
    if(el('history').contains(inputs[key])) el('advanced').open=true;
    inputs[key].setAttribute('aria-invalid','true');
    inputs[key].setAttribute('aria-describedby','issue');
  }
  if(!scores) el('mini').textContent=el('delta').textContent='Check inputs';
}
function clearProblem(){
  el('again').hidden=true;
  el('issue').classList.remove('problem');
  for(const input of Object.values(inputs)){
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }
}
async function simulate(data,token){
  if(token!==revision)return;
  try{
    const result=await api('predict',data);
    if(token!==revision)return;
    if(!validScores(result.scores)||!validDrivers(result.shap))throw new Error();
    display(result.scores,result.shap);
    const changed=features.filter(([k])=>data[k]!==original.features[k]);
    el('issue').textContent=changed.length?'Changed '+changed.map(([key])=>fields[key]||key).join(', ')+'.':'Scores update automatically. Sliders also adjust related history.';
  }catch(error){
    if(token!==revision)return;
    if(error.field) problem(error.message,error.field);
    else{
      problem(error.message.startsWith('Too many')?error.message:'Couldn’t update scores. Please retry.');
      el('again').hidden=false;
      if(!scores)el('mini').textContent=el('delta').textContent='Unavailable';
    }
  }
}
function update(e){
  if(!original)return;
  clearTimeout(timer);
  clearProblem();
  const token=++revision;
  for(const [key,range] of Object.entries(ranges)){
    if(e?.target===range){inputs[key].value=range.value;adjust(key)}
  }
  const data=sync();
  if(Object.values(inputs).some(input=>!input.validity.valid)){
    display(null,null);
    const key=Object.keys(inputs).find(k=>!inputs[k].validity.valid);
    problem(inputs[key].validationMessage,key);
    return;
  }
  const edited=features.some(([k])=>data[k]!==original.features[k]);
  if(!edited&&original.shap){
    display(original.scores,original.shap);
    el('issue').textContent='Scores update automatically. Sliders also adjust related history.';
    return;
  }
  display(edited?null:original.scores,null);
  el('issue').textContent='Calculating scores and explanation…';
  timer=setTimeout(()=>simulate(data,token),edited?350:0);
}
function select(row){
  original=row;
  el('inputs').disabled=false;
  el('rank').value=row.rank;
  el('selected').textContent=Number(row.day.slice(-2))+' Sep · Rank '+count(row.rank);
  el('example').value=row.day==='2022-09-09'&&[22,292,600,10,1].includes(row.rank)?String(row.rank):'custom';
  for(const tr of el('rows').children){
    const active=+tr.dataset.rank===row.rank&&row.day===day;
    tr.classList.toggle('active',active);
    tr.querySelector('button').setAttribute('aria-pressed',String(active));
  }
  for(const [key,input] of Object.entries(inputs)) input.value=row.features[key]??'';
  for(const [key,range] of Object.entries(ranges))range.max=Math.max(sliderConfig[key][1],row.features[key]||0);
  update();
}
async function queue(date,rank=1,apply=false) {
  const token=++request;
  el('browseError').textContent='';
  if(apply){el('example').disabled=true;el('browse').disabled=true;el('selected').textContent='Loading…'}
  const n = Math.ceil(rank/10);
  const focusAfter = document.activeElement;
  el('error').hidden=true;
  el('prev').disabled=el('next').disabled=true;
  el('range').textContent='Loading payments…';
  try {
    const data=await api('transactions?day='+date+'&page='+n);
    if(token!==request) return;
    if (!data.transactions?.length || !data.transactions.some(r=>r.rank===rank) ||
        data.transactions.some(r=>!r.features || !validScores(r.scores) || !Number.isFinite(r.score))) throw new Error();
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
      tr.onclick=()=>{ select(row); el('payments').close(); };
    }
    el('range').textContent=count(data.transactions[0].rank)+'–'+count(data.transactions.at(-1).rank)+' of '+count(data.total);
    el('prev').disabled=n===1;
    el('next').disabled=n*10>=data.total;
    const selected = data.transactions.find(r=>r.rank===rank) || data.transactions[0];
    if(apply) select(selected);
    else{
      el('rank').value=rank;
      for(const tr of el('rows').children){
        const active=original?.day===date&&+tr.dataset.rank===original.rank;
        tr.classList.toggle('active',active);
        tr.querySelector('button').setAttribute('aria-pressed',String(active));
      }
    }
    if ([el('next'),el('prev'),el('retry')].includes(focusAfter) && document.activeElement===document.body)
      (el('rows').querySelector('.active button')||el('rows').querySelector('button'))?.focus({preventScroll:true});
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
    if(!original)el('issue').textContent='Payment unavailable.';
    el('retry').onclick=()=>queue(date,rank,apply);
    el('browseError').textContent=el('errorText').textContent;
    if(apply)el('selected').textContent=original?Number(original.day.slice(-2))+' Sep · Rank '+count(original.rank):'Unavailable';
    if(apply)el('example').value='custom';
  } finally {
    if(token===request){ el('example').disabled=false;el('browse').disabled=false; }
  }
}
el('rank').onchange=()=>{
  if(el('rank').checkValidity() && el('rank').value) queue(day,el('rank').valueAsNumber);
  else el('rank').value=original?.rank||1;
};
el('prev').onclick=()=>queue(day,(page-2)*10+1);
el('next').onclick=()=>queue(day,page*10+1);
for(const button of el('days').children) button.onclick=()=>queue(button.dataset.day);

el('browse').onclick=()=>el('payments').showModal();
el('close').onclick=()=>el('payments').close();
el('example').onchange=e=>queue('2022-09-09',Number(e.target.value),true);
el('form').onsubmit=e=>{e.preventDefault();update()};
el('form').oninput=update;
el('reset').onclick=()=>select(original);
el('show').onclick=()=>{
  const all=el('show').getAttribute('aria-expanded')!=='true';
  el('show').setAttribute('aria-expanded',String(all));
  el('show').textContent=all?'Show less':'See all';
  chart('local',contributions);
};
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

async function start(){
  el('error').hidden=true;
  el('browse').disabled=true;
  try{
    const report=await api('metrics');
    if(!validReport(report))throw new Error();
    metrics=report;
    el('format').replaceChildren(...metrics.payment_formats.map(f=>new Option(f,f)));
    initCapacity(metrics);
    chart('global',metrics.importance);
    matrix();
    for(const control of [el('rank'),...el('days').children])control.disabled=false;
  }catch(error){
    el('errorText').textContent=error.message.startsWith('Too many')?error.message:'Test data unavailable.';
    el('error').hidden=false;
    el('retry').onclick=start;
    el('issue').textContent=el('global').textContent=el('selected').textContent='Data unavailable';
    return;
  }
  await queue(day,22,true);
}
start();
