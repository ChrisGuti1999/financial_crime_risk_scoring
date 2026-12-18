'use strict';

function getBudget() {
  return Number(document.querySelector('#capacity [data-budget][aria-pressed=true]')?.dataset.budget || 239);
}

function initCapacity(metrics) {
  const root = document.getElementById('capacity');
  const budgets = [239, 500, 1803];
  const format = n => n.toLocaleString('en-US', {maximumFractionDigits: 1});
  const percent = ratio => (100 * ratio).toFixed(2) + '%';
  const find = selector => root.querySelector(selector);
  root.innerHTML = `
    <div class="cap-panel">
      <div class="cap-tools">
        <h2>Investigation capacity</h2>
        <p>How many labelled payments can your team find in two days?</p>
        <label>Ranking model
          <select name="capacity-model">
            <option value="Final 12">Final · 12 inputs</option>
            <option value="Challenger 7">Challenger · 7 inputs</option>
            <option value="Model C">Benchmark · 3 inputs</option>
          </select>
        </label>
        <fieldset>
          <legend>Reviews per day</legend>
          <div class="cap-options">
            ${budgets.map(n => `<button type="button" data-budget="${n}" aria-pressed="${n===239}">${format(n)}</button>`).join('')}
          </div>
        </fieldset>
        <label>Minutes per review <span class="cap-minutes">10</span>
          <input type="range" name="capacity-minutes" aria-label="Minutes per review" min="1" max="60" value="10">
        </label>
      </div>
      <div class="cap-plot">
        <h3>Detection coverage</h3>
        <p>Choose a bar to compare the three tested budgets.</p>
        <div class="cap-graph" role="group" aria-label="Share of labelled payments detected at each workload">
          ${budgets.map(n => `<button type="button" data-budget="${n}" aria-pressed="${n===239}">
            <span class="cap-column"><span class="cap-recall"></span><span class="cap-fill"></span></span>
            <span class="cap-hours"></span>
            <span class="cap-daily">${format(n)} / day</span>
          </button>`).join('')}
        </div>
        <p class="cap-insight"></p>
      </div>
      <dl class="cap-stats" aria-live="polite" aria-atomic="true">
        ${['Detections','False positives','Precision','Recall','Analyst hours'].map(label => `<div><dt>${label}</dt><dd></dd></div>`).join('')}
      </dl>
    </div>
    <p class="cap-note">9–10 September 2022 · Totals cover both test days. Changing review time affects workload only. Results use the original rankings and exclude simulated edits.</p>`;

  const minutes = find('input');
  const model = find('select');
  const buttons = root.querySelectorAll('[data-budget]');
  function update() {
    const selected = getBudget();
    const hours = n => (2 * n * minutes.valueAsNumber) / 60;
    const scores = metrics.models.find(m => m.name === model.value);
    const hits = n => scores['hits'+n];
    const found = hits(selected);
    const total = selected * 2;
    const recall = n => hits(n) / metrics.positives;
    find('.cap-minutes').textContent = minutes.value;
    for (const button of root.querySelectorAll('.cap-graph button')) {
      const n = Number(button.dataset.budget);
      button.querySelector('.cap-fill').style.height = (100*recall(n))+'%';
      button.querySelector('.cap-recall').textContent = percent(recall(n));
      button.querySelector('.cap-hours').textContent = format(hours(n))+' h';
      button.setAttribute('aria-label', `${format(n)} reviews per day, ${format(hours(n))} analyst hours over two days, ${percent(recall(n))} recall`);
    }
    const stats = [format(found)+' / '+format(metrics.positives), format(total-found),
      percent(found/total), percent(recall(selected)), format(hours(selected))];
    root.querySelectorAll('dd').forEach((dd,i) => dd.textContent=stats[i]);
    const next = budgets[budgets.indexOf(selected)+1];
    const from = next ? selected : budgets[1];
    const to = next || selected;
    find('.cap-insight').textContent = `Moving from ${format(from)} to ${format(to)} reviews a day finds ${hits(to)-hits(from)} more labelled payments for ${format(hours(to)-hours(from))} extra analyst hours.`;
  }
  buttons.forEach(button => button.addEventListener('click', () => {
    const n = Number(button.dataset.budget);
    if (n === getBudget()) return;
    buttons.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.budget)===n)));
    update();
    document.dispatchEvent(new CustomEvent('budgetchange', {detail:n}));
  }));
  minutes.addEventListener('input', update);
  model.addEventListener('change', update);
  update();
}
