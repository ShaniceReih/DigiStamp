import { useEffect,useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from './lib/supabase'
import { errorText } from './lib/loyalty'
import { displayDate } from './lib/reports'
import { entitled,featureLabels,subscriptionStatus } from './lib/subscriptions'
import type { Plan,Subscription } from './lib/subscriptions'
import { customizationServices,formatPesos } from './lib/billingCatalog'
import BillingPackages from './BillingPackages'
import './BillingPanel.css'

type ServiceRequest={id:string;service:string;details:string;status:string;created_at:string}
export default function BillingPanel({shopId,cafeName,subscription,onRefresh,onCustomize}:{shopId:string;cafeName:string;subscription:Subscription|null;onRefresh:()=>void;onCustomize:()=>void}) {
 const [plans,setPlans]=useState<Plan[]>([])
 const [requests,setRequests]=useState<ServiceRequest[]>([])
 const [service,setService]=useState(customizationServices[0].name)
 const [details,setDetails]=useState('')
 const [busy,setBusy]=useState(false)
 const [loading,setLoading]=useState(true)
 const [message,setMessage]=useState('')
 const [failed,setFailed]=useState(false)
 const [revision,setRevision]=useState(0)
 const [now,setNow]=useState(()=>Date.now())
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(timer)},[])
 useEffect(()=>{
  let active=true
  async function load() {
   setLoading(true)
   const [catalog,history]=await Promise.all([supabase.from('subscription_plans').select('*').order('monthly_price'),supabase.from('customization_requests').select('id,service,details,status,created_at').eq('shop_id',shopId).order('created_at',{ascending:false}).limit(30)])
   if(catalog.error)throw catalog.error
   if(history.error)throw history.error
   if(active){setPlans(catalog.data as Plan[]);setRequests(history.data as ServiceRequest[])}
  }
  void load().catch(error=>{if(active){setFailed(true);setMessage(errorText(error))}}).finally(()=>{if(active)setLoading(false)})
  return ()=>{active=false}
 },[shopId,revision])
 const active=entitled(subscription,'stamp_awarding',true,now)
 const summary=subscriptionStatus(subscription,now)
 const grace=summary.state==='grace'
 const remaining=subscription?.ends_at?(summary.state==='active'?Math.max(0,Math.ceil((Date.parse(subscription.ends_at)-now)/86400000)):0):null
 async function request(event:FormEvent) {
  event.preventDefault();if(busy)return
  setBusy(true);setMessage('')
  try {
   const result=await supabase.rpc('request_customization',{p_shop_id:shopId,p_service:service,p_details:details.trim()})
   if(result.error)throw result.error
   setFailed(false);setMessage('Service request sent. No payment was collected.');setDetails('');setRevision(value=>value+1)
  } catch(error){setFailed(true);setMessage(errorText(error))} finally {setBusy(false)}
 }
 return <section className="billing-panel"><div className="billing-heading"><div><h2>Subscription</h2><p className="subtitle">{cafeName} · membership and services.</p></div><button className="wallet-refresh" type="button" onClick={onRefresh}>Refresh status</button></div>
 <section className="billing-access"><div className="billing-access-heading"><h3>{subscription?.plan.name??'No membership assigned'}</h3><span className="billing-status">{summary.label}</span></div><p>{summary.description}</p>
 {subscription?<><p>{subscription.kind==='complimentary'?'Complimentary membership · no charge':subscription.kind==='paid'?'Paid access recorded by an administrator':'Administrator-assigned access · no payment is implied'}</p><dl className="billing-facts"><div><dt>Monthly list price</dt><dd>{formatPesos(subscription.plan.monthly_price)}</dd></div><div><dt>Access started</dt><dd>{displayDate(subscription.starts_at)}</dd></div><div><dt>Access expires</dt><dd>{subscription.ends_at?displayDate(subscription.ends_at):'No expiration assigned'}</dd></div>{remaining!==null&&<div><dt>Time remaining</dt><dd>{remaining} day(s)</dd></div>}</dl>{grace&&<p>Reports remain available until {displayDate(subscription.grace_until!)}. Changes are disabled during grace.</p>}</>:<p>Ask your DigiStamp administrator to assign a plan or a one-month complimentary Digi Premium membership.</p>}
 {!active&&<p className="wallet-note">Your business records, customer balances and earned rewards are preserved. New stamp issuance and configuration require an active membership.</p>}
 </section>
 <section className="billing-features"><div className="billing-section-heading"><h3>Feature access</h3>{entitled(subscription,'custom_branding',true,now)&&<button className="text-button" type="button" onClick={onCustomize}>Open customization</button>}</div><ul>{Object.entries(featureLabels).map(([key,label])=><li key={key}><span>{label}</span><span className="billing-feature-state">{entitled(subscription,key,false,now)?grace?'Read only':'Included':'Restricted'}</span></li>)}</ul></section>
 {loading?<p role="status">Loading plans and service requests…</p>:<BillingPackages plans={plans} />}
 <section className="report-section"><h3>Request an optional service</h3><p>PHP 1,500 per one-time service. Standard onboarding is included in membership. An administrator will coordinate your request; nothing is charged here.</p><form onSubmit={request}><fieldset disabled={busy}><label>Service<select value={service} onChange={event=>setService(event.target.value)}>{customizationServices.map(item=><option key={item.name}>{item.name}</option>)}</select></label><label>What do you need?<textarea required minLength={10} maxLength={2000} value={details} onChange={event=>setDetails(event.target.value)} /></label><button className="primary-button" type="submit">{busy?'Sending…':'Send service request'}</button></fieldset></form>
 {requests.length>0&&<><h4>Your recent requests</h4><ul className="activity-list">{requests.map(item=><li key={item.id}><strong>{item.service}</strong><span>{item.status.replaceAll('_',' ')}</span><small>{displayDate(item.created_at)}</small></li>)}</ul></>}
 </section>
 <section className="billing-section"><h3>Payments</h3><p>Online payments, automatic charges and invoice generation are not connected. Choosing a plan here does not buy it. Contact your DigiStamp administrator to arrange access after the complimentary period.</p></section>
 <button className="wallet-refresh" type="button" onClick={async()=>{try{await navigator.clipboard.writeText([cafeName,subscription?.plan.name??'No plan',subscription?.kind??'',subscription?.ends_at?'Expires '+displayDate(subscription.ends_at):'',summary.label,'Online payments are not connected'].join('\n'));setFailed(false);setMessage('Subscription summary copied.')}catch{setFailed(true);setMessage('Could not copy. Select the details above to copy them manually.')}}}>Copy subscription summary</button>
 {message&&<p className={failed?'error':'success'} role="status">{message}</p>}
 </section>
}
