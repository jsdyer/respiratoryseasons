import {el} from './chart.mjs?v=6';
import {revisionWeeks,difference} from './revisions.mjs';

const fmt = value => value == null ? 'Unavailable' : value.toLocaleString('en-CA');
const stamp = checked => checked.slice(0,10)+' · '+checked.slice(11,19)+' UTC';

function explanation(before,after) {
  const {positive,tests,points} = difference(before,after);
  if (points == null) return 'Comparing percentages requires both counts and at least one test in each capture.';
  if (!positive && !tests) return 'Both captures show the same counts and percentage.';
  const count = (n,label) => n===0 ? 'the same number of '+label :
    fmt(Math.abs(n))+(n>0?' more ':' fewer ')+(Math.abs(n)===1?label.slice(0,-1):label);
  const change = points === 0 ? 'unchanged' : (Math.abs(points)<.005?'less than 0.01':Math.abs(points).toFixed(2))+
    ' percentage points '+(points>0?'higher':'lower');
  const reason = positive>0 && points<0 ? ' The test count grew faster than detections, so a smaller share tested positive.' : '';
  const counts=count(positive,'detections')+' and '+count(tests,'tests');
  return counts[0].toUpperCase()+counts.slice(1)+'. Positivity was '+change+'.'+reason;
}

function source(entry) {
  const a=el('a','Saved data');
  a.href=/^[0-9a-f]{40}$/.test(entry.commit) ?
    'https://github.com/jsdyer/respiratoryseasons/blob/'+entry.commit+'/web/data/index.json' :
    new URL('./data/index.json',import.meta.url).href;
  a.setAttribute('aria-label','Saved data for '+stamp(entry.checked));
  return a;
}

export function revisionPanel(data,series,plot,comparisonURL) {
  const lines = series.map(s=>({label:s.label,weeks:revisionWeeks(data.revisions?.[s.season]||[],s)}))
    .filter(s=>s.weeks.size);
  if (!lines.length) return null;
  const panel = el('section');
  panel.id = 'revisions';
  panel.setAttribute('aria-labelledby','revision-title');
  const query = new URLSearchParams(location.search);
  const heading = el('h3','Did the numbers change for this week?');
  heading.id='revision-title';
  const filters = el('div',null,'revision-grid revision-filters');
  const choice = (parent,title,id) => {
    const label=el('label',title);
    const select=el('select');
    select.id=id;
    label.append(select);
    parent.append(label);
    return select;
  };
  const seriesChoice = choice(filters,'Provisional data','revision-series');
  lines.forEach((s,i)=>seriesChoice.add(new Option(s.label,String(i))));
  if (lines[1] && query.get('line')==='1') seriesChoice.value='1';
  if (lines.length===1) {
    const title=el('p');
    title.append(el('strong',lines[0].label),el('br'),'Saved provisional figures');
    seriesChoice.parentElement.replaceWith(title);
  }
  const weekChoice = choice(filters,'Week ending','revision-week');
  const body = el('div');
  const jump = el('button',null,'revision-jump');
  jump.type='button';
  const footer = el('p','Each capture is a copy of PHAC’s rolling file. Dates show when CoolCode saved it. PHAC gives no release date for individual weeks in this file.','evidence-note');
  panel.append(heading,filters,jump,body,footer);
  function show(week,initial=false) {
    const index=seriesChoice.selectedIndex;
    const {weeks}=lines[index];
    const selected=weeks.get(week);
    weekChoice.replaceChildren();
    if (!selected) weekChoice.add(new Option('Choose a saved week',''));
    const recent=[...weeks.values()].sort((a,b)=>b.date.localeCompare(a.date));
    const revised=recent.find(row=>row.changed);
    jump.hidden=!revised || revised===selected;
    if (!jump.hidden) {
      jump.textContent='See latest revised week · '+revised.date;
      jump.onclick=()=>{
        plot.inspect(revised.week,false);
        weekChoice.focus({preventScroll:true});
      };
    }
    for (const row of recent) {
      weekChoice.add(new Option(row.date+(row.changed?' · revised':''),String(row.week)));
    }
    weekChoice.value=selected?String(week):'';
    body.replaceChildren();
    const url=comparisonURL(week);
    for(const key of ['from','to','line']) url.searchParams.delete(key);
    if (index) url.searchParams.set('line',index);
    if (!selected || selected.entries.length<2) {
      body.append(el('p',selected?'Only one capture covers this week. Choose an earlier week to compare.':'No provisional capture covers the selected chart week.'));
      if (!initial) history.replaceState(null,'',url);
      return;
    }
    const {entries}=selected;
    const grid=el('div',null,'revision-grid capture-grid');
    const controls=['Earlier capture','Later capture'].map((title,i)=>{
      const card=el('div');
      const select=choice(card,title,i?'revision-to':'revision-from');
      entries.forEach(r=>select.add(new Option(stamp(r.checked),r.checked)));
      const output=el('div',null,'revision-reading');
      card.append(output);
      grid.append(card);
      return {select,output};
    });
    const [from,to]=controls.map(c=>c.select);
    const pinned = initial && (query.has('from') || query.has('to'));
    if (pinned) {
      from.value=query.get('from');
      to.value=query.get('to');
    }
    if (!pinned || from.selectedIndex<0 || to.selectedIndex<=from.selectedIndex) {
      from.selectedIndex=0;
      to.selectedIndex=entries.length-1;
      if (pinned) body.append(el('p','The linked pair is unavailable. Showing the earliest and latest captures instead.'));
    }
    const result=el('p',null,'revision-change');
    result.setAttribute('role','status');
    const link=el('a','Link to this comparison');
    body.append(result,grid,link);
    function draw(update) {
      for(const [i,{select,output}] of controls.entries()) {
        for (const option of select.options) option.disabled=i ? option.index<=from.selectedIndex : option.index>=to.selectedIndex;
        const entry=entries[select.selectedIndex];
        const pair=el('p');
        const rate=entry.percent==null?'Unavailable':entry.percent>0 && entry.percent<.005?'<0.01%':entry.percent.toFixed(2)+'%';
        if (entry.tests===0) pair.textContent='No tests';
        else if (entry.positive==null && entry.tests==null) pair.textContent='No reported counts';
        else pair.append(el('b',fmt(entry.positive)),' detections / '+fmt(entry.tests)+' tests');
        output.replaceChildren(pair,el('strong',rate+(entry.percent==null?'':' positive')),source(entry));
      }
      result.textContent=explanation(entries[from.selectedIndex],entries[to.selectedIndex]);
      url.searchParams.set('from',from.value);
      url.searchParams.set('to',to.value);
      if (update) history.replaceState(null,'',url);
      const share=new URL(url);
      share.hash='revisions';
      link.href=share.href;
    }
    from.onchange=to.onchange=()=>draw(true);
    draw(!initial);
  }
  weekChoice.onchange=()=>{if (weekChoice.value) plot.inspect(Number(weekChoice.value),false);};
  seriesChoice.onchange=()=>show(plot.selected);
  show(plot.selected,true);
  return {panel,show};
}
