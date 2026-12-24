import {key,bounds,compare,number,csv} from './model.mjs'
const $=id=>document.getElementById(id)
function make(tag,text,cls){
 const el=document.createElement(tag)
 if(text!==undefined)el.textContent=text
 if(cls)el.className=cls
 return el
}
const query=new URLSearchParams(location.hash.slice(1))
let book,editions,config,a,b,area,start,end
const stamp=s=>s.replace('T',' ').replace('Z','')
function link(){
 const params=new URLSearchParams()
 for(const k of ['area','first','second','start','end','inspect'])params.set(k,$(k).value)
 history.replaceState(null,'','#'+params)
}
function set(id,list,selected,format=x=>x){
 $(id).replaceChildren(...list.map(v=>new Option(format(v),v)))
 if(list.map(String).includes(String(selected)))$(id).value=selected
}
function choose(init=false){
 a=editions.find(e=>key(e)===$('first').value)
 b=editions.find(e=>key(e)===$('second').value)
 const common=Math.min(a.weeks,b.weeks)
 const list=Array.from({length:common},(_,i)=>i+1)
 set('area',['Canada',...Object.keys(a.curves).filter(k=>k!=='Canada'&&b.curves[k]).sort()],init?query.get('area')||config.area:$('area').value)
 set('start',list,init?query.get('start')||config.firstWeek:config.firstWeek)
 set('end',list.slice().reverse(),init?query.get('end'):common)
 if(init)$('inspect').max=common
 if(init)$('inspect').value=Number(query.get('inspect'))||common
 draw()
}
function card(title,value,note){
 const el=make('div')
 el.append(make('b',title),make('strong',value),make('span',note))
 return el
}
function inspect(){
 const i=Number($('inspect').value)-1
 for(const el of $('plot').querySelectorAll('button'))el.setAttribute('aria-pressed',Number(el.dataset.i)===i)
 const phrase=[a,b].map(e=>bounds(e,i).join(' to ')+' · '+e.curves[area][i])
 $('focus').textContent='Week '+(i+1)+' · '+phrase.join(' cases   /   ')+' cases'
 $('inspect').setAttribute('aria-valuetext',$('focus').textContent)
 $('prev').disabled=i+1===start;$('next').disabled=i+1===end
}
function graph(spans){
 const peak=Math.max(1,...spans.map(s=>s.peak))
 const columns=[]
 for(let i=start-1;i<end;i++){
   const el=make('button')
   el.tabIndex=-1;el.dataset.i=i
   el.title='Week '+(i+1)+' · '+[a,b].map(e=>e.year+' · '+e.curves[area][i]).join(' / ')
   el.setAttribute('aria-label',el.title)
   for(const e of [a,b]){
     const piece=make('i')
     piece.style.height=100*e.curves[area][i]/peak+'%'
     el.append(piece)
   }
   if((i-start+1)%Math.ceil((end-start+1)/6)===0)el.append(make('small','W'+(i+1)))
   el.onclick=()=>{$('inspect').value=i+1;inspect();link()}
   columns.push(el)
 }
 const marks=make('div',undefined,'marks')
 marks.append(make('span',peak),make('span',0))
 $('plot').replaceChildren(marks,...columns)
 $('inspect').max=end;$('inspect').min=start
 inspect()
}
function annual(){
 const values=a.annual[a.year]
 $('note').textContent='First report · '+a.year+' through week '+a.weeks+' ending '+a.end
 $('totals').replaceChildren(card('Confirmed',number(values.confirmed),'Canada'),card('Probable',number(values.probable),'Canada'))
 $('visitors').textContent='National total '+number(values.confirmed+values.probable)+' · '+number(a.visitors)+' international visitor cases outside the weekly totals.'
 $('annualRows').replaceChildren(...Object.keys(a.annual).sort().reverse().map(year=>{
   const row=make('tr')
   row.append(make('th',year+(year===String(a.year)?' · W'+a.weeks:'')),make('td',number(a.annual[year].confirmed)),make('td',number(a.annual[year].probable)))
   return row
 }))
}
function draw(){
 area=$('area').value;start=Number($('start').value);end=Number($('end').value)
 const {spans,diff}=compare(a,b,area,start,end)
 $('title').textContent=area+' · weeks '+start+'–'+end
 $('stats').replaceChildren(...spans.map((r,i)=>card(r.year+' · report '+(i+1),number(r.total),r.week?'High of '+r.peak+' in week '+r.week:'No cases in selected weeks')),
  card(a.year===b.year?'Revision':'Difference',(diff>0?'+':'')+number(diff),'First report minus second'))
 graph(spans)
 $('coverage').textContent='Report 1 covers '+a.weeks+' weeks, report 2 covers '+b.weeks+'. Canada’s weekly bars sum the 13 provinces and territories. International visitors are excluded.'
 $('across').textContent='Weeks '+start+'–'+end+' · report 1 and report 2. Choose an area to update the chart.'
 $('areas').replaceChildren(...[...$('area').options].map(o=>{
   const el=make('button')
   const {spans}=compare(a,b,o.value,start,end)
   el.append(make('span',o.value),...spans.map(r=>make('b',number(r.total))))
   el.setAttribute('aria-pressed',o.value===area)
   el.onclick=()=>{$('area').value=o.value;draw();$('title').scrollIntoView({block:'center'})}
   return el
 }))
 annual()
 $('checked').textContent='Last check '+stamp(book.checked_at)+' UTC. Saved reports · '+[a,b].map(e=>e.year+' on '+stamp(e.captured)+' UTC').join(' / ')
 link()
}
try{
 const get=async url=>{const response=await fetch(url);if(!response.ok)throw Error(url);return response.json()}
 ;[book,config]=await Promise.all([get('../data/measles.json'),get('./config.json')])
 editions=book.editions.slice().reverse().sort((x,y)=>y.year-x.year)
 const versions=editions.map(e=>key(e))
 const label=v=>{
   const e=editions.find(x=>key(x)===v)
   const repeated=editions.filter(r=>r.updated===e.updated&&r.year===e.year).length>1
   return e.year+' · '+e.updated+(repeated?' · '+stamp(e.captured):'')
 }
 set('first',versions,query.get('first'),label)
 const other=editions.find(e=>e.year!==editions[0].year)
 set('second',versions,query.get('second')||key(other),label)
 for(const id of ['first','second'])$(id).onchange=()=>choose()
 $('area').onchange=draw
 for(const id of ['start','end'])$(id).onchange=()=>{
   if(Number($('start').value)>Number($('end').value))$(id==='start'?'end':'start').value=$(id).value
   draw()
 }
 $('latest').onclick=()=>choose()
 $('inspect').oninput=inspect;$('inspect').onchange=link
 for(const id of ['next','prev'])$(id).onclick=()=>{$('inspect').value=Number($('inspect').value)+(id==='next'?1:-1);inspect();link()}
 $('link').onclick=async()=>{
  try{link();await navigator.clipboard.writeText(location.href);$('link').textContent='Copied'}
  catch{$('link').textContent='Copy address bar'}
  setTimeout(()=>$('link').textContent='Copy link',2000)
 }
 $('save').onclick=()=>{
  const tag=make('a')
  tag.href=URL.createObjectURL(new Blob([csv(a,b,area,start,end)],{type:'text/csv;charset=utf-8'}))
  tag.download='measles-'+a.year+'-vs-'+b.year+'.csv';tag.click();setTimeout(()=>URL.revokeObjectURL(tag.href),1000)
 }
 choose(true);$('loading').hidden=true;$('app').hidden=false
}catch(error){$('loading').textContent='Could not open the archived reports. Reload or use the PHAC links below.';console.error(error)}
