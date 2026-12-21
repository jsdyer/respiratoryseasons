import {el} from './chart.mjs?v=6';

const weekBefore = date => new Date(Date.parse(date)-7*86400000).toISOString().slice(0,10);
const format = (x,unit='') => !Number.isFinite(x) ? 'Unavailable' :
  (x>0 && x<0.005 ? '<0.01' : x.toFixed(2))+unit;
const delta = (a,b) => Number.isFinite(a) && Number.isFinite(b) ? a-b : null;
function change(d,unit) {
  if (d===null) return 'No week-to-week comparison';
  if (d===0) return 'Unchanged';
  return (d>0?'Up ':'Down ')+format(Math.abs(d))+' '+unit;
}

// PHAC's national laboratory weeks end on Saturdays. A week number alone repeats every year.
export function readings(hospital,first,week) {
  if (first.area!=='Canada') return null;
  const focus=first.rows.find(r=>r.week===week);
  if (!focus) return null;
  const names=first.virus==='flu'?['Influenza A','Influenza B']:[first.virusName];
  const lab=new Map(first.rows.map(r=>[r.date,r]));
  const rows=[];
  for (let date=focus.date; rows.length<6 && lab.has(date); date=weekBefore(date)) {
    rows.push({date,lab:lab.get(date),rates:names.map(name=>hospital.weeks[date]?.[name]??null)});
  }
  const changes=[delta(focus.percent,rows[1]?.lab.percent),
    ...rows[0].rates.map((x,i)=>delta(x,rows[1]?.rates[i]))];
  let summary='There are gaps in these two weeks. We can’t compare the trends.';
  if (changes.every(Number.isFinite)) {
    if (changes.every(d=>d>0)) summary='All measures rose from the previous week.';
    else if (changes.every(d=>d<0)) summary='All measures fell from the previous week.';
    else if (changes.every(d=>d===0)) summary='All measures held steady.';
    else summary='The measures moved differently this week.';
  }
  return {names,rows,changes,summary};
}

// Keep the selected week visible even when the hospital report trails the lab file.
// A labelled action lets the reader move both panels to the same earlier week.
export function earlierMatch(hospital,first,date) {
  for (let i=first.rows.length-1;i>=0;i--) {
    const row=first.rows[i];
    if (row.date>=date || row.date>hospital.through) continue;
    const match=readings(hospital,first,row.week);
    if (match?.changes.every(Number.isFinite)) return row;
  }
  return null;
}

const count = n=>n==null?'—':n.toLocaleString('en-CA');
const counts = row=>!row.reported?'No report':row.tests===0?'No tests':
  count(row.positive)+' positive out of '+count(row.tests)+' tests';
const link=(label,url)=>{const a=el('a',label);a.href=url;return a;};

function recentWeeks(data,first,names,rows) {
  const h=data.hospital;
  const details=el('details');
  const table=el('table');
  table.append(el('caption','Week ending · Canada · '+first.virusName+' · all ages'));
  const tr=table.createTHead().insertRow();
  const labels=['Date','Positive / tested','% positive',...names.map(name=>name+' per 1,000 admissions')];
  for (const name of labels) {
    const th=el('th',name); th.scope='col'; tr.append(th);
  }
  const body=table.createTBody();
  for (const row of rows) {
    const tr=body.insertRow();
    const th=el('th',row.date);th.scope='row';tr.append(th);
    const lab=row.lab;
    const pair=lab.reported?count(lab.positive)+' / '+count(lab.tests):'No report';
    [pair,format(lab.percent,'%'),...row.rates.map(rate=>format(rate))].forEach((value,i)=>{
      const cell=tr.insertCell();
      const label=el('span',labels[i+1]);
      label.setAttribute('aria-hidden','true');
      cell.append(label,value);
    });
  }
  const lag=(Date.parse(h.released)-Date.parse(h.through))/86400000;
  const sources=el('p');
  sources.append(link('PHAC laboratory report',first.edition.report||first.edition.source),' · ',link('Lab data (CSV)',first.edition.source),
    ' · '+(first.edition.released?'Released '+first.edition.released:'Rolling file, release date unavailable')+
    ' · Checked '+data.checked_at.slice(0,10)+'. Weekly lab participation counts are unavailable.');
  const hospitalSource=el('p');
  hospitalSource.append(link('PHAC hospital surveillance, Figure 1',h.page),' · ',
    link('Hospital data (JSON)',h.url),
    ' · '+h.sites[names[0]]+' hospitals in this reporting group. The number submitting each week can vary. The latest week ended '+h.through+
    '. PHAC released the figures on '+h.released+' ('+lag+' days later). Checked '+h.checked.slice(0,10)+'.');
  details.append(el('summary','Recent weeks, coverage and sources'),table,sources,hospitalSource);
  return details;
}

