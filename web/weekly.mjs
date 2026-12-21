import {weekly,segments} from './model.mjs?v=3';
import {metricValue} from './metrics.mjs';
import {el} from './chart.mjs?v=6';

const number=n=>n?.toLocaleString('en-CA')??'—';
const counts=r=>metricValue(r,'positive');
const rate=r=>r?.percent==null?'—':r.percent>0&&r.percent<.01?'<0.01%':r.percent.toFixed(2)+'%';

export function movement(rows){
  const last=rows.at(-1),before=rows.at(-2);
  if(counts(last)==null || counts(before)==null || Date.parse(last.date)-Date.parse(before.date)!==604800000)return null;
  return last.positive-before.positive;
}
function spark(holder,rows){
  const series=rows.map(counts),parts=segments(series);
  holder.replaceChildren();
  if(series.length<2 || !parts.length)return;
  const ns='http://www.w3.org/2000/svg';
  const svg=(name,attrs)=>{
    const node=document.createElementNS(ns,name);
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
    return node;
  };
  const plot=svg('svg',{viewBox:'0 0 120 44',fill:'none',stroke:'currentColor','stroke-width':'2.5','stroke-linecap':'round','stroke-linejoin':'round'});
  const max=Math.max(1,...series);
  const xy=([i,v])=>[4+111*i/(series.length-1),39-34*v/max];
  for(const part of parts){
    const points=part.map(xy);
    const end=points.at(-1);
    const line=points.map(p=>p.join(',')).join(' ');
    if(part.length>1)plot.append(
      svg('polygon',{points:points[0][0]+',41 '+line+' '+end[0]+',41',fill:'currentColor',opacity:'.1',stroke:'none'}),
      svg('polyline',{points:line}));
    plot.append(svg('circle',{cx:end[0],cy:end[1],r:2.4,fill:'currentColor'}));
  }
  holder.append(plot,el('small',series.length+' weeks'));
}

// Leave every card as a normal, bookmarkable link even before interaction.
export function setupBrief(data,form){
  const brief=document.querySelector('#brief');
  const edition=data.current || data.seasons[0];
  const [week,day]=edition.weeks.at(-1);
  if(brief.dataset.date!==day || brief.dataset.checked!==data.checked_at)throw Error('Different reporting editions');
  const notice=brief.querySelector('.schedule');
  if(notice)notice.hidden=new Date().toISOString().slice(0,10)>notice.dataset.until;
  const choice=el('select');
  choice.id='location';
  choice.setAttribute('aria-label','Location for weekly report');
  for(const area of data.areas)choice.add(new Option(area,area));
  choice.onchange=()=>{
    form.elements.area.value=choice.value;
    form.elements.area.dispatchEvent(new Event('change',{bubbles:true}));
  };
  const box=el('label','Location','place');
  box.append(choice);
  brief.querySelector('.brief-head').append(box);
  const totals=el('a','Season totals ↓','sum-jump');
  totals.href='#season-totals';
  brief.querySelector('.footnote p:last-child').prepend(totals);
  form.prepend(brief);
  return function update(area,virus,season){
    choice.value=area;
    const jump=document.querySelector('.starts a[data-covid]');
    if(jump){
      const url=new URL(jump.href);
      url.searchParams.set('area',area);
      jump.href=url;
      jump.textContent='Latest COVID-19 · '+area;
    }
    const title=brief.querySelector('h2 span');
    title.textContent='in '+area;
    title.className='visually-hidden';
    for(const card of brief.querySelectorAll('.signal')){
      const id=card.dataset.virus;
      const rows=weekly(edition,area,id);
      const row=rows.at(-1),pos=counts(row),diff=movement(rows);
      const link=new URL(card.href);
      link.pathname=new URL('./',import.meta.url).pathname;
      link.searchParams.set('area',area);
      card.href=link;
      card.classList.toggle('active',id===virus && edition.label===season);
      card.querySelector('.total').textContent=number(pos);
      card.querySelector('.denominator').textContent=pos!=null?'of '+number(row.tests)+' tests':
        !row.reported||row.tests==null?'No report':row.tests===0?'No tests':'Count unavailable';
      card.querySelector('.fraction').textContent=rate(row);
      const trend=card.querySelector('.movement');
      const prev=rows.at(-2);
      const date=prev?new Date(prev.date).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}):'';
      trend.textContent=diff==null?'No comparison':!diff?'Same as '+date:
        number(Math.abs(diff))+(diff>0?' more':' fewer')+' vs '+date;
      if(diff)trend.prepend(el('span',diff>0?'↑ ':'↓ '));
      const slice=rows.slice(-Number(brief.dataset.span));
      spark(card.querySelector('.mini'),slice);
      card.title='View '+data.viruses[id]+' in '+area+' · Week '+week+' · Positive tests by week ending\n'+
        slice.map(r=>r.date+'  '+number(counts(r))).join('\n');
    }
  };
}

