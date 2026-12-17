import {el} from './chart.mjs?v=3';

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

export function hospitalPanel(data,first,plot,comparisonURL) {
  const panel=el('section',null,'region-panel hospital-panel');
  panel.id='hospital';
  const h=data.hospital;
  const title=el('h3','Are lab tests and hospital reports moving together?');
  const link=(label,url)=>{const a=el('a',label);a.href=url;return a;};
  function show(week) {
    const open=panel.querySelector('details')?.open;
    panel.replaceChildren(title);
    if (!h) {
      panel.append(el('p','Hospital data are unavailable in this saved edition.'));
      return;
    }
    if (first.area!=='Canada') {
      const url=comparisonURL(week);
      url.searchParams.set('area','Canada');
      url.hash='hospital';
      panel.append(el('p','The hospital series covers a national network. It can’t tell us what happened in '+first.area+'.'),
        link('Compare '+first.virusName+' across Canada for week '+week+' →',url));
      return;
    }
    const readingsAtWeek=readings(h,first,week);
    if (!readingsAtWeek) {
      panel.append(el('p','Choose a week covered by the first season on the chart.'));
      return;
    }
    const {names,rows,changes,summary}=readingsAtWeek;
    const {date,lab,rates}=rows[0];
    const back=el('button','Change week on the chart');
    back.type='button';
    back.onclick=()=>{ plot.box.scrollIntoView();plot.box.querySelector('input[type=range]')?.focus({preventScroll:true}); };
    panel.append(el('p','Canada · '+first.virusName+' · Week ending '+date+(first.edition.partial?' · Provisional lab data':'')),
      el('strong',summary));
    const group=el('div',null,'hospital-cards');
    function card(name,value,unit,movement) {
      const box=el('div');
      box.append(el('strong',name),el('b',value),el('small',unit),el('span',movement));
      group.append(box);
    }
    card('Lab tests · '+first.virusName,format(lab.percent,'%'),
      lab.percent==null?'No usable test total':lab.positive.toLocaleString('en-CA')+' positive out of '+lab.tests.toLocaleString('en-CA')+' tests',
      change(changes[0],'percentage points'));
    names.forEach((name,i)=>card('Hospital patients · '+name,format(rates[i]),
      'with '+name+' per 1,000 admissions',change(changes[i+1],'per 1,000')));
    panel.append(group);
    if (h.stale) panel.append(el('p','The latest hospital check failed. Showing the last verified report.'));
    if (date>h.through) panel.append(el('p','Hospital figures are available through '+h.through+'. A blank week does not mean zero patients.'));
    panel.append(el('p','A person can be tested more than once. Hospitals count patients with the virus, including infections acquired in hospital. Compare the directions, not the sizes of the numbers. Neither measure gives your personal risk.'));
    const details=el('details');
    details.open=!!open;
    const table=el('table');
    table.append(el('caption','Canada · '+first.virusName+' · all ages'));
    const tr=table.createTHead().insertRow();
    for (const text of ['Week ending','Positive tests',...names.map(name=>name+' per 1,000 admissions')]) {
      const th=el('th',text); th.scope='col'; tr.append(th);
    }
    const body=table.createTBody();
    for (const row of rows) {
      const tr=body.insertRow();
      const th=el('th',row.date);th.scope='row';tr.append(th);
      tr.insertCell().textContent=format(row.lab.percent,'%');
      row.rates.forEach(rate=>tr.insertCell().textContent=format(rate));
    }
    const wrap=el('div',null,'weeks');
    wrap.tabIndex=0;wrap.append(table);
    const lag=(Date.parse(h.released)-Date.parse(h.through))/86400000;
    const sources=el('p');
    sources.append(link('PHAC laboratory report',first.edition.report||first.edition.source),
      ' · '+(first.edition.released?'Edition released '+first.edition.released:'No release date supplied for the rolling file')+
      ' · Checked '+data.checked_at.slice(0,10)+'. Weekly lab participation counts are unavailable.');
    const hospitalSource=el('p');
    hospitalSource.append(link('PHAC hospital surveillance, Figure 1',h.page),
      ' · '+h.sites[names[0]]+' hospitals in this reporting group. The number submitting each week can vary. Latest week ended '+h.through+
      ', released '+h.released+' ('+lag+' days later). Checked '+h.checked.slice(0,10)+'.');
    details.append(el('summary','Recent weeks, coverage and sources'),wrap,sources,hospitalSource);
    panel.append(details,back);
  }
  show(plot.selected);
  return {panel,show};
}
