import {el} from './chart.mjs?v=6';
import {weekSnapshot} from './model.mjs?v=3';

const count = new Intl.NumberFormat('en-CA');
const number = n => count.format(n);
const percent = n => n > 0 && n < .01 ? '<0.01%' : n.toFixed(2)+'%';

// A comparison needs valid reports exactly a week apart, even in count mode.
// In particular, [0, 0] is different from a reported zero among specimens tested.
function difference(item, byCount) {
  if (item.change == null) return 'No comparison';
  const delta = byCount ? item.positive - item.previous.positive : item.change;
  if (delta === 0) return 'Unchanged';
  const n = Math.abs(delta);
  const amount = byCount ? number(n) : (n < .01 ? '<0.01' : n.toFixed(2))+' pp';
  return (delta > 0 ? '↑ ' : '↓ ') + amount;
}

function missing(item) {
  if (!item.reported) return 'No report';
  if (item.tests === 0) return 'No tests';
  if (item.tests != null) return 'Count missing · '+number(item.tests)+' tested';
  if (item.positive != null) return number(item.positive)+' positive · test total missing';
  return 'Unavailable';
}

export function regionPanel(data, first, plot, metric='percent') {
  const panel = el('section', null, 'region-panel');
  panel.id = 'regions';
  panel.setAttribute('aria-labelledby', 'region-title');
  const byCount = metric === 'positive';
  const {area, season, edition} = first;
  const heading = el('h3', 'Compare regions');
  heading.id = 'region-title';
  const title = el('div');
  title.append(heading, el('p', season + (edition.partial ? ' · Provisional' : ' · Complete season')));
  const choose = el('select');
  choose.setAttribute('aria-label', 'Week for all regions');
  const prompt = new Option('Choose a reported week', '');
  prompt.disabled = true;
  choose.add(prompt);
  for (const {week,date} of [...first.rows].reverse()) {
    choose.add(new Option('Week '+week+' · '+date,week));
  }
  choose.onchange = () => plot.inspect(Number(choose.value),false);
  let expanded = location.hash === '#regions';
  const more = el('button');
  more.type = 'button';
  more.setAttribute('aria-controls', 'regional-readings');
  more.onclick = () => {expanded = !expanded; show(plot.selected);};
  const grid = el('div');
  grid.id = 'regional-readings';
  const jump = el('select',null,'region-jump');
  jump.setAttribute('aria-label','Jump to a region in the table');
  jump.add(new Option('Jump to a region…',''));
  for (const place of data.areas) jump.add(new Option(place,place));
  jump.onchange = () => {
    const heading = [...grid.querySelectorAll('h4')].find(node=>node.dataset.place===jump.value);
    if (heading) {
      heading.focus({preventScroll:true});
      heading.scrollIntoView({block:'start'});
    }
    jump.value = '';
  };
  const controls = el('div',null,'region-controls');
  controls.append(choose,more,jump);
  const head = el('div',null,'region-head');
  head.append(title, controls);

  const intro = el('p',null,'region-intro');
  const link = el('a','Link to this week');
  const source = el('a',edition.partial ? 'PHAC rolling CSV · checked '+data.checked_at.slice(0,10) : 'PHAC CSV · '+edition.released);
  source.href = edition.source;
  const footer = el('div',null,'region-links');
  const back = el('a','Back to week ↑');
  back.href='#regions';
  back.onclick = () => choose.focus({preventScroll:true});
  footer.append(link,source,back);
  const note = el('p', 'Counts refer to positive specimens. Testing and reporting vary by region. Canada includes regional reports, so keep its figures separate.', 'region-note');
  panel.append(head,intro,grid,note,footer);

  // A region opens against the selected place. For the selected place itself,
  // use the national series. Canada's own row opens its season comparison.
  function reading(place, item) {
    const cell = el('td', null,'week-item');
    const name = el('span',item.name,'region-virus');
    name.dataset.virus = item.virus;
    if (item.percent == null) {
      const unavailable = el('div', null,'region-unavailable');
      unavailable.append(name,el('span',missing(item)));
      cell.append(unavailable);
      return cell;
    }
    const other = place !== area ? area : (place !== 'Canada' && data.areas.includes('Canada') ? 'Canada' : '');
    const query = new URLSearchParams({area:place,virus:item.virus,season,week:item.week,metric});
    if (other) {
      query.set('mode','area');
      query.set('otherArea',other);
    }
    const trend = el('a');
    trend.href = '?'+query+'#trend';
    const main = byCount ? number(item.positive) : percent(item.percent);
    const detail = byCount ? percent(item.percent)+' of '+number(item.tests)+' tested'
      : number(item.positive)+' of '+number(item.tests)+' positive';
    const change = difference(item,byCount);
    const action = other ? 'Compare with '+other : 'Compare seasons';
    trend.title = action;
    trend.setAttribute('aria-label', place+' · '+item.name+' · '+number(item.positive)+' positive of '+number(item.tests)+' tested · '+percent(item.percent)+'. '+
      change.replace('↑','Up').replace('↓','Down').replace(' pp',' percentage points')+' from last week. '+action);
    trend.append(name, el('strong',main),el('span',change,'region-delta'),el('span',detail,'region-total'));
    cell.append(trend);
    return cell;
  }

  function show(week) {
    const snapshot = weekSnapshot(data,edition,week);
    choose.value = snapshot ? String(week) : '';
    grid.replaceChildren();
    more.textContent = expanded ? 'Show only '+area : 'Show all regions';
    more.setAttribute('aria-expanded', String(expanded));
    more.hidden = !snapshot || data.areas.length < 2;
    link.hidden = !snapshot;
    note.hidden = !snapshot;
    back.hidden = jump.hidden = !snapshot || !expanded || data.areas.length < 2;
    if (!snapshot) {
      intro.textContent = 'Week '+week+' is outside the available weeks for '+season+'. Choose a reported week above.';
      return;
    }
    const query = new URLSearchParams({area,season,virus:first.virus,week,metric});
    link.href = '?'+query+'#regions';
    const unit = byCount ? 'Positive specimens' : 'Test positivity';
    const delta = byCount ? 'Arrows show the weekly change in positive specimens.' :
      'Arrows show weekly changes in percentage points (pp).';
    const hint = expanded ? 'Select another region’s result to compare it with '+area+'.' :
      area === 'Canada' || !data.areas.includes('Canada') ? 'Select a result to compare seasons.' : 'Select a result to compare with Canada.';
    intro.textContent = delta+' '+hint;
    const table = el('table');
    table.setAttribute('aria-label',unit+' by region · week ending '+snapshot.date);
    const header = table.createTHead().insertRow();
    const place = el('th','Region');
    place.scope = 'col';
    header.append(place);
    for (const [key,virus] of Object.entries(data.viruses)) {
      const column = el('th');
      column.scope = 'col';
      const label = el('span',virus,'region-virus');
      label.dataset.virus = key;
      column.append(label);
      header.append(column);
    }
    const body = table.createTBody();
    const selected = snapshot.rows.find(row=>row.area===area);
    const rows = expanded ? [selected,...snapshot.rows.filter(row=>row!==selected)] : [selected];
    for (const row of rows) {
      const tr = body.insertRow();
      tr.className = 'week-values';
      const region = el('th');
      region.scope = 'row';
      const label = el('h4',row.area);
      label.tabIndex = -1;
      label.dataset.place = row.area;
      label.append(el('span',snapshot.date));
      region.append(label);
      tr.append(region,...row.items.map(item=>reading(row.area,item)));
    }
    grid.append(table);
  }
  show(plot.selected);
  return {panel,show};
}
