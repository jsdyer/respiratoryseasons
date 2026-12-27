// The build calculates both sets of peaks. Swap the visible set with the other
// template so direct links, printed figures and every tie stay in sync.
const root = document.querySelector('#peak-calendar');
const area = root.querySelector('#cal-area');
const buttons = root.querySelectorAll('[data-peak]');
const seasons = [...root.querySelectorAll('[data-season-choice]')];
const initial = seasons[0].dataset.seasonChoice;
let season = initial;
let current = 'percent';
function update(metric, save = true) {
  if (metric !== current) {
    for (const section of root.querySelectorAll('.calendar')) {
      const rows = section.querySelector('.cal-rows');
      const backup = section.querySelector('template').content;
      const prior = Array.from(rows.children);
      rows.replaceChildren(backup);
      backup.replaceChildren(...prior);
    }
    current = metric;
  }
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(button.dataset.peak === metric));
  }
  const chosen = root.querySelector('[data-peak][aria-pressed="true"]');
  for (const unit of root.querySelectorAll('[data-unit]')) unit.textContent = chosen.textContent;
  for (const row of root.querySelectorAll('[data-place]')) {
    row.hidden = !!area.value && row.dataset.place !== area.value;
  }
  for (const note of root.querySelectorAll('[data-example]')) {
    note.hidden = note.dataset.example !== (area.value || 'Canada');
  }
  for (const button of seasons) {
    button.setAttribute('aria-pressed', String(button.dataset.seasonChoice === season));
  }
  for (const card of root.querySelectorAll('[data-pair]')) {
    card.hidden = card.dataset.pair !== season || card.dataset.measure !== metric ||
      card.dataset.region !== (area.value || 'Canada');
  }
  if (save) {
    const url = new URL(location.href);
    if (metric === 'positive') url.searchParams.set('metric', metric);
    else url.searchParams.delete('metric');
    if (area.value) url.searchParams.set('area',area.value);
    else url.searchParams.delete('area');
    if (season !== initial) url.searchParams.set('season', season);
    else url.searchParams.delete('season');
    url.hash = '';
    history.replaceState(null, '', url);
  }
}
for (const button of buttons) button.onclick = () => update(button.dataset.peak);
for (const button of seasons) button.onclick = () => {
  season = button.dataset.seasonChoice;
  update(current);
};
root.querySelector('#cal-seasons').hidden = false;
area.onchange = () => update(current);
root.querySelector('#cal-switch').hidden = area.closest('label').hidden = false;
function restore() {
  const query = new URL(location.href).searchParams;
  season = seasons.some(b => b.dataset.seasonChoice === query.get('season')) ? query.get('season') : initial;
  const place = query.get('area');
  area.value = [...area.options].some(o => o.value === place) ? place : '';
  update(query.get('metric') === 'positive' ? 'positive' : 'percent', false);
}
window.addEventListener('popstate', restore);
restore();
