import { useEffect,useState } from 'react'
import { supabase } from './lib/supabase'
import { errorText } from './lib/loyalty'
import { entitled } from './lib/subscriptions'
import type { Branch,Subscription } from './lib/subscriptions'

type Staff={id:string;username:string;full_name:string;role:string;branch_id:string|null}
export default function BranchManager({shopId,branches,subscription,onSaved,onUpgrade}:{shopId:string;branches:Branch[];subscription:Subscription|null;onSaved:()=>void;onUpgrade:()=>void}) {
  const [draft,setDraft]=useState({id:'',name:'',address:'',is_active:true})
  const [staff,setStaff]=useState<Staff[]>([])
  const [username,setUsername]=useState('')
  const [location,setLocation]=useState(branches[0]?.id??'')
  const [message,setMessage]=useState('')
  const [failed,setFailed]=useState(false)
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(true)
  const [revision,setRevision]=useState(0)
  const canBranch=entitled(subscription,'branch_management',true)
  useEffect(()=>{
    let active=true
    async function load() {
    setLoading(true)
    await supabase.rpc('list_branch_staff',{p_shop_id:shopId}).then(({data,error})=>{if(active){if(error){setFailed(true);setMessage(error.message)}else setStaff(data??[]);setLoading(false)}})
    }
    void load().catch(error=>{if(active){setFailed(true);setMessage(errorText(error));setLoading(false)}})
    return ()=>{active=false}
  },[shopId,revision])
  async function run(task:()=>Promise<void>,success:string) {
    if(busy)return
    setBusy(true);setMessage('')
    try{await task();setFailed(false);setMessage(success);setRevision(value=>value+1);onSaved()}catch(error){setFailed(true);setMessage(errorText(error))}finally{setBusy(false)}
  }
  async function assign(remove=false,person=username,branch=location) {
    await run(async()=>{const {error}=await supabase.rpc('manage_branch_staff',{p_shop_id:shopId,p_branch_id:branch,p_username:person.replace(/^@/,''),p_remove:remove});if(error)throw error;setUsername('')},remove?'Staff access removed.':'Staff assignment saved.')
  }
  return <section><h2>Branches & staff</h2><p className="subtitle">Loyalty balances are shared within your business. Purchases retain their branch.</p>
    <p>{branches.filter(branch=>branch.is_active).length} active branch(es) · plan limit {subscription?.plan.branch_limit??'—'}.</p><ul className="activity-list">{branches.map(branch=><li key={branch.id}><strong>{branch.name}{branch.is_primary?' · main location':''}</strong><span>{branch.address||'No address set'} · {branch.is_active?'Active':'Inactive'}</span>{canBranch&&<button type="button" className="text-button" onClick={()=>setDraft({id:branch.id,name:branch.name,address:branch.address,is_active:branch.is_active})}>Edit branch</button>}</li>)}</ul>
    {canBranch?<form className="report-section" onSubmit={event=>{event.preventDefault();void run(async()=>{const {error}=await supabase.rpc('save_branch',{p_shop_id:shopId,p_id:draft.id||null,p_name:draft.name,p_address:draft.address,p_active:draft.is_active});if(error)throw error;setDraft({id:'',name:'',address:'',is_active:true})},'Branch saved.')}}><fieldset disabled={busy}><legend>{draft.id?'Edit branch':'Add branch'}</legend><label>Branch name<input value={draft.name} required maxLength={120} onChange={event=>setDraft({...draft,name:event.target.value})} /></label><label>Address<textarea value={draft.address} maxLength={500} onChange={event=>setDraft({...draft,address:event.target.value})} /></label><label className="checkbox-label"><input type="checkbox" checked={draft.is_active} onChange={event=>setDraft({...draft,is_active:event.target.checked})} />Active for new purchases</label><button type="submit" className="primary-button">Save branch</button>{draft.id&&<button className="text-button" type="button" onClick={()=>setDraft({id:'',name:'',address:'',is_active:true})}>Cancel edit</button>}</fieldset></form>:<p>Branch management is included with Digi Gold. <button className="text-button" type="button" onClick={onUpgrade}>Compare memberships</button></p>}
    <section className="report-section"><h3>Authorized staff</h3>{loading?<p role="status">Loading staff…</p>:<ul className="activity-list">{staff.map(person=><li key={person.id}><strong>{person.full_name} · @{person.username}</strong><span>{person.role==='owner'?'Owner · all branches':branches.find(branch=>branch.id===person.branch_id)?.name??'Branch unavailable'}</span>{person.role==='cashier'&&<button type="button" className="text-button" disabled={busy||!entitled(subscription,'stamp_awarding',true)} onClick={()=>void assign(true,person.username,person.branch_id??'')}>Remove staff access</button>}</li>)}</ul>}
      <form onSubmit={event=>{event.preventDefault();void assign()}}><fieldset disabled={busy||!entitled(subscription,'stamp_awarding',true)}><legend>Assign a cashier</legend><label>Existing DigiStamp username<input required value={username} onChange={event=>setUsername(event.target.value)} autoCapitalize="none" maxLength={40} /></label><label>Authorized branch<select required value={location} onChange={event=>setLocation(event.target.value)}>{branches.filter(branch=>branch.is_active).map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label><button type="submit" className="wallet-refresh">Save staff assignment</button></fieldset></form><p className="wallet-note">Cashiers access one assigned branch. An administrator manages business ownership.</p>
    </section>{message&&<p role="status" className={failed?'error':'success'}>{message}</p>}
  </section>
}
