import { useEffect,useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from './lib/supabase'
import { errorText } from './lib/loyalty'
import { bucketVisits,displayDate,downloadReport,manilaToday,monthRange,percentageChange } from './lib/reports'
import type { VisitBucket } from './lib/reports'
import { entitled,subscriptionStatus } from './lib/subscriptions'
import type { Branch,Subscription } from './lib/subscriptions'

type Campaign={id:string;title:string;is_active:boolean;participants:number;stamps:number;goals_reached:number;completion_rate:number|null;recorded_redemptions:number}
type Metrics={active_customers:number;new_customers:number;returning_customers:number;verified_visits:number;stamps_issued:number;purchase_stamps:number;unattributed_visits:number;repeat_customers:number;repeat_rate:number|null;average_visits?:number|null;average_gap_days?:number|null;frequent_customers?:number;feedback_count:number;feedback_average:number|null;series:VisitBucket[];frequency?:{visits:string;customers:number}[];inactivity?:{days:number;customers:number}[];inactive_customers?:{customer:string;last_visit:string;visits:number}[];campaigns?:Campaign[];game_spins?:number;promotions_issued?:number;promotions_claimed?:number}
type Analytics={start:string;end:string;previous_start:string;previous_end:string;lifetime_customers:number;current:Metrics;previous:Metrics;branches:{id:string;branch:string;metrics:Metrics}[]|null;games:{id:string;title:string;spins:number;customers:number;rewards_issued:number;rewards_claimed:number}[]|null;generated_at:string}
const number=(value:number|null|undefined)=>value===null||value===undefined?'—':new Intl.NumberFormat('en-PH',{maximumFractionDigits:2}).format(value)
const exportsList=[['monthly','Monthly analytics'],['visits','Verified visit history'],['new_returning','New & returning visits'],['repeat','Repeat customers'],['frequency','Visit frequency'],['campaigns','Loyalty campaigns'],['stamps','Stamp activity'],['inactivity','Customer inactivity'],['branches','Branch performance'],['feedback','Feedback summary'],['games','Mini-game campaigns']]
export default function AnalyticsPanel({shopId,subscription,branches,onUpgrade}:{shopId:string;subscription:Subscription|null;branches:Branch[];onUpgrade:()=>void}) {
  const [draft,setDraft]=useState(()=>({...monthRange(manilaToday().slice(0,7)),branch:'',frequent:4,inactive:30}))
  const [filters,setFilters]=useState(draft)
  const [data,setData]=useState<Analytics|null>(null)
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(true)
  const [attempt,setAttempt]=useState(0)
  const [unit,setUnit]=useState<'day'|'week'|'month'>('day')
  const [mode,setMode]=useState<'overview'|'monthly'>('overview')
  const [exportKind,setExportKind]=useState('monthly')
  const [exporting,setExporting]=useState(false)
  const [exportMessage,setExportMessage]=useState('')
  const allowed=entitled(subscription,'analytics_basic')
  const membershipState=subscriptionStatus(subscription)
  useEffect(()=>{
    if(!allowed)return
    let active=true
    async function load() {
      setLoading(true);setError('');setData(null)
      const {data,error}=await supabase.rpc('merchant_analytics',{p_shop_id:shopId,p_start:filters.start,p_end:filters.end,p_branch_id:filters.branch||null,p_frequent:filters.frequent,p_inactive:filters.inactive})
      if(active){if(error)setError(error.message);else setData(data as Analytics);setLoading(false)}
    }
    void load().catch(error=>{if(active){setError(errorText(error));setLoading(false)}})
    return ()=>{active=false}
  },[shopId,filters,attempt,allowed])
  async function exportCsv() {
    setExporting(true);setExportMessage('')
    try {
      const {data,error}=await supabase.rpc('merchant_export',{p_shop_id:shopId,p_start:filters.start,p_end:filters.end,p_branch_id:filters.branch||null,p_report:exportKind,p_frequent:filters.frequent,p_inactive:filters.inactive})
      if(error)throw error
      downloadReport(data);setExportMessage(data.rows.length+' row(s) exported. Dates use Manila time.')
    } catch(error){setExportMessage(errorText(error))} finally {setExporting(false)}
  }
  function apply(event:FormEvent){event.preventDefault();setFilters({...draft});setExportMessage('')}
  if(!allowed&&membershipState.state!=='active')return <section><h2>Customer analytics</h2><p className="status-message">{membershipState.description}</p>{membershipState.state==='expired'&&subscription?.ends_at&&<p className="wallet-note">Access ended {displayDate(subscription.ends_at)}.</p>}<button type="button" className="wallet-refresh" onClick={onUpgrade}>Review subscription</button></section>
  if(!allowed)return <FeatureNotice title="Customer analytics" plan="Digi Basic or higher" onUpgrade={onUpgrade} />
  const current=data?.current
  const previous=data?.previous
  return <section className="analytics-panel"><div className="section-heading"><div><h2>{mode==='monthly'?'Monthly performance report':'Customer analytics'}</h2><p className="subtitle">Verified purchases show who comes back.</p></div><button className="wallet-refresh" type="button" disabled={loading} onClick={()=>setAttempt(value=>value+1)}>Refresh</button></div>
    {membershipState.state==='grace'&&<p className="status-message">{membershipState.description}{subscription?.grace_until?' Report access continues until '+displayDate(subscription.grace_until)+'.':''}</p>}
    <div className="view-switch"><button type="button" aria-pressed={mode==='overview'} onClick={()=>setMode('overview')}>Overview</button><button type="button" aria-pressed={mode==='monthly'} onClick={()=>setMode('monthly')}>Monthly report</button></div>
    <details className="report-filter-disclosure"><summary>Reporting period: {filters.start} – {filters.end} · change filters</summary><form className="report-filters" onSubmit={apply}><label>Reporting month<input type="month" max={manilaToday().slice(0,7)} value={draft.start.slice(0,7)} onChange={event=>{if(event.target.value)setDraft({...draft,...monthRange(event.target.value)})}} /></label><label>From<input type="date" required max={manilaToday()} value={draft.start} onChange={event=>setDraft({...draft,start:event.target.value})} /></label><label>Through<input type="date" required min={draft.start} max={manilaToday()} value={draft.end} onChange={event=>setDraft({...draft,end:event.target.value})} /></label>
      {entitled(subscription,'analytics_branches')&&<label>Branch<select value={draft.branch} onChange={event=>setDraft({...draft,branch:event.target.value})}><option value="">All branches · unique customers</option>{branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>}
      {entitled(subscription,'analytics_frequency')&&<label>Frequent customer threshold<input type="number" min={2} max={100} value={draft.frequent} onChange={event=>setDraft({...draft,frequent:Number(event.target.value)})} /></label>}
      {entitled(subscription,'analytics_inactivity')&&<label>Inactive after<select value={draft.inactive} onChange={event=>setDraft({...draft,inactive:Number(event.target.value)})}>{[7,14,30,60].map(days=><option key={days} value={days}>{days} days</option>)}</select></label>}
      <button className="primary-button" type="submit" disabled={loading}>Apply filters</button>
    </form></details>
    {loading&&<p role="status">Calculating verified visits…</p>}{error&&<p role="alert" className="error">{error}</p>}
    {data&&current&&previous&&<><p className="report-context">{data.start} – {data.end} · Asia/Manila<br/>Compared with {data.previous_start} – {data.previous_end}.</p>
      <p>{number(data.lifetime_customers)} lifetime loyalty customers · {number(current.active_customers)} active in this period.</p>
      {current.verified_visits===0&&<p className="status-message">No verified purchases in this period. QR scans and promotional stamps do not count as visits.</p>}
      {current.unattributed_visits>0&&<p className="status-message">{current.unattributed_visits} historical visit(s) have no recoverable customer reference. Customer counts exclude those visits.</p>}<p className="wallet-note">{current.purchase_stamps} purchase stamp(s); digital stamp totals also include promotional extra stamps.</p><dl className="metric-grid">{([['active_customers','Active customers'],['new_customers','New customers'],['returning_customers','Returning customers'],['verified_visits','Verified visits'],['repeat_rate','Repeat customer rate'],['stamps_issued','Digital stamps issued']] as const).map(([key,label])=>{
        const delta=percentageChange(current[key],previous[key])
        return <div key={key}><dt>{label}</dt><dd>{number(current[key])}{key==='repeat_rate'&&current[key]!==null?'%':''}</dd><small>{delta===null?'No percentage baseline':(delta>0?'+':'')+delta+'% vs previous period'}</small></div>
      })}</dl>
      <section className="report-section"><div className="section-heading"><h3>Verified visits over time</h3><label>Group by<select value={unit} onChange={event=>setUnit(event.target.value as typeof unit)}><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select></label></div><VisitChart current={current.series} previous={previous.series} unit={unit} /><details><summary>View visit data</summary><div className="table-scroll" tabIndex={0} role="region" aria-label="Scrollable report data"><table><thead><tr><th>Date</th><th>Visits</th><th>First visits</th><th>Returning visits</th></tr></thead><tbody>{bucketVisits(current.series,unit).map(row=><tr key={row.date}><td>{row.date}</td><td>{row.visits}</td><td>{row.first_visits}</td><td>{row.returning_visits}</td></tr>)}</tbody></table></div></details></section>
      <section className="report-section"><h3>New and returning customers</h3><div className="customer-comparison" aria-label={`${current.new_customers} new and ${current.returning_customers} returning customers`}><span style={{width:(current.active_customers?current.new_customers/current.active_customers*100:0)+'%'}} /></div><p>{current.new_customers} first purchased in this period. {current.returning_customers} first purchased before it.</p><p className="wallet-note">{current.repeat_customers} customer(s) made at least two distinct verified visits in this period.</p></section>
      {current.frequency?<details className="report-section" open={mode==='monthly'}><summary>Visit frequency</summary><dl className="metric-grid compact-metrics"><div><dt>Visits per active customer</dt><dd>{number(current.average_visits)}</dd></div><div><dt>Days between visits</dt><dd>{number(current.average_gap_days)}</dd></div><div><dt>{filters.frequent}+ visits</dt><dd>{number(current.frequent_customers)}</dd></div></dl>{current.frequency.map(bin=><div className="distribution-row" key={bin.visits}><span>{bin.visits} visits</span><meter min={0} max={Math.max(current.active_customers,1)} value={bin.customers}>{bin.customers}</meter><strong>{bin.customers}</strong></div>)}<p className="wallet-note">Gaps use consecutive purchases within this period; single-visit customers have no gap.</p></details>:<FeatureNotice title="Visit frequency" plan="Digi Premium or Gold" onUpgrade={onUpgrade} />}
      {current.campaigns&&<details className="report-section" open={mode==='monthly'}><summary>Loyalty campaign performance</summary>{current.campaigns.length?<div className="table-scroll" tabIndex={0} role="region" aria-label="Scrollable report data"><table><thead><tr><th>Campaign</th><th>Customers</th><th>Stamps</th><th>Goals reached</th><th>Completion</th></tr></thead><tbody>{current.campaigns.map(campaign=><tr key={campaign.id}><td>{campaign.title}{!campaign.is_active?' · paused':''}</td><td>{campaign.participants}</td><td>{campaign.stamps}</td><td>{campaign.goals_reached}</td><td>{number(campaign.completion_rate)}{campaign.completion_rate!==null?'%':''}</td></tr>)}</tbody></table></div>:<p>No loyalty campaigns recorded.</p>}<p className="wallet-note">Campaign progress uses attributed purchases and the current reward target. Purchases without a campaign remain in visit totals. Redemption rates are unavailable until a verified redemption workflow is configured.</p></details>}
      {current.inactivity&&<details className="report-section" open={mode==='monthly'}><summary>Customer inactivity</summary><p className="wallet-note">As of {data.end}. These thresholds overlap; do not add them together.</p><dl className="metric-grid compact-metrics">{current.inactivity.map(bin=><div key={bin.days}><dt>No visit for {bin.days}+ days</dt><dd>{bin.customers}</dd></div>)}</dl>{current.inactive_customers?.length?<div className="table-scroll" tabIndex={0} role="region" aria-label="Scrollable report data"><table><thead><tr><th>Customer reference</th><th>Last verified visit</th><th>Lifetime visits</th></tr></thead><tbody>{current.inactive_customers.map(row=><tr key={row.customer}><td>{row.customer}</td><td>{displayDate(row.last_visit)}</td><td>{row.visits}</td></tr>)}</tbody></table></div>:<p>No customers meet your {filters.inactive}-day threshold.</p>}<p className="wallet-note">At most 100 inactive customers shown. References protect customer identity; no messages are sent.</p></details>}
      {data.branches&&<details className="report-section" open={mode==='monthly'}><summary>Branch comparison</summary><div className="table-scroll" tabIndex={0} role="region" aria-label="Scrollable report data"><table><thead><tr><th>Branch</th><th>Customers</th><th>Visits</th><th>Returning</th><th>Repeat rate</th><th>Stamps</th></tr></thead><tbody>{data.branches.map(row=><tr key={row.id}><td>{row.branch}</td><td>{row.metrics.active_customers}</td><td>{row.metrics.verified_visits}</td><td>{row.metrics.returning_customers}</td><td>{number(row.metrics.repeat_rate)}{row.metrics.repeat_rate!==null?'%':''}</td><td>{row.metrics.stamps_issued}</td></tr>)}</tbody></table></div><p className="wallet-note">Customers visiting several branches count once in business totals.</p></details>}
      <section className="report-section"><h3>Customer feedback</h3><p>{current.feedback_count} submission(s) · {current.feedback_average===null?'No ratings yet':number(current.feedback_average)+' / 5 average rating'}.</p></section>
      {data.games&&<details className="report-section" open={mode==='monthly'}><summary>Mini-game performance</summary><p>{current.game_spins} spins · {current.promotions_issued} rewards issued · {current.promotions_claimed} claimed or automatically applied.</p>{data.games.map(game=><p key={game.id}><strong>{game.title}</strong> · {game.customers} customers · {game.spins} spins · {game.rewards_claimed}/{game.rewards_issued} rewards claimed</p>)}{!data.games.length&&<p>No mini-game campaigns.</p>}</details>}
      {entitled(subscription,'csv_reports')?<section className="report-section"><h3>Download a CSV report</h3><label>Report<select aria-label="CSV report" value={exportKind} onChange={event=>setExportKind(event.target.value)}>{exportsList.filter(([key])=>!['inactivity','branches','games'].includes(key)||entitled(subscription,key==='inactivity'?'analytics_inactivity':key==='branches'?'analytics_branches':'mini_games')).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><button className="wallet-refresh" type="button" disabled={exporting} onClick={()=>void exportCsv()}>{exporting?'Preparing…':'Download CSV'}</button>{exportMessage&&<p role="status">{exportMessage}</p>}<p className="wallet-note">Exports use the applied date and branch filters. Customer emails and private feedback text are excluded.</p></section>:<FeatureNotice title="Download CSV reports" plan="Digi Premium or Gold" onUpgrade={onUpgrade} />}
      <small className="report-context">Generated {displayDate(data.generated_at)}. Reports describe engagement, not proven sales uplift.</small>
    </>}
  </section>
}

function FeatureNotice({title,plan,onUpgrade}:{title:string;plan:string;onUpgrade:()=>void}) {
  return <section className="feature-notice"><h3>{title}</h3><p>Available with {plan}. Your existing records stay safe.</p><button type="button" className="text-button" onClick={onUpgrade}>Compare memberships</button></section>
}
function VisitChart({current,previous,unit}:{current:VisitBucket[];previous:VisitBucket[];unit:'day'|'week'|'month'}) {
  const selected=bucketVisits(current,unit),prior=bucketVisits(previous,unit)
  const size=Math.max(selected.length,prior.length,1),pitch=660/size,maximum=Math.max(...selected.map(row=>row.visits),...prior.map(row=>row.visits),1)
  return <><div className="chart-legend"><span>Selected period</span><span>Previous period</span></div><p className="chart-scale">Scale: 0–{maximum} verified visits</p><svg className="visit-chart" viewBox="0 0 720 180" preserveAspectRatio="none" role="img" aria-label="Verified purchase visits compared by position within each reporting period"><line x1="35" x2="700" y1="165" y2="165" stroke="currentColor" opacity="0.15" />{Array.from({length:size},(_,index)=><g key={index}>{selected[index]&&<rect x={40+index*pitch} y={165-selected[index].visits/maximum*150} width={Math.max(pitch*.35,1)} height={selected[index].visits/maximum*150} fill="#995F2F"><title>{selected[index].date+': '+selected[index].visits+' visits'}</title></rect>}{prior[index]&&<rect x={40+index*pitch+pitch*.4} y={165-prior[index].visits/maximum*150} width={Math.max(pitch*.35,1)} height={prior[index].visits/maximum*150} fill="#978F66"><title>{prior[index].date+': '+prior[index].visits+' previous-period visits'}</title></rect>}</g>)}</svg><div className="chart-axis"><span>{selected[0]?.date}</span><span>{selected.at(-1)?.date}</span></div></>
}
