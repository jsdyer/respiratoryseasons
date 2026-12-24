export const number=n=>n==null?'—':n.toLocaleString('en-CA')
export const key=e=>e.year+'-'+e.captured
export function bounds(entry,index) {
 const time=Date.parse(entry.start)+index*7*86400000
 const stamp=offset=>new Date(time+offset*86400000).toISOString().slice(0,10)
 return [stamp(0),stamp(6)]
}
export function compare(a,b,area,first,last) {
 const spans=[a,b].map(edition=>{
   const counts=edition.curves[area].slice(first-1,last)
   const peak=Math.max(0,...counts)
   const total=counts.reduce((sum,n)=>sum+n,0)
   return {year:edition.year,start:bounds(edition,first-1)[0],end:bounds(edition,last-1)[1],total,counts,
      peak,week:peak?counts.indexOf(peak)+first:null}
 })
 return {spans,diff:spans[0].total-spans[1].total}
}
export function csv(a,b,area,first,last){
 const rows=['capture_utc,phac_updated,year,area,week,start,end,combined_rash_onset_cases']
 for(const e of [a,b])for(let week=first;week<=last;week++){
   rows.push([e.captured,e.updated,e.year,'"'+area.replaceAll('"','""')+'"',week,...bounds(e,week-1),e.curves[area][week-1]].join(','))
 }
 return rows.join('\r\n')
}
