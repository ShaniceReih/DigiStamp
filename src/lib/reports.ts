export type VisitBucket={date:string;visits:number;first_visits:number;returning_visits:number}
export function manilaToday(now=new Date()) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now)
  return ['year','month','day'].map(type=>parts.find(part=>part.type===type)!.value).join('-')
}
export function monthRange(month:string,today=manilaToday()) {
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new Error('Choose a valid month')
  const [year,index]=month.split('-').map(Number)
  const end=new Date(Date.UTC(year,index,0)).toISOString().slice(0,10)
  return {start:month+'-01',end:end>today?today:end}
}
export function percentageChange(value:number|null,previous:number|null) {
  return value===null||previous===null||previous===0?null:Math.round((value-previous)/previous*1000)/10
}
export function bucketVisits(rows:VisitBucket[],unit:'day'|'week'|'month') {
  const groups=new Map<string,VisitBucket>()
  for(const row of rows) {
    let key=row.date
    if(unit==='month')key=key.slice(0,7)
    if(unit==='week') {const date=new Date(key+'T00:00:00Z');date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);key=date.toISOString().slice(0,10)}
    const group=groups.get(key)??{date:key,visits:0,first_visits:0,returning_visits:0}
    for(const field of ['visits','first_visits','returning_visits'] as const)group[field]+=Number(row[field])
    groups.set(key,group)
  }
  return [...groups.values()]
}
export function csvCell(value:unknown) {
  let text=value===null||value===undefined?'':typeof value==='object'?JSON.stringify(value):String(value)
  if(typeof value==='string'&&(/^[\s]*[=+\-@]/.test(text)||/^[\t\r\n]/.test(text)))text="'"+text
  return '"'+text.replaceAll('"','""')+'"'
}
export function csvReport(rows:Record<string,unknown>[],metadata:Record<string,unknown>) {
  const records=rows.length?rows:[{...metadata,record_count:0}]
  const columns=[...new Set(records.flatMap(row=>Object.keys(row)))]
  return '\uFEFF'+[columns.map(csvCell).join(','),...records.map(row=>columns.map(column=>csvCell(row[column])).join(','))].join('\r\n')+'\r\n'
}
export function downloadReport(report:{rows:Record<string,unknown>[];generated_at:string;start:string;end:string;report:string;timezone:string}) {
  const rows=report.rows.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>{
    if(typeof value==='string'&&/^\d{4}-\d\d-\d\dT/.test(value)&&Number.isFinite(Date.parse(value))) {
      const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value))
      const part=(type:string)=>parts.find(item=>item.type===type)?.value
      value=part('year')+'-'+part('month')+'-'+part('day')+'T'+part('hour')+':'+part('minute')+':'+part('second')+'+08:00'
    }
    return [key,value]
  })))
  const csv=csvReport(rows,{generated_at:report.generated_at,report_start:report.start,report_end:report.end,timezone:report.timezone})
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
  const link=document.createElement('a');link.href=url;link.download='digistamp_'+report.report+'_'+report.start+'_to_'+report.end+'.csv'
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export function displayDate(value:string) {return new Intl.DateTimeFormat('en-PH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'}).format(new Date(value))}