export function hospitalPanel(data,first,plot,comparisonURL) {
  const panel=el('section',null,'hospital-panel');
  panel.id='hospital';
  panel.setAttribute('aria-labelledby','hospital-title');
  const h=data.hospital;
  const title=el('h3','Lab and hospital trends');
  title.id='hospital-title';
  title.tabIndex=-1;
  const back=el('button','Change week on the chart');
  back.type='button';
  back.onclick=()=>{ plot.box.scrollIntoView();plot.box.querySelector('input[type=range]')?.focus({preventScroll:true}); };
  function show(week) {
    const open=panel.querySelector('details')?.open;
    panel.replaceChildren(title);
    if (!h) {
      panel.append(el('p','Hospital data are unavailable in this saved edition.'));
      return;
    }
    if (first.virus!=='flu' && !Object.hasOwn(h.sites,first.virusName)) {
      panel.append(el('p','The saved hospital report has no separate series for '+first.virusName+'.'),
        link('PHAC hospital surveillance, Figure 1',h.page));
      return;
    }
    const focus=first.rows.find(row=>row.week===week);
    if (!focus) {
      panel.append(el('p','Choose a week covered by the first season on the chart.'),back);
      return;
    }
    if (first.area!=='Canada') {
      const url=comparisonURL(week);
      url.searchParams.set('area','Canada');
      if(url.searchParams.get('mode')==='area') url.searchParams.set('otherArea',first.area);
      url.hash='hospital';
      panel.append(el('p','The hospital network reports a national rate. Separate rates for '+first.area+' are unavailable here.'),
        link('See '+first.virusName+' in Canada for the week ending '+focus.date+' →',url));
      return;
    }
    const {names,rows,changes,summary}=readings(h,first,week);
    const {date,lab,rates}=rows[0];
    const info=el('p','Canada · '+first.virusName+' · Week ending '+date+(first.edition.partial?' · Provisional lab data':''),'evidence-info');
    panel.append(info);
    if (h.stale) panel.append(el('p','The latest hospital check failed. Showing the last verified report.','report-gap'));
    if (changes.every(Number.isFinite)) {
      panel.append(el('p',summary,'signal-summary'));
    } else {
      const note=el('div',null,'report-gap');
      note.append(el('span',date>h.through?'Hospital figures are available through '+h.through+'. PHAC has yet to report this week’s rate.':
        'Comparing directions requires two consecutive weeks of data for each measure.'));
      const match=earlierMatch(h,first,date);
      if (match) {
        const button=el('button','Compare both for '+match.date);
        button.id='hospital-match';
        button.type='button';
        button.onclick=()=>{
          plot.inspect(match.week,false);
          title.focus({preventScroll:true});
          panel.scrollIntoView({block:'start'});
        };
        note.append(button);
      }
      panel.append(note);
    }
    const group=el('div',null,'hospital-cards');
    function card(name,value,unit,movement) {
      const box=el('div');
      box.append(el('strong',name),el('b',value),el('small',unit),el('span',movement));
      group.append(box);
    }
    card('Lab positivity · '+first.virusName,format(lab.percent,'%'),counts(lab),
      change(changes[0],'percentage points'));
    names.forEach((name,i)=>card('Hospital patients · '+name,format(rates[i]),
      'Patients per 1,000 admissions',change(changes[i+1],'per 1,000')));
    panel.append(group);
    panel.append(el('p','Compare how the rates changed since last week. Labs count specimens, so the same person can appear more than once. Hospital rates include patients who acquired the virus in hospital.','evidence-note'));
    const details=recentWeeks(data,first,names,rows);
    details.open=!!open;
    panel.append(details,back);
  }
  show(plot.selected);
  return {panel,show};
}
