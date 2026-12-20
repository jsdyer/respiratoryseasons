import {align, segments, peakGap} from './model.mjs?v=2';

export function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function svg(tag, attrs = {}, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  if (text != null) node.textContent = text;
  return node;
}
const colors = ['#1552ad','#b83f29'];
const num = n => n == null ? 'missing' : n.toLocaleString('en-CA');
const rate = row => row?.percent == null ? 'Unavailable' : row.percent.toFixed(2)+'%';
const action = (text, fn) => {
  const button = el('button',text);
  button.type = 'button';
  button.onclick = fn;
  return button;
};

export function chart(series, mode, week, changed) {
  const weeks = align(series.map(s => s.rows));
  const box = el('section',null,'plot');
  const short = s => mode === 'area' ? s.area : mode === 'virus' ? s.virusName : s.season;
  const gap = peakGap(series);
  if (gap != null) {
    box.append(el('h3',gap === 0 ? 'Both percentages peaked in the same week' :
      short(series[gap>0 ? 0 : 1])+' peaked '+Math.abs(gap)+' week'+(Math.abs(gap)===1?'':'s')+
      ' before '+short(series[gap>0 ? 1 : 0])));
  }
  box.append(el('p','Share of tested specimens that were positive each week. Select a peak or inspect a week.'));
  const legend = el('div',null,'legend');
  const atWeek = [];
  const graph = svg('svg',{'aria-hidden':'true',class:'curve'});
  const slider = el('input');
  Object.assign(slider,{type:'range',min:0,max:weeks.length-1,step:1});
  slider.setAttribute('aria-label','Inspect surveillance week');
  const heading = el('strong');
  const controls = el('div',null,'scrub');
  const prev = action('← Earlier',()=>select(index-1));
  const next = action('Later →',()=>select(index+1));
  controls.append(prev,heading,next);
  const tableLink = el('a','Find this week in the table');
  tableLink.onclick = e => {
    e.preventDefault();
    const row = document.getElementById('week-'+weeks[index].week);
    row.closest('details').open = true;
    row.tabIndex = -1;
    row.focus();
    row.scrollIntoView({block:'center'});
  };
  const details = el('div',null,'readings');
  details.setAttribute('aria-live','polite');
  details.setAttribute('aria-atomic','true');
  const max = Math.max(0,...weeks.flatMap(w => w.rows.map(r => r?.percent || 0)));
  const ceiling = Math.max(1,Math.ceil(max/(max>20?10:2))*(max>20?10:2));
  let index = weeks.findIndex(w => w.week === week);
  const provisional=series.find(s=>s.edition.partial);
  if(index<0 && provisional) index=weeks.findIndex(w=>w.week===provisional.rows.at(-1)?.week);
  if (index<0) index = Math.max(0,weeks.findIndex(w=>w.week===series[0].stats.peaks[0]?.week));
  const left = 49, top = 16, bottom = 213;
  let width;
  const x = i => left + (width-left-17)*i/Math.max(1,weeks.length-1);
  const y = p => bottom - (bottom-top)*p/ceiling;
  const marker = (i,j,r) => {
    const cx=x(i),cy=y(weeks[i].rows[j].percent);
    const attrs={fill:colors[j],stroke:'white','stroke-width':1.2};
    return j===0 ? svg('circle',{cx,cy,r,...attrs}) :
      svg('rect',{x:cx-r*.8,y:cy-r*.8,width:r*1.6,height:r*1.6,...attrs});
  };
  function draw() {
    width = Math.max(200,graph.getBoundingClientRect().width);
    graph.setAttribute('viewBox','0 0 '+width+' 248');
    graph.replaceChildren();
    for (let i=0;i<=4;i++) {
      const p=ceiling*i/4;
      graph.append(svg('line',{x1:left,x2:x(weeks.length-1),y1:y(p),y2:y(p),stroke:'#d2dfd9'}),
        svg('text',{x:left-6,y:y(p)+4,'text-anchor':'end'},p+'%'));
    }
    weeks.forEach((w,i)=>{
      const slots=Math.max(1,Math.min(weeks.length-1,Math.floor((width-left-17)/48)));
      if (Array.from({length:slots+1},(_,k)=>Math.round(k*(weeks.length-1)/slots)).includes(i))
        graph.append(svg('text',{x:x(i),y:237,'text-anchor':'middle'},w.week));
    });
    const column = Math.max(6,Math.min(28,x(1)-x(0)));
    graph.append(svg('rect',{x:x(index)-column/2,y:top,width:column,height:bottom-top,fill:'#e3edf9'}),
      svg('line',{x1:x(index),x2:x(index),y1:top,y2:bottom,stroke:'#1e405f','stroke-dasharray':'3 3'}));
    series.forEach((s,j)=>{
      for (const line of segments(weeks.map(w=>w.rows[j]?.percent))) {
        if (line.length===1) graph.append(marker(line[0][0],j,4));
        else graph.append(svg('polyline',{points:line.map(([i,p])=>x(i)+','+y(p)).join(' '),fill:'none',
          stroke:colors[j],'stroke-width':3,'stroke-linejoin':'round','stroke-dasharray':j?'7 4':'none'}));
      }
      if (weeks[index].rows[j]?.percent!=null) graph.append(marker(index,j,6));
    });
  }
  function select(i, notify=true) {
    index = Math.min(weeks.length-1,Math.max(0,i));
    const selected = weeks[index];
    slider.value = index;
    tableLink.href = '#week-'+selected.week;
    heading.textContent = 'Week '+selected.week;
    slider.setAttribute('aria-valuetext',heading.textContent+' · '+selected.rows.map(r=>r?.date||'No such week').join(' / '));
    prev.disabled=index===0;
    next.disabled=index===weeks.length-1;
    details.replaceChildren();
    series.forEach((s,j)=>{
      const r=selected.rows[j];
      atWeek[j].textContent='Week '+selected.week+' · '+(r && r.percent!=null?rate(r):r?'Unavailable':s.edition.partial?'Outside snapshot':'No such week');
      const record=el('div');
      record.append(el('strong',s.label));
      if (!r) record.append(el('p',s.edition.partial?'Outside this snapshot.':'No such week this season.'));
      else {
        const link=el('a',s.edition.partial?'PHAC rolling CSV (may change)':'PHAC CSV · '+s.edition.released);
        link.href=s.edition.source;
        record.append(el('p','Week ending '+r.date),el('b',rate(r)),
          el('p',r.reported ? num(r.positive)+' detections / '+num(r.tests)+' tests' : 'No report'),link,
          el('small','Find '+s.area+' in ReportingLaboratory on this date. Use pos_'+s.virus+' and test_'+s.virus+'.'));
      }
      details.append(record);
    });
    draw();
    if (notify) changed(selected.week);
  }
  series.forEach((s,j)=>{
    const group=el('div');
    const at=el('span',null,'selected-rate');
    atWeek.push(at);
    group.append(el('strong',(j?'■  ':'●  ')+s.label),at);
    for (const p of s.stats.peaks) group.append(action((s.edition.partial?'Highest so far ':s.through?'Highest through week '+s.through+' ':'Peak ')+rate(p)+' · '+p.date,()=>select(weeks.findIndex(w=>w.week===p.week))));
    if (!s.stats.valid) group.append(el('p','No usable percentages.'));
    legend.append(group);
  });
  slider.oninput=()=>select(Number(slider.value));
  graph.onclick=e=>select(Math.round((e.clientX-graph.getBoundingClientRect().left-left)/(width-left-17)*(weeks.length-1)));
  box.append(legend,graph,el('small',series[0].through?'Surveillance weeks 35 through '+series[0].through+'. Highs refer to this interval only.':'Surveillance week · Weeks run from 35 to 34. Gaps mean no percentage is available.'),slider,controls,details,tableLink);
  const observer=new ResizeObserver(draw);
  observer.observe(graph);
  select(index,false);
  return {box,disconnect:()=>observer.disconnect(),get selected(){return weeks[index].week;},inspect(week,scroll=true){
    const i=weeks.findIndex(w=>w.week===week);
    if(i<0) return;
    select(i);
    if (!scroll) return;
    slider.focus({preventScroll:true});
    graph.scrollIntoView({block:'start'});
  }};
}