export function weekCSV(series,checked){
  const header=['Area','Virus','Season','Status','Week','Week ending','Positive specimens','Specimens tested','Percent positive','Source CSV','Checked (UTC)'];
  const rows=[header];
  for(const s of series)for(const r of s.rows){
    rows.push([s.area,s.virusName,s.season,s.edition.partial?'Provisional':'Final',r.week,r.date,r.positive,r.tests,
      r.percent==null?'':r.percent.toFixed(4),s.edition.source,checked]);
  }
  const cell=x=>{
    let str=String(x??'');
    if(/^\s*[=+@-]/.test(str))str="'"+str;
    return '"'+str.replaceAll('"','""')+'"';
  };
  return rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}

export function utilities(series,data,plot,comparisonURL){
  const group=el('div',null,'tools');
  const copy=el('button','Copy link'),download=el('button','Download CSV');
  const feedback=el('div',null,'copy-feedback');
  feedback.setAttribute('role','status');
  const clear=()=>feedback.replaceChildren();
  copy.onclick=async()=>{
    const week=plot.selected;
    const url=comparisonURL(week);
    url.hash='trend';
    for(const key of ['from','to','line'])url.searchParams.delete(key);
    try{
      await navigator.clipboard.writeText(url.href);
      if(plot.selected===week)feedback.textContent='Link copied with week '+week+' and the selected measure.';
    }catch{
      if(plot.selected!==week)return;
      const field=el('input');
      field.readOnly=true;
      field.value=url.href;
      field.setAttribute('aria-label','Link to this chart');
      feedback.replaceChildren(field);
      field.select();
    }
  };
  download.onclick=()=>{
    const blob=new Blob(['\uFEFF',weekCSV(series,data.checked_at)],{type:'text/csv;charset=utf-8'});
    const a=el('a');
    a.download='respiratory-weeks-'+series[0].season+'.csv';
    a.href=URL.createObjectURL(blob);
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  };
  download.title='Save the chart weeks with positive tests, total tests, percentages and sources';
  group.append(copy,download);
  return {group,feedback,clear};
}

// Week 35 is the start of a PHAC surveillance season. Include each actual
// seven-day interval, including week 53 when present. Never fill a gap with zero.
export function sumWeeks(rows,through){
  const end=rows.findIndex(row=>row.week===through);
  if(end<0)return null;
  const slice=rows.slice(0,end+1);
  const valid=slice.filter(r=>counts(r)!=null);
  const span={start:slice[0].date,end:slice.at(-1).date,valid:valid.length,total:slice.length};
  if(slice[0].week!==35 || valid.length!==slice.length ||
    slice.some((r,i)=>i && Date.parse(r.date)-Date.parse(slice[i-1].date)!==604800000)){
    return {...span,complete:false};
  }
  const positive=valid.reduce((n,r)=>n+r.positive,0);
  const tests=valid.reduce((n,r)=>n+r.tests,0);
  return {...span,complete:true,positive,tests,percent:100*positive/tests};
}

export function totalsPanel(series){
  const cutoff=series.find(s=>s.edition.partial)?.rows.at(-1)?.week??34;
  const section=el('section',null,'season-totals');
  section.id='season-totals';
  const heading=el('h3','Season totals through week '+cutoff);
  const group=el('div',null,'sum-grid');
  for(const s of series){
    const sum=sumWeeks(s.rows,cutoff);
    const article=el('article');
    article.append(el('b',s.label+(s.edition.partial?' · Provisional':'')));
    if(!sum)article.append(el('p','No week '+cutoff+' in this season.'));
    else{
      const end=el('small',sum.total+' weekly reports · '+sum.start+' to '+sum.end);
      if(sum.complete){
        article.append(el('strong',number(sum.positive)+' positive tests'),
          el('p',number(sum.tests)+' specimens tested · '+rate(sum)+' positive'),end);
      }else{
        article.append(el('strong','Incomplete reporting'),
          el('p',sum.valid+' usable weeks. A total requires every week from week 35 through '+cutoff+'.'),end);
      }
    }
    const source=el('a',s.edition.partial?'PHAC rolling CSV':'PHAC CSV · '+s.edition.released);
    source.href=s.edition.source;
    article.append(source);
    group.append(article);
  }
  section.append(heading,group,el('p','Positive specimens and tests are added across weeks. The percentage uses those two totals. The same person can be tested more than once. Testing volume and the number of weeks can vary by season.'));
  return section;
}
