import {hospitalPanel} from './hospital.mjs';
import {weekSnapshot, comparisons, summary, orderedWeeks, adjacentSeason, recentComparison, throughLatest} from './model.mjs?v=3';
import {chart, el} from './chart.mjs?v=5';
import {revisionPanel} from './revision-panel.mjs';

const form = document.querySelector('#filters');
const status = document.querySelector('#status');
const result = document.querySelector('#results');
const count = new Intl.NumberFormat('en-CA');
const number = value => value == null ? '—' : count.format(value);

function card(season, rows) {
  const {peaks, valid, total} = summary(rows);
  const box = el('article');
  box.append(el('h3', season.label + (season.edition.partial ? ' highest so far' : season.through ? ' highest through week '+season.through : ' peak')));
  if (!peaks.length) {
    box.append(el('p', 'No weeks have both a detection count and a positive test denominator.'));
  } else {
    box.append(el('p', peaks[0].percent.toFixed(2) + '%', 'rate'));
    for (const row of peaks) {
      const line = el('p');
      line.append('Week ending ', el('strong', row.date), el('br'), number(row.positive) + ' detections / ' + number(row.tests) + ' tests');
      box.append(line);
    }
  }
  const coverage = el('p');
  coverage.append(el('small', valid + ' of ' + total + ' weeks with a percentage'));
  box.append(coverage);
  return box;
}

function weeklyTable(seasons, series) {
  const table = el('table');
  table.append(el('caption', 'Week-ending dates and percent positive (detections / tests)'));
  const head = table.createTHead().insertRow();
  for (const name of ['Week', ...seasons.map(s => s.label)]) {
    const column = el('th', name);
    column.scope = 'col';
    head.append(column);
  }
  const body = table.createTBody();
  const lookups = series.map(rows => new Map(rows.map(row => [row.week, row])));
  for (const week of orderedWeeks(series)) {
    const line = body.insertRow();
    line.id = 'week-'+week;
    const heading = el('th', week);
    heading.scope = 'row';
    line.append(heading);
    for (const lookup of lookups) {
      const row = lookup.get(week);
      const cell = line.insertCell();
      if (!row) {
        cell.textContent = seasons[line.cells.length-2].edition.partial ? 'Outside this snapshot' : 'No such week';
        continue;
      }
      cell.append(row.date, el('br'));
      if (!row.reported) cell.append('No report');
      else cell.append((row.percent == null ? 'Unavailable' : row.percent.toFixed(2) + '%')
        + ' (' + number(row.positive) + ' / ' + number(row.tests) + ')');
    }
  }
  return table;
}

function recentPanel(series, plot) {
  const info=recentComparison(series);
  if (!info) return null;
  const {current,latest,previous,four,other,matched}=info;
  const panel=el('section',null,'latest-panel');
  const rate=r=>r?.percent==null?'Unavailable':r.percent.toFixed(2)+'%';
  const change=r=>{
    if (r?.percent==null || latest.percent==null) return 'No comparison';
    const diff=latest.percent-r.percent;
    if(Math.abs(diff)<0.005) return 'Less than 0.01 point apart';
    return Math.abs(diff).toFixed(2)+' percentage points '+(diff>0?'higher':'lower')+' now';
  };
  panel.append(el('h3',current.area+' · '+current.virusName+' · week '+latest.week+' ending '+latest.date));
  const counts=latest.percent==null?'No usable percentage for this week':
    number(latest.positive)+' positive out of '+number(latest.tests)+' specimens tested';
  const lead=el('p');
  lead.append(el('strong',rate(latest)), '  '+counts);
  panel.append(lead);
  const grid=el('div',null,'comparisons');
  const items=[['One week earlier',previous],['Four weeks earlier',four]];
  if(other) items.push(['Week '+latest.week+' in '+other.season,matched]);
  for(const [label,row] of items) {
    const item=el('div');
    item.append(el('b',label),el('p',rate(row)+(row?' · '+row.date:'')),el('span',change(row)));
    grid.append(item);
  }
  const jump=el('button','Inspect week '+latest.week+' on the chart');
  jump.type='button';
  jump.onclick=()=>plot.inspect(latest.week);
  panel.append(grid,el('p','These percentages describe tested specimens. Who gets tested and which laboratories report can change.'),jump);
  return panel;
}

