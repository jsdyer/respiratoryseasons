import {align, segments, peakGap} from './model.mjs?v=3';
import {metricValue, metricSummary, metricScale} from './metrics.mjs';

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

const colors=['#096d73','#7147ad'];
const num=n=>n.toLocaleString('en-CA');
const rate=r=>r.percent>0 && r.percent<.01?'<0.01%':r.percent.toFixed(2)+'%';
const action=(text,fn)=>{
  const button=el('button',text);
  button.type='button';
  button.onclick=fn;
  return button;
};

function seriesName(series) {
  const strong=el('strong');
  const text=el('span',series.area+' · ');
  text.append(el('span',series.virusName,'line-term'),' · ',el('span',series.season,'line-term'));
  strong.append(text);
  return strong;
}

function unavailable(row,s) {
  if (!row) return s.edition.partial?'Outside this snapshot':'No such week';
  if (!row.reported) return 'No report';
  return row.tests===0?'No tests':'Unavailable';
}

// Read both measures from the same specimen row. A missing denominator is
// never zero, and a gap outside the current release has no publication status.
function testContext(row,series,counts) {
  const context=el('div',null,'test-context');
  if (metricValue(row)!=null) {
    context.append(counts?rate(row)+' of '+num(row.tests)+' tests':
      num(row.positive)+' positive out of '+num(row.tests)+' tests');
  }
  if (series.edition.partial && row?.reported) context.append(el('span','Provisional','provisional'));
  return context;
}

