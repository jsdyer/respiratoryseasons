import {metricSummary,metricValue} from './metrics.mjs';
import {setupBrief,utilities,totalsPanel} from './weekly.mjs';
import {regionPanel} from './regions.mjs';
import {hospitalPanel} from './hospital.mjs?v=2';
import {comparisons, orderedWeeks, adjacentSeason, recentComparison, throughLatest} from './model.mjs?v=3';
import {chart, el} from './chart.mjs?v=7';
import {revisionPanel} from './revision-panel.mjs?v=2';

const form = document.querySelector('#filters');
const status = document.querySelector('#status');
const result = document.querySelector('#results');
const count = new Intl.NumberFormat('en-CA');
const number = value => value == null ? '—' : count.format(value);

let metric, updateBrief;
function card(season, rows) {
  const {peaks, valid, total} = metricSummary(rows,metric);
  const box = el('article');
  box.append(el('h3', season.label + (season.edition.partial ? ' highest so far' : season.through ? ' highest through week '+season.through : ' peak')));
  if (!peaks.length) {
    box.append(el('p', 'No weeks have both a detection count and a positive test denominator.'));
  } else {
    box.append(el('p',metric==='positive'?number(peaks[0].positive)+' positive':peaks[0].percent.toFixed(2)+'%','rate'));
    for (const row of peaks) {
      const line = el('p');
      line.append('Week ending ', el('strong', row.date), el('br'), number(row.positive) + ' detections / ' + number(row.tests) + ' tests · '+row.percent.toFixed(2)+'%');
      box.append(line);
    }
  }
  const coverage = el('p');
  coverage.append(el('small', valid + ' of ' + total + ' weeks with usable data'));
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

function recentPanel(series,plot) {
  const info=recentComparison(series);
  if(!info)return null;
  const {current,latest,previous,four,other,matched}=info;
  const panel=el('section',null,'latest-panel');
  const display=row=>metricValue(row,metric)==null?'Unavailable':
    metric==='positive'?number(row.positive)+' positive':row.percent.toFixed(2)+'%';
  const detail=row=>metricValue(row,metric)==null?'':metric==='positive'?
    row.percent.toFixed(2)+'% of '+number(row.tests)+' tested':number(row.positive)+' of '+number(row.tests)+' positive';
  function change(row){
    const before=metricValue(row,metric),now=metricValue(latest,metric);
    if(before==null||now==null)return 'No comparison';
    const delta=now-before;
    if(!delta)return 'Unchanged';
    if(metric==='positive')return number(Math.abs(delta))+(delta>0?' more':' fewer')+' this week';
    return (Math.abs(delta)<.005?'Under 0.01':Math.abs(delta).toFixed(2))+' percentage points '+(delta>0?'higher':'lower')+' this week';
  }
  panel.append(el('h3',current.virusName+' in '+current.area+' · Week ending '+latest.date));
  const grid=el('div',null,'comparisons');
  const items=[['Latest report',latest],['One week earlier',previous],['Four weeks earlier',four]];
  if(other)items.push(['Week '+latest.week+' in '+other.season,matched]);
  for(const [label,row] of items){
    const item=el('div');
    item.append(el('b',label),el('small',row?.date??'No matching week'),el('strong',display(row)),el('span',detail(row)));
    if(row!==latest)item.append(el('small',change(row)));
    else{
      const jump=el('button','View week '+latest.week+' ↑');
      jump.onclick=()=>plot.inspect(latest.week);
      item.append(jump);
    }
    grid.append(item);
  }
  panel.append(grid);
  return panel;
}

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
  updateBrief(area,virus,season);
  if(document.body.dataset.page==='report'){
    document.querySelector('.mast h1').textContent='When did '+data.viruses[virus]+' peak in '+area+'?';
    const parent=document.querySelector('.parent a');
    parent.href=new URL('./',import.meta.url).href+'?'+new URLSearchParams({area,virus,metric});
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
  for(const field of form.querySelectorAll('select[name]')){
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
  const unit=metric==='positive'?'positive tests':'test positivity';
  const heading = el('h2', mode==='virus'?'Weekly '+unit+' in '+area+' · '+season:
    mode==='area'?data.viruses[virus]+' '+unit+' by area · '+season:data.viruses[virus]+' '+unit+' in '+area);
  heading.id='result-heading';
  disconnect?.();
  const plot=chart(series,mode,week,selected=>{
    save(selected);
    revisions?.show(selected);
    regions.show(selected);
    hospital.show(selected);
    tools.clear();
  },metric);
  const regions=regionPanel(data,series[0],plot,metric);
  const hospital=hospitalPanel(data,series[0],plot,comparisonURL);
  const revisions=revisionPanel(data,series,plot,comparisonURL);
  disconnect=plot.disconnect;
  const tools=utilities(series,data,plot,comparisonURL);
  const recent=recentPanel(series,plot);
  const view=el('div',null,'trend');
  view.id='trend';
  const bar=el('div',null,'bar');
  const options=el('div',null,'units');
  options.setAttribute('role','group');
  options.setAttribute('aria-label','Chart measure');
  for(const [value,label] of [['positive','Positive tests'],['percent','% positive']]){
    const button=el('button',label);
    button.dataset.metric=value;
    button.setAttribute('aria-pressed',String(metric===value));
    button.onclick=()=>{
      if(metric===value)return;
      metric=value;
      render(data,plot.selected);
      save(plot.selected);
      document.querySelector('.units [aria-pressed=true]').focus({preventScroll:true});
    };
    options.append(button);
  }
  const edit=el('a','Edit comparison ↑','edit');
  edit.href='#compare-controls';
  bar.append(options,edit,tools.group);
  const links=el('nav',null,'week-links');
  links.setAttribute('aria-label','Explore this comparison');
  const destinations=[['season-totals','Season totals'],['regions','All regions'],['hospital','Hospital data'],...(revisions?[['revisions','Revisions']]:[]),
    ['week-data','Weekly table'],['examples','Examples']];
  for(const [id,text] of destinations){
    const a=el('a',text);
    a.href='#'+id;
    if(id==='week-data')a.onclick=()=>{weeklyDetails.open=true;};
    if(id==='regions')a.onclick=()=>{
      const open=regions.panel.querySelector('button[aria-expanded=false]');
      if(open && !open.hidden)open.click();
    };
    links.append(a);
  }
  view.append(heading,bar,tools.feedback,plot.box,links);
  weeklyDetails.id='week-data';
  result.replaceChildren(view,...(recent?[recent]:[]),totalsPanel(series),weeklyDetails,
    regions.panel,hospital.panel,...(revisions?[revisions.panel]:[]),el('h2','Highest reported weeks and coverage'),cards);
  const partial=series.find(s=>s.edition.partial);
  status.textContent=(series.length===1?'Both selections are the same. Change one to add a second line. ':'')+
    (partial?'* Provisional through '+partial.rows.at(-1).date+'. PHAC may revise recent weeks.':'Completed seasons · PHAC laboratory reports');
  return plot.selected;
}
function comparisonURL(week) {
  const url=new URL(location.href);
  url.searchParams.set('metric',metric);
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
  const file=new URL('./data/index.json',import.meta.url);
  const brief=document.querySelector('#brief');
  file.searchParams.set('checked',brief.dataset.checked);
  const response=await fetch(file,{referrerPolicy:'no-referrer'});
  if (!response.ok) throw new Error('Snapshot unavailable');
  const data = await response.json();
  for (const select of form.querySelectorAll('select')) {
    const value = url.searchParams.get(select.name);
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }
  const initial=url.searchParams.get('metric');
  // Older links omitted the percent measure and sometimes the old default virus.
  const oldView=!initial && ['season','week','compare','otherVirus','otherArea','mode','virus','area','period']
    .some(key=>url.searchParams.has(key));
  if(oldView && !url.searchParams.has('virus') && document.body.dataset.page==='home' && data.viruses.flu){
    form.elements.virus.value='flu';
  }
  metric=['positive','percent'].includes(initial)?initial:oldView?'percent':form.dataset.metric;
  const primary=form.elements.season, secondary=form.elements.compare;
  const pair=()=>{secondary.value=adjacentSeason([...primary.options].map(o=>o.value),primary.value);};
  if (![...secondary.options].some(o=>o.value===url.searchParams.get('compare'))) pair();
  updateBrief=setupBrief(data,form);
  render(data,Number(url.searchParams.get('week'))||null);
  form.querySelector('.compare-head').append(swap);
  form.onsubmit=event=>event.preventDefault();
  form.hidden = false;
  swap.onclick=()=>{
    const [first,second] = pairs[form.elements.mode.value];
    const a=form.elements[first], b=form.elements[second];
    [a.value,b.value]=[b.value,a.value];
    // Notify the secondary picker to avoid resetting its selection to an adjacent season.
    b.dispatchEvent(new Event('change',{bubbles:true}));
  };
  if(url.hash==='#week-data')result.querySelector('.week-table').open=true;
  if(['#regions','#trend','#hospital','#examples','#revisions','#results','#week-data','#compare-controls','#season-totals'].includes(url.hash)){
    document.getElementById(url.hash.slice(1))?.scrollIntoView();
  }
  form.addEventListener('change', event => {
    if(!event.target.name)return;
    if(event.target===primary) pair();
    const updated=new URL(location.href);
    // Keep a chosen week across comparisons. If the new calendar omits it,
    // share the actual fallback week shown on the chart.
    const requested=Number(updated.searchParams.get('week'))||null;
    for(const key of ['from','to','line']) updated.searchParams.delete(key);
    if(updated.hash==='#revisions' || updated.hash==='#hospital' || updated.hash==='#regions')updated.hash='';
    history.replaceState(null,'',updated);
    const selected=render(data,requested);
    save(requested?selected:null);
  });
}
start().catch(()=>{
  const brief=document.querySelector('#brief');
  if(brief && form.contains(brief))form.before(brief);
  form.hidden=true;
  status.textContent='Interactive comparisons are unavailable. The saved report and weekly table below show the page’s original location and virus. Reload to try again.';
});