function regionPanel(data,first,plot) {
  const panel=el('section',null,'region-panel');
  panel.id='regions';
  const heading=el('h3');
  const choose=el('select');
  choose.setAttribute('aria-label','Week for all regions');
  for(const {week,date} of first.rows) choose.add(new Option('Week '+week+' · '+date,week));
  choose.onchange=()=>plot.inspect(Number(choose.value),false);
  const controls=el('div',null,'region-controls');
  const more=el('button','Show all regions');
  more.type='button';
  const grid=el('div');
  grid.id='regional-readings';
  const link=el('a','Link to this week');
  const source=el('a','PHAC laboratory data');
  source.href=first.edition.source;
  let expanded=location.hash==='#regions';
  const footer=el('p');
  footer.append(link,' · ',source);
  controls.append(choose,more);
  const intro=el('p','Each card shows the share of tested specimens that were positive. Changes are in percentage points since the previous week. Testing practices vary. These figures cannot tell us how many residents were ill.');
  const hint=el('small', 'Select a percentage to compare the same virus with '+first.area+'. Selecting '+first.area+' opens its trend against '+(first.area==='Canada'?'another region':'Canada')+'.');
  panel.append(heading,controls,intro,hint,grid,footer);
  more.setAttribute('aria-controls',grid.id);
  more.onclick=()=>{expanded=!expanded;show(plot.selected);};
  function show(week){
    const snapshot=weekSnapshot(data,first.edition,week);
    grid.replaceChildren();
    heading.textContent='Three viruses in one week · '+first.season+(first.edition.partial?' · Provisional':'');
    choose.value=String(week);
    more.textContent=expanded?'Show only '+first.area:'Show all regions';
    more.setAttribute('aria-expanded',String(expanded));
    if(!snapshot){
      grid.append(el('p','Week '+week+' is outside the first season’s available weeks. Choose another week.'));
      link.hidden=true;
      return;
    }
    link.hidden=false;
    const q=new URLSearchParams({area:first.area,season:first.season,virus:first.virus,week});
    link.href='?'+q+'#regions';
    const selected=snapshot.rows.find(row=>row.area===first.area);
    const rows=[selected,...(expanded?snapshot.rows.filter(row=>row!==selected):[])];
    for(const row of rows){
      const heading=el('h4',row.area+' · '+snapshot.date);
      const rowGrid=el('div',null,'week-values');
      for(const r of row.items){
        const card=el('div',null,'week-item');
        card.append(el('b',r.name));
        if(r.percent==null){
          card.append(el('span',!r.reported?'No report':r.tests===0?'No tests':'Rate unavailable'));
        }else{
          const other=row.area!==first.area?first.area:first.area==='Canada'?data.areas.find(a=>a!=='Canada'):'Canada';
          const trend=el('a',r.percent.toFixed(2)+'%');
          trend.href='?'+new URLSearchParams({mode:'area',area:row.area,otherArea:other,season:first.season,virus:r.virus,week})+'#trend';
          trend.setAttribute('aria-label',r.name+' '+r.percent.toFixed(2)+'% · '+row.area+' compared with '+other);
          card.append(trend);
        }
        const change=r.change==null?'No weekly comparison':r.change===0?'Unchanged':
          (r.change>0?'Up ':'Down ')+(Math.abs(r.change)<.005?'under 0.01':Math.abs(r.change).toFixed(2))+' points';
        if(r.reported)card.append(el('small',number(r.positive)+' positive / '+number(r.tests)+' tests'));
        card.append(el('small',change+(r.change==null?'':' from '+r.previous.percent.toFixed(2)+'%')));
        rowGrid.append(card);
      }
      grid.append(heading,rowGrid);
    }
  }
  show(plot.selected);
  return {panel,show};
}

// Keep the generated links and site notices intact on updates and without scripting.
const examples = el('aside', null, 'examples');
examples.id = 'examples';
examples.append(el('h3', 'Try a comparison'));
const swap = el('button', 'Swap');
swap.type = 'button';
swap.className = 'swap';
const pairs = {season:['season','compare','seasons'], area:['area','otherArea','places'], virus:['virus','otherVirus','viruses']};

