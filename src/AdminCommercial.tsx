import { useEffect,useState } from 'react'
import { supabase } from './lib/supabase'
import { errorText } from './lib/loyalty'
import { displayDate,manilaToday } from './lib/reports'
import type { Plan,Subscription } from './lib/subscriptions'

type Business={id:string;name:string}
type Service={id:string;service:string;details:string;status:string;created_at:string}
export default function AdminCommercial({onBack}:{onBack:()=>void}) {
  const [search,setSearch]=useState('')
  const [page,setPage]=useState(0)
  const [more,setMore]=useState(false)
  const [shops,setShops]=useState<Business[]>([])
  const [shop,setShop]=useState('')
  const [subscription,setSubscription]=useState<Subscription|null>(null)
  const [history,setHistory]=useState<Subscription[]>([])
  const [services,setServices]=useState<Service[]>([])
  const [plans,setPlans]=useState<Plan[]>([])
  const [plan,setPlan]=useState('basic')
  const [kind,setKind]=useState('manual')
  const [end,setEnd]=useState(()=>new Date(Date.now()+86400000*30).toISOString().slice(0,10))
  const [grace,setGrace]=useState(0)
  const [reason,setReason]=useState('')
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(true)
  const [message,setMessage]=useState('')
  const [failed,setFailed]=useState(false)
  const [revision,setRevision]=useState(0)
  useEffect(()=>{
    let active=true
    async function load() {
      const result=await supabase.rpc('admin_list',{p_entity:'shops',p_search:search.trim(),p_page:page})
      if(result.error)throw result.error
      if(active){setShops((result.data.rows??[]).slice(0,50));setMore(!!result.data.has_more)}
    }
    const timer=setTimeout(()=>void load().catch(error=>{if(active){setFailed(true);setMessage(errorText(error))}}),250)
    return ()=>{active=false;clearTimeout(timer)}
  },[search,page])
  useEffect(()=>{
    let active=true
    async function load() {
      setLoading(true);setSubscription(null);setHistory([]);setServices([])
      const catalog=await supabase.from('subscription_plans').select('*').order('monthly_price')
      if(catalog.error)throw catalog.error
      if(active)setPlans(catalog.data as Plan[])
      if(!shop)return
      const results=await Promise.all([supabase.rpc('get_shop_subscription',{p_shop_id:shop}),supabase.from('merchant_subscriptions').select('*,plan:subscription_plans(*)').eq('shop_id',shop).order('created_at',{ascending:false}).limit(50),supabase.from('customization_requests').select('id,service,details,status,created_at').eq('shop_id',shop).order('created_at',{ascending:false}).limit(100)])
      for(const result of results)if(result.error)throw result.error
      if(active){setSubscription(results[0].data);setHistory(results[1].data as Subscription[]);setServices(results[2].data as Service[])}
    }
    void load().catch(error=>{if(active){setFailed(true);setMessage(errorText(error))}}).finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[shop,revision])
  async function run(task:()=>Promise<void>,success:string) {
    if(busy)return
    setBusy(true);setMessage('')
    try{await task();setFailed(false);setMessage(success);setReason('');setRevision(value=>value+1)}catch(error){setFailed(true);setMessage(errorText(error))}finally{setBusy(false)}
  }
  return <section className="admin-panel admin-commercial"><button className="text-button" type="button" onClick={onBack}>← Back to account records</button><h1>Memberships & services</h1><p className="subtitle">Administrator-managed access. No online payments are processed.</p>
    <label>Find business<input value={search} onChange={event=>{setSearch(event.target.value);setPage(0)}} placeholder="Business name or ID" /></label><label>Business<select aria-label="Business" value={shop} onChange={event=>{setShop(event.target.value);setMessage('');setReason('')}}><option value="">Choose a business</option>{shops.map(shop=><option key={shop.id} value={shop.id}>{shop.name}</option>)}</select></label><div className="pagination"><button className="wallet-refresh" type="button" disabled={page===0} onClick={()=>setPage(value=>value-1)}>Previous businesses</button><button className="wallet-refresh" type="button" disabled={!more} onClick={()=>setPage(value=>value+1)}>Next businesses</button></div>
    {loading&&<p role="status">Loading membership records…</p>}
    {shop&&!loading&&<><section className="report-section"><h2>Current membership</h2>{subscription?<p>{subscription.plan.name} · {subscription.kind} · {subscription.status} · expires {subscription.ends_at?displayDate(subscription.ends_at):'without a configured end date'}.</p>:<p>No membership assigned.</p>}
      <form onSubmit={event=>{event.preventDefault();void run(async()=>{const {error}=await supabase.rpc('admin_assign_subscription',{p_shop_id:shop,p_plan:kind==='complimentary'?'premium':plan,p_kind:kind,p_ends_at:kind==='complimentary'?null:new Date(end+'T23:59:59+08:00').toISOString(),p_reason:reason,p_grace_days:grace});if(error)throw error},'Membership assigned and audited. No payment was collected.')}}><fieldset disabled={busy}><legend>Assign access</legend><label>Assignment type<select aria-label="Assignment type" value={kind} onChange={event=>setKind(event.target.value)}><option value="manual">Administrator assignment</option><option value="complimentary">Complimentary one-month Premium</option><option value="paid">Paid membership recorded offline</option></select></label><label>Plan<select value={kind==='complimentary'?'premium':plan} disabled={kind==='complimentary'} onChange={event=>setPlan(event.target.value)}>{plans.map(plan=><option key={plan.key} value={plan.key}>{plan.name} · PHP{plan.monthly_price}/month</option>)}</select></label>{kind!=='complimentary'&&<label>Access expires · Manila time<input type="date" required min={manilaToday()} value={end} onChange={event=>setEnd(event.target.value)} /></label>}<label>Read-only reporting grace (days)<input type="number" required min={0} max={7} value={grace} onChange={event=>setGrace(Number(event.target.value))} /></label><label>Audit reason<textarea required minLength={5} maxLength={500} value={reason} onChange={event=>setReason(event.target.value)} /></label><button className="primary-button" type="submit">Assign membership</button>{subscription?.status==='active'&&<button className="danger-button" type="button" disabled={reason.trim().length<5} onClick={()=>{if(window.confirm('End current access? Business records and customer balances will be preserved.'))void run(async()=>{const {error}=await supabase.rpc('admin_end_subscription',{p_shop_id:shop,p_reason:reason});if(error)throw error},'Membership ended; records preserved.')}}>End current access</button>}</fieldset></form><p className="wallet-note">Complimentary access is limited to one grant per business and expires after one calendar month. Paid assignments record your offline decision; they do not verify a payment or create an invoice.</p>
    </section><section className="report-section"><h2>Assignment history</h2><ul className="activity-list">{history.map(item=><li key={item.id}><strong>{item.plan.name} · {item.kind}</strong><span>{item.status} · {displayDate(item.starts_at)} – {item.ends_at?displayDate(item.ends_at):'no end date'}</span></li>)}</ul></section>
    <section className="report-section"><h2>Customization requests</h2>{!services.length&&<p>No service requests for this business.</p>}{services.map(service=><ServiceRow key={service.id} service={service} onSaved={()=>setRevision(value=>value+1)} />)}</section></>}
    <section className="report-section"><h2>Configurable plan limits</h2>{plans.map(plan=><PlanLimits key={plan.key+'-'+plan.branch_limit+'-'+plan.campaign_limit} plan={plan} onSaved={()=>setRevision(value=>value+1)} />)}</section>
    {message&&<p role="status" className={failed?'error':'success'}>{message}</p>}
  </section>
}
function PlanLimits({plan,onSaved}:{plan:Plan;onSaved:()=>void}) {
  const [branches,setBranches]=useState(plan.branch_limit),[campaigns,setCampaigns]=useState(plan.campaign_limit),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
  return <details><summary>{plan.name} · {plan.branch_limit} branches / {plan.campaign_limit} loyalty campaigns</summary><form onSubmit={async event=>{event.preventDefault();setBusy(true);try{const {error}=await supabase.rpc('admin_configure_plan',{p_key:plan.key,p_branch_limit:branches,p_campaign_limit:campaigns,p_reason:reason});if(error)throw error;setMessage('Plan limits updated.');onSaved()}catch(error){setMessage(errorText(error))}finally{setBusy(false)}}}><fieldset disabled={busy}><label>Branch limit<input type="number" min={1} max={1000} required value={branches} onChange={event=>setBranches(Number(event.target.value))} /></label><label>Active loyalty campaign limit<input type="number" min={1} max={1000} required value={campaigns} onChange={event=>setCampaigns(Number(event.target.value))} /></label><label>Audit reason<textarea minLength={5} maxLength={500} required value={reason} onChange={event=>setReason(event.target.value)} /></label><button className="wallet-refresh" type="submit">Save plan limits</button></fieldset></form>{message&&<p role="status">{message}</p>}</details>
}
function ServiceRow({service,onSaved}:{service:Service;onSaved:()=>void}) {
  const [status,setStatus]=useState(service.status),[reason,setReason]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false)
  return <details><summary>{service.service} · {service.status.replaceAll('_',' ')}</summary><p>{service.details}</p><p className="wallet-note">{displayDate(service.created_at)} · PHP1,500 one-time service</p><form onSubmit={async event=>{event.preventDefault();setBusy(true);try{const {error}=await supabase.rpc('admin_update_service',{p_id:service.id,p_status:status,p_reason:reason});if(error)throw error;setMessage('Request status saved.');onSaved()}catch(error){setMessage(errorText(error))}finally{setBusy(false)}}}><fieldset disabled={busy}><label>Status<select value={status} onChange={event=>setStatus(event.target.value)}>{['requested','in_review','scheduled','completed','cancelled'].map(state=><option key={state} value={state}>{state.replaceAll('_',' ')}</option>)}</select></label><label>Audit reason<textarea required minLength={5} maxLength={500} value={reason} onChange={event=>setReason(event.target.value)} /></label><button className="wallet-refresh" type="submit">Save request status</button></fieldset></form>{message&&<p role="status">{message}</p>}</details>
}
