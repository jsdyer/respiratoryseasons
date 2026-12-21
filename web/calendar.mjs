// The build calculates both sets of peaks. Swap the visible set with the other
// template so direct links, printed figures and every tie stay in sync.
const root = document.querySelector('#peak-calendar');
const area = root.querySelector('#cal-area');
const buttons = root.querySelectorAll('[data-peak]');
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
  if (save) {
    const url = new URL(location.href);
    if (metric === 'positive') url.searchParams.set('metric', metric);
    else url.searchParams.delete('metric');
    if (area.value) url.searchParams.set('area',area.value);
    else url.searchParams.delete('area');
    url.hash = '';
    history.replaceState(null, '', url);
  }
}
for (const button of buttons) button.onclick = () => update(button.dataset.peak);
area.onchange = () => update(current);
root.querySelector('#cal-switch').hidden = area.closest('label').hidden = false;
function restore() {
  const query = new URL(location.href).searchParams;
  const place = query.get('area');
  area.value = [...area.options].some(o => o.value === place) ? place : '';
  update(query.get('metric') === 'positive' ? 'positive' : 'percent', false);
}
window.addEventListener('popstate', restore);
restore();
