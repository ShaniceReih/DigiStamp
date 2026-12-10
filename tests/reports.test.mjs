import test from 'node:test'
import assert from 'node:assert/strict'
import { csvCell,csvReport,monthRange,manilaToday,bucketVisits,percentageChange } from '../src/lib/reports.ts'
import { entitled,subscriptionStatus } from '../src/lib/subscriptions.ts'

test('CSV escapes multiline and quoted fields and neutralizes spreadsheet formulas including whitespace prefixes',()=>{
 assert.equal(csvCell('Cafe, "one"\nsecond line'),'"Cafe, ""one""\nsecond line"')
 for(const value of ['=HYPERLINK("https://example.test")','  +CMD','-5+SUM(1,2)','@SUM(1,2)','\t=1','\r=1','\n=1'])assert.ok(csvCell(value).startsWith('"\''))
 assert.equal(csvCell(-5),'"-5"')
 const csv=csvReport([{branch:'Main, campus',visits:2}],{})
 assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.endsWith('\r\n'))
 assert.match(csvReport([],{generated_at:'2026-12-10',report_start:'2026-12-01'}),/record_count/)
})
test('Manila dates, leap months, daily/weekly/monthly bucketing and zero baselines remain consistent',()=>{
 assert.equal(manilaToday(new Date('2026-12-09T16:00:00Z')),'2026-12-10')
 assert.deepEqual(monthRange('2024-02','2026-12-10'),{start:'2024-02-01',end:'2024-02-29'})
 assert.deepEqual(monthRange('2026-12','2026-12-10'),{start:'2026-12-01',end:'2026-12-10'})
 const rows=[{date:'2026-12-07',visits:2,first_visits:1,returning_visits:1},{date:'2026-12-08',visits:3,first_visits:1,returning_visits:2}]
 assert.equal(bucketVisits(rows,'week')[0].visits,5)
 assert.equal(bucketVisits(rows,'month')[0].returning_visits,3)
 assert.equal(percentageChange(4,0),null)
 assert.equal(percentageChange(null,2),null)
 assert.equal(percentageChange(3,2),50)
})
test('membership expiry closes writes while configured grace permits reads; plan names do not grant access',()=>{
 const now=Date.parse('2026-12-10T00:00:00Z')
 const sub={status:'active',starts_at:'2026-11-01T00:00:00Z',ends_at:'2026-12-10T00:00:00Z',grace_until:'2026-12-12T00:00:00Z',features:['analytics_basic'],plan:{name:'Digi Gold'}}
 assert.equal(entitled(sub,'analytics_basic',false,now),true)
 assert.equal(entitled(sub,'analytics_basic',true,now),false)
 assert.equal(entitled(sub,'mini_games',false,now),false)
 assert.equal(entitled({...sub,status:'cancelled'},'analytics_basic',false,now),false)
 assert.equal(entitled(sub,'analytics_basic',false,Date.parse(sub.grace_until)),false)
 assert.equal(subscriptionStatus(sub,now).state,'grace')
 assert.equal(subscriptionStatus(sub,Date.parse(sub.grace_until)).label,'Expired')
 assert.equal(subscriptionStatus({...sub,status:'cancelled',ends_at:'2027-01-01T00:00:00Z'},now).label,'Cancelled')
 assert.equal(subscriptionStatus(null,now).state,'unassigned')
 assert.equal(subscriptionStatus({...sub,starts_at:'invalid'},now).state,'unknown')
 assert.equal(entitled({...sub,starts_at:'invalid'},'analytics_basic',false,now),false)
})
