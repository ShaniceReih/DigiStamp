import { useEffect,useState } from 'react'
import { supabase } from './lib/supabase'
import { errorText } from './lib/loyalty'
import { displayDate,manilaToday,monthRange } from './lib/reports'
import { entitled } from './lib/subscriptions'
import type { Branch,Subscription } from './lib/subscriptions'

type Feedback={id:string;rating:number;body:string|null;branch:string;created_at:string;reviewed_at:string|null}
type FeedbackReport={average:number|null;total:number;distribution:{rating:number;count:number}[];rows:Feedback[]}
export default function FeedbackPanel({shopId,branches,subscription,onUpgrade}:{shopId:string;branches:Branch[];subscription:Subscription|null;onUpgrade:()=>void}) {
  const [draft,setDraft]=useState(()=>({...monthRange(manilaToday().slice(0,7)),branch:'',rating:''}))
  const [filters,setFilters]=useState(draft)
  const [page,setPage]=useState(0)
  const [report,setReport]=useState<FeedbackReport|null>(null)
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState('')
  const [revision,setRevision]=useState(0)
  const allowed=entitled(subscription,'feedback')
  useEffect(()=>{
    if(!allowed)return
    let active=true
    async function load() {
    setLoading(true);setError('');setReport(null)
    await supabase.rpc('merchant_feedback',{p_shop_id:shopId,p_start:filters.start,p_end:filters.end,p_branch_id:filters.branch||null,p_rating:filters.rating?Number(filters.rating):null,p_page:page}).then(({data,error})=>{if(active){if(error)setError(error.message);else setReport(data as FeedbackReport);setLoading(false)}})
    }
    void load().catch(error=>{if(active){setError(errorText(error));setLoading(false)}})
    return ()=>{active=false}
  },[shopId,filters,page,revision,allowed])
  async function reviewed(id:string) {
    setBusy(id);setError('')
    try{const {error}=await supabase.rpc('review_feedback',{p_id:id});if(error)throw error;setRevision(value=>value+1)}catch(error){setError(errorText(error))}finally{setBusy('')}
  }
  if(!allowed)return <section><h2>Customer feedback</h2><p>An active membership is required to manage feedback.</p><button type="button" className="text-button" onClick={onUpgrade}>Review subscription</button></section>
  return <section><h2>Customer feedback</h2><p className="subtitle">Private feedback from verified purchases.</p><form className="report-filters" onSubmit={event=>{event.preventDefault();setFilters({...draft});setPage(0)}}><label>From<input type="date" required value={draft.start} max={draft.end} onChange={event=>setDraft({...draft,start:event.target.value})} /></label><label>Through<input type="date" required value={draft.end} min={draft.start} max={manilaToday()} onChange={event=>setDraft({...draft,end:event.target.value})} /></label>{entitled(subscription,'analytics_branches')&&<label>Branch<select value={draft.branch} onChange={event=>setDraft({...draft,branch:event.target.value})}><option value="">All branches</option>{branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>}<label>Rating<select value={draft.rating} onChange={event=>setDraft({...draft,rating:event.target.value})}><option value="">All ratings</option>{[5,4,3,2,1].map(rating=><option key={rating} value={rating}>{rating} stars</option>)}</select></label><button className="wallet-refresh" type="submit" disabled={loading}>Apply filters</button></form>
    {loading&&<p role="status">Loading feedback…</p>}{error&&<p className="error" role="alert">{error}</p>}
    {report&&<><dl className="metric-grid compact-metrics"><div><dt>Average rating</dt><dd>{report.average===null?'—':report.average+' / 5'}</dd></div><div><dt>Feedback received</dt><dd>{report.total}</dd></div></dl><div className="report-section">{report.distribution.map(bin=><div className="distribution-row" key={bin.rating}><span>{bin.rating} stars</span><meter min={0} max={Math.max(report.total,1)} value={bin.count}>{bin.count}</meter><strong>{bin.count}</strong></div>)}</div>
      {!report.rows.length&&<p className="status-message">No feedback matches these filters.</p>}
      <ul className="feedback-list">{report.rows.map(row=><li key={row.id}><div className="section-heading"><strong>{row.rating} / 5 stars</strong><span>{row.reviewed_at?'Reviewed':'New'}</span></div><p className="feedback-body">{row.body||'No written feedback.'}</p><p className="wallet-note">{row.branch} · {displayDate(row.created_at)}</p>{!row.reviewed_at&&<button type="button" className="wallet-refresh" disabled={!!busy||!entitled(subscription,'feedback',true)} onClick={()=>void reviewed(row.id)}>{busy===row.id?'Saving…':'Mark reviewed'}</button>}</li>)}</ul>
      <div className="pagination"><button type="button" className="wallet-refresh" disabled={page===0||loading} onClick={()=>setPage(value=>value-1)}>Previous</button><span>Page {page+1}</span><button type="button" className="wallet-refresh" disabled={(page+1)*50>=report.total||loading} onClick={()=>setPage(value=>value+1)}>Next</button></div>
    </>}
  </section>
}