let disconnect;
function render(data, week) {
  const values = Object.fromEntries(new FormData(form));
  const {area,virus,season,mode} = values;
  for (const [name,show] of [['compare','season'],['otherArea','area'],['otherVirus','virus']]) {
    form.elements[name].closest('label').hidden = mode !== show;
  }
  const [a,b,subject] = pairs[mode];
  swap.textContent = '⇄ Swap '+subject;
  swap.disabled = values[a] === values[b];
  const full = comparisons(data,values);
  const current=full.find(s=>s.edition.partial);
  const period=form.elements.period;
  period.closest('label').hidden=!current || full.length<2 || mode!=='season';
  const cutoff=current?.rows.at(-1)?.week;
  period.options[1].textContent=current?'Through week '+cutoff+' in both seasons':'Through the latest week';
  for(const field of form.querySelectorAll('select')){
    field.title=field.selectedOptions[0]?.textContent||'';
  }
  // Keep the full provisional date in the status and picker title. Closed
  // selectors on narrow phones otherwise cut it off in the middle of a word.
  if(data.current?.partial){
    for(const field of [form.elements.season,form.elements.compare]){
      const option=[...field.options].find(o=>o.value===data.current.label);
      if(!option) continue;
      if(option.selected){
        option.label=option.value+' *';
        field.setAttribute('aria-describedby','status');
      }else{
        option.removeAttribute('label');
        field.removeAttribute('aria-describedby');
      }
    }
  }
  const series=!period.closest('label').hidden && period.value==='matched' ? throughLatest(full) : full;
  const cards = el('div', null, 'cards');
  series.forEach(s => cards.append(card(s,s.rows)));
  const weeklyDetails = el('details',null,'week-table');
  weeklyDetails.open = result.querySelector('details.week-table')?.open || false;
  const wrap = el('div', null, 'weeks');
  wrap.append(weeklyTable(series, series.map(s=>s.rows)));
  weeklyDetails.append(el('summary','Compare weekly counts and dates'), wrap);
  const heading = el('h2', mode==='virus' ? 'Weekly test positivity in '+area+' · '+season :
    mode==='area' ? data.viruses[virus]+' by area · '+season : data.viruses[virus]+(series.some(s=>s.edition.partial)?' test positivity in ':' peak test positivity in ')+area);
  heading.id = 'result-heading';
  disconnect?.();
  const plot = chart(series,mode,week,selected=>{
    save(selected);
    revisions?.show(selected);
    regions.show(selected);
    hospital.show(selected);
  });
  plot.box.id='trend';
  const regions=regionPanel(data,series[0],plot);
  const hospital=hospitalPanel(data,series[0],plot,comparisonURL);
  const links=el('div',null,'week-links');
  const hospitalLink=el('a','Compare with hospital reports →');
  hospitalLink.href='#hospital';
  const regionsLink=el('a','See all three viruses for the chart week →');
  regionsLink.href='#regions';
  links.append(regionsLink,hospitalLink);
  const revisions=revisionPanel(data,series,plot,comparisonURL);
  disconnect = plot.disconnect;
  const recent=recentPanel(series,plot);
  const explore = el('a','Examples');
  explore.href = '#examples';
  const jump = el('a','Chart');
  jump.href = '#trend';
  links.prepend(jump, explore);
  const view=el('div',null,'spread');
  view.append(plot.box,examples);
  result.replaceChildren(heading,links,view,...(recent?[recent]:[]),hospital.panel,...(revisions?[revisions.panel]:[]),regions.panel,weeklyDetails,el('h2','Highest reported weeks and coverage'),cards);
  const partial=series.find(s=>s.edition.partial);
  status.textContent = (series.length===1 ? 'Both selections are the same. Change one to add a second line. ' : '') + (partial ? '* Provisional through '+partial.rows.at(-1).date+'. The highest week so far can change. ' : '') + 'Checked '+data.checked_at.slice(0,10)+'. PHAC may revise the figures between weekly checks.';
}

function comparisonURL(week) {
  const url=new URL(location.href);
  const values=Object.fromEntries(new FormData(form));
  for (const [name,value] of Object.entries(values)) {
    if (form.elements[name].closest('label').hidden || (name==='period' && value==='full')) url.searchParams.delete(name);
    else url.searchParams.set(name,value);
  }
  if (week!=null) url.searchParams.set('week',week);
  else url.searchParams.delete('week');
  return url;
}

function save(week) {
  history.replaceState(null,'',comparisonURL(week));
}

async function start() {
  const url = new URL(location.href);
  const response = await fetch(new URL('./data/index.json', import.meta.url));
  if (!response.ok) throw new Error('Snapshot unavailable');
  const data = await response.json();
  for (const select of form.querySelectorAll('select')) {
    const value = url.searchParams.get(select.name);
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }
  const primary=form.elements.season, secondary=form.elements.compare;
  const pair=()=>{secondary.value=adjacentSeason([...primary.options].map(o=>o.value),primary.value);};
  if (![...secondary.options].some(o=>o.value===url.searchParams.get('compare'))) pair();
  render(data,Number(url.searchParams.get('week'))||null);
  examples.append(document.querySelector('.starts'), document.querySelector('.notes'));
  const mobileJump=el('a','View chart ↓','chart-jump');
  mobileJump.href='#trend';
  form.append(swap,mobileJump);
  form.hidden = false;
  swap.onclick=()=>{
    const [first,second] = pairs[form.elements.mode.value];
    const a=form.elements[first], b=form.elements[second];
    [a.value,b.value]=[b.value,a.value];
    // Notify the secondary picker to avoid resetting its selection to an adjacent season.
    b.dispatchEvent(new Event('change',{bubbles:true}));
  };
  const snapshot=document.querySelector('.recent');
  if(snapshot) snapshot.hidden=true;
  if (url.hash==='#revisions') document.getElementById('revisions')?.scrollIntoView();
  if (['#regions','#trend','#hospital','#examples'].includes(url.hash)) document.querySelector(url.hash)?.scrollIntoView();
  if (url.hash==='#results') result.scrollIntoView();
  form.addEventListener('change', event => {
    if(event.target===primary) pair();
    const updated=new URL(location.href);
    for(const key of ['from','to','line','week']) updated.searchParams.delete(key);
    history.replaceState(null,'',updated);
    render(data);
    save(null);
  });
}
start().catch(() => { status.textContent = 'The comparison controls could not load. The saved results and season summaries are available below.'; });
