const el = id => document.getElementById(id);
const money = new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
let page = 1, total = 0, revision = 0;

async function api(name, options) {
  const response = await fetch('/api/' + name, options);
  if (!response.ok) throw new Error('Request failed');
  return response.json();
}

function selectRow(row, tr) {
  revision++;
  document.querySelector('.selected')?.classList.remove('selected');
  tr.classList.add('selected');
  el('amount').value = row.amount;
  el('format').value = row.payment_format;
  el('velocity').value = row.velocity;
  el('score').textContent = row.score.toPrecision(5);
  el('submit').disabled = false;
}

async function showPage(n) {
  el('prev').disabled = el('next').disabled = true;
  el('error').textContent = '';
  try {
    const data = await api('transactions?page=' + n);
    page = n;
    total = Math.ceil(data.total/10);
    el('rows').replaceChildren();
    for (const row of data.transactions) {
      const tr = el('rows').insertRow();
      const button = document.createElement('button');
      button.textContent = '#' + row.rank;
      button.setAttribute('aria-label','Select transaction ranked ' + row.rank);
      tr.insertCell().append(button);
      for (const value of [row.payment_format,money.format(row.amount),row.velocity,row.score.toFixed(5)]) {
        tr.insertCell().textContent = value;
      }
      tr.onclick = () => selectRow(row,tr);
    }
    selectRow(data.transactions[0],el('rows').rows[0]);
    el('page').textContent = page.toLocaleString() + ' / ' + total.toLocaleString();
  } catch {
    el('error').textContent = 'Transactions unavailable. Please refresh to retry.';
    if (!total) el('page').textContent = 'Unavailable';
  } finally {
    el('prev').disabled = page <= 1;
    el('next').disabled = page >= total;
  }
}

el('prev').onclick = () => showPage(page-1);
el('next').onclick = () => showPage(page+1);
el('form').oninput = () => {
  revision++;
  document.querySelector('.selected')?.classList.remove('selected');
  el('score').textContent = '—';
};
el('form').onsubmit = async event => {
  event.preventDefault();
  const current = ++revision;
  const body = JSON.stringify({amount:el('amount').valueAsNumber,
    payment_format:el('format').value,velocity:el('velocity').valueAsNumber});
  el('score').textContent = '…';
  try {
    const result = await api('predict',{method:'POST',headers:{'Content-Type':'application/json'},body});
    if (revision === current) el('score').textContent = result.score.toPrecision(5);
  } catch {
    if (revision === current) el('score').textContent = 'Try again';
  }
};

api('metrics').then(m => {
  el('auc').textContent = m.roc_auc.toFixed(4);
  el('ap').textContent = m.average_precision.toFixed(4);
  el('count').textContent = m.validation_count.toLocaleString('en-US');
  el('cases').textContent = m.captured_239;
  for (const fmt of m.payment_formats) el('format').add(new Option(fmt,fmt));
  return showPage(1);
}).catch(() => { el('error').textContent = 'Validation results unavailable. Please refresh to retry.'; });