export function chart(series,mode,week,changed,metric='percent') {
  const counts=metric==='positive';
  const value=r=>metricValue(r,metric);
  const label=(r,s)=>value(r)==null?unavailable(r,s):counts?num(r.positive):rate(r);
  const weeks=align(series.map(s=>s.rows));
  const lines=series.map(s=>({...s,stats:metricSummary(s.rows,metric)}));
  const short=s=>mode==='area'?s.area:mode==='virus'?s.virusName:s.season;
  const partial=lines.find(s=>s.edition.partial);
  const latest=partial?.rows.at(-1)?.week;
  const position=w=>weeks.findIndex(item=>item.week===w);
  let index=position(week);
  if (index<0) index=position(latest);
  if (index<0) index=Math.max(0,position(lines[0].stats.peaks[0]?.week));
  const box=el('section',null,'plot');
  box.dataset.metric=metric;
  const title=el('div',null,'plot-title');
  const unit=counts?'Positive specimens':'Test positivity';
  title.append(el('h3',unit+' by surveillance week'));
  if (latest!=null) {
    const reset=action('Latest week',()=>select(position(latest)));
    reset.title='Return to week '+latest+' in '+partial.season;
    title.append(reset);
  }
  box.append(title);
  const gap=peakGap(lines);
  if (gap!=null) box.append(el('p',gap===0?'Both series peaked in the same week':
    short(lines[gap>0?0:1])+' peaked '+Math.abs(gap)+' week'+(Math.abs(gap)===1?'':'s')+
    ' before '+short(lines[gap>0?1:0]),'peak-gap'));

  const legend=el('div',null,'legend');
  const atWeek=[];
  lines.forEach((s,j)=>{
    const group=el('div');
    const name=seriesName(s);
    const key=el('i',null,'line-key');
    key.setAttribute('aria-hidden','true');
    name.prepend(key);
    const at=el('span',null,'selected-rate');
    atWeek.push({at,group});
    group.append(name,at);
    const peaks=s.stats.peaks;
    if (peaks.length) {
      const caption=s.edition.partial?'High so far':s.through?'High shown':'Peak';
      const jump=action(null,()=>{
        const current=peaks.findIndex(p=>p.week===weeks[index].week);
        select(position(peaks[(current+1)%peaks.length].week));
      });
      jump.append(el('span',caption+' '+label(peaks[0],s)),
        el('span',peaks.length===1?peaks[0].date:peaks.length+' tied weeks'));
      jump.title=(peaks.length===1?'Inspect the peak':'Cycle through tied weeks')+' · '+s.label;
      group.append(jump);
    } else group.append(el('span','No usable weeks','no-high'));
    legend.append(group);
  });

  const canvas=el('div',null,'curve-wrap');
  const graph=svg('svg',{'aria-hidden':'true',class:'curve'});
  const tip=el('div',null,'curve-tip');
  tip.setAttribute('aria-hidden','true');
  tip.hidden=true;
  canvas.append(graph,tip);
  if (!lines.some(s=>s.stats.valid)) canvas.append(el('p','No usable weeks for this selection','curve-empty'));
  const slider=el('input');
  Object.assign(slider,{type:'range',min:0,max:weeks.length-1,step:1});
  slider.setAttribute('aria-label','Inspect surveillance week');
  slider.disabled=weeks.length<2;
  const heading=el('strong');
  const controls=el('div',null,'scrub');
  const prev=action('← Earlier',()=>select(index-1));
  const next=action('Later →',()=>select(index+1));
  controls.append(prev,heading,next);
  const tableLink=el('a','Find this week in the table');
  tableLink.onclick=e=>{
    e.preventDefault();
    const row=document.getElementById('week-'+weeks[index].week);
    row.closest('details').open=true;
    row.tabIndex=-1;
    row.focus();
    row.scrollIntoView({block:'center'});
  };
  const details=el('div',null,'readings');
  details.setAttribute('aria-live','polite');
  details.setAttribute('aria-atomic','true');

  const max=Math.max(0,...weeks.flatMap(w=>w.rows.map(r=>value(r)??0)));
  const {ceiling,ticks}=metricScale(max,metric);
  const tick=n=>counts?num(n):n.toLocaleString('en-CA',{maximumFractionDigits:6})+'%';
  const left=Math.max(33,12+Math.max(...ticks.map(n=>tick(n).length))*7);
  const right=15,top=30;
  let width,bottom,guide;
  const x=i=>left+(width-left-right)*(weeks.length>1?i/(weeks.length-1):.5);
  const y=p=>bottom-(bottom-top)*p/ceiling;
  const marker=(i,j,r)=>{
    const cx=x(i),cy=y(value(weeks[i].rows[j]));
    const attrs={fill:colors[j],stroke:'white','stroke-width':1.6};
    return j===0?svg('circle',{cx,cy,r,...attrs}):
      svg('rect',{x:cx-r*.8,y:cy-r*.8,width:r*1.6,height:r*1.6,rx:1,...attrs});
  };

  function draw() {
    const rect=graph.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width=rect.width;
    const end=width-right;
    bottom=rect.height-28;
    graph.setAttribute('viewBox','0 0 '+width+' '+rect.height);
    graph.replaceChildren();
    slider.style.marginLeft=(left-9)+'px';
    slider.style.width='calc(100% - '+(left+right-18)+'px)';
    for (const p of ticks) {
      graph.append(svg('line',{x1:left,x2:end,y1:y(p),y2:y(p),stroke:p?'#dce7e9':'#afc5c9'}),
        svg('text',{x:left-9,y:y(p)+4,'text-anchor':'end'},tick(p)));
    }
    const slots=Math.min(weeks.length-1,Math.max(1,Math.floor((end-left)/43)));
    for (let k=0;k<=slots;k++) {
      const i=slots?Math.round(k*(weeks.length-1)/slots):0;
      graph.append(svg('text',{x:x(i),y:bottom+21,'text-anchor':'middle'},weeks[i].week));
    }
    const selected=x(index);
    const tag=Math.min(width-34,Math.max(34,selected));
    graph.append(svg('rect',{x:selected-6,y:top,width:12,height:bottom-top,fill:'#eaf3f5'}),
      svg('line',{x1:selected,x2:selected,y1:22,y2:bottom,stroke:'#507081','stroke-dasharray':'3 3'}),
      svg('rect',{x:tag-34,y:0,width:68,height:22,rx:6,fill:'#132e43'}),
      svg('text',{x:tag,y:15,class:'plot-badge','text-anchor':'middle'},'Week '+weeks[index].week));
    // Draw each continuous run independently. An absent week, including week 53
    // in a shorter season, must interrupt the line even when its neighbours exist.
    lines.forEach((s,j)=>{
      for (const line of segments(weeks.map(w=>value(w.rows[j])))) {
        if (line.length===1) graph.append(marker(line[0][0],j,4));
        else graph.append(svg('polyline',{points:line.map(([i,p])=>x(i)+','+y(p)).join(' '),fill:'none',
          stroke:colors[j],'stroke-width':width<500?2.4:2.9,'stroke-linejoin':'round',
          'stroke-linecap':'round','stroke-dasharray':j?'6 5':'none'}));
      }
    });
    const [a,b]=weeks[index].rows.map(value);
    const overlap=a!=null && b!=null && Math.abs(y(a)-y(b))<6;
    lines.forEach((s,j)=>{
      if (value(weeks[index].rows[j])!=null) graph.append(marker(index,j,j?5.5:overlap?8.5:6.5));
    });
    guide=svg('line',{y1:top,y2:bottom,stroke:'#738b9a','stroke-dasharray':'4 3',visibility:'hidden'});
    graph.append(guide);
  }

  function hideTip() {
    tip.hidden=true;
    guide?.setAttribute('visibility','hidden');
  }
  function select(i,notify=true) {
    hideTip();
    index=Math.min(weeks.length-1,Math.max(0,i));
    const selected=weeks[index];
    slider.value=index;
    tableLink.href='#week-'+selected.week;
    heading.textContent='Week '+selected.week;
    const spoken=[];
    prev.disabled=index===0;
    next.disabled=index===weeks.length-1;
    details.replaceChildren();
    lines.forEach((s,j)=>{
      const r=selected.rows[j];
      const {at,group}=atWeek[j];
      at.textContent=heading.textContent+' · '+label(r,s);
      const context=testContext(r,s,counts);
      group.querySelector('.test-context')?.remove();
      if (context.childNodes.length) group.append(context);
      const reading=value(r)==null?unavailable(r,s):
        num(r.positive)+' positive out of '+num(r.tests)+' tests, '+rate(r);
      spoken.push([s.label,r?.date,reading,s.edition.partial && r?.reported?'Provisional':''].filter(Boolean).join(', '));
      const record=el('div');
      record.append(seriesName(s));
      if (!r) record.append(el('p',unavailable(r,s)+'.'));
      else {
        const link=el('a',s.edition.partial?'PHAC rolling CSV (may change)':'PHAC CSV · '+s.edition.released);
        link.href=s.edition.source;
        const date=el('p',heading.textContent+' ending '+r.date);
        if (s.edition.partial && r.reported) date.append(el('span','Provisional','provisional'));
        record.append(date,el('b',label(r,s)));
        if (value(r)!=null) {
          const explanation=counts?' positive out of '+num(r.tests)+' tests · '+rate(r):
            ' · '+num(r.positive)+' detections / '+num(r.tests)+' tests';
          record.append(el('span',explanation));
        } else if (r.tests>0) {
          record.append(el('span',' · '+num(r.tests)+' tested, positive count missing'));
        } else if (r.positive!=null && r.tests==null) {
          record.append(el('span',' · '+num(r.positive)+' positive, test total missing'));
        }
        record.append(link,el('small','Find '+s.area+' in ReportingLaboratory on this date. Use pos_'+s.virus+' and test_'+s.virus+'.'));
      }
      details.append(record);
    });
    slider.setAttribute('aria-valuetext',heading.textContent+' · '+spoken.join(' / '));
    draw();
    if (notify) changed(selected.week);
  }

  // Hover is a transient reading. Only an explicit selection updates the URL,
  // table and linked panels, so moving the pointer never replaces a chosen week.
  const hit=e=>Math.max(0,Math.min(weeks.length-1,Math.round(
    (e.clientX-graph.getBoundingClientRect().left-left)/(width-left-right)*(weeks.length-1))));
  slider.oninput=()=>select(Number(slider.value));
  graph.onclick=e=>select(hit(e));
  graph.onpointermove=e=>{
    if (e.pointerType==='touch' || !guide) return;
    const i=hit(e);
    if (!tip.hidden && tip.dataset.index===String(i)) return;
    const point=weeks[i];
    tip.dataset.index=i;
    tip.replaceChildren(el('strong','Week '+point.week+' · '+unit+(mode==='area'?'':' · '+lines[0].area)));
    point.rows.forEach((row,j)=>{
      const s=lines[j],line=el('div',null,'tip-reading');
      line.append(el('span',short(s)+(row?' · '+row.date:'')),el('b',label(row,s)));
      tip.append(line);
      const context=testContext(row,s,counts);
      if (context.childNodes.length) tip.append(context);
    });
    tip.hidden=false;
    tip.style.left=Math.max(0,Math.min(width-tip.offsetWidth,
      x(i)<width/2?x(i)+12:x(i)-12-tip.offsetWidth))+'px';
    guide.setAttribute('x1',x(i));
    guide.setAttribute('x2',x(i));
    guide.setAttribute('visibility','visible');
  };
  graph.onpointerleave=hideTip;
  graph.onpointercancel=hideTip;
  const note=el('small',lines[0].through?
    'Select a week on the chart or use the slider. Highs cover weeks 35 through '+lines[0].through+'.':
    'Select a week on the chart or use the slider. Seasons run from week 35 to 34. Gaps indicate unavailable data.');
  box.append(legend,canvas,slider,controls,note,details,tableLink);
  const observer=new ResizeObserver(()=>{hideTip();draw();});
  observer.observe(graph);
  select(index,false);
  return {box,disconnect:()=>observer.disconnect(),get selected(){return weeks[index].week;},inspect(week,scroll=true){
    const i=position(week);
    if (i<0) return;
    select(i);
    if (!scroll) return;
    slider.focus({preventScroll:true});
    graph.scrollIntoView({block:'start'});
  }};
}
