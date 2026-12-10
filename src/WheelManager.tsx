import { useEffect,useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from './lib/supabase'
import { errorText } from './lib/loyalty'
import { displayDate } from './lib/reports'
import { entitled } from './lib/subscriptions'
import type { Branch,Subscription } from './lib/subscriptions'
import Wheel from './Wheel'

type Prize={name:string;description:string;kind:string;stamp_amount:number;weight:number;quantity:number|null;awarded_count?:number;position?:number}
type Campaign={id:string;title:string;color:string;paper_color:string;branch_id:string|null;status:string;starts_at:string;ends_at:string;requires_visit:boolean;max_spins:number;spins_per_visit:number;reward_valid_days:number;game_prizes:Prize[]}
type PrizeDraft={name:string;description:string;kind:string;amount:string;probability:string;quantity:string}
function localDate(value:Date|string) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value))
  const part=(type:string)=>parts.find(item=>item.type===type)?.value
  return part('year')+'-'+part('month')+'-'+part('day')+'T'+part('hour')+':'+part('minute')
}
const initial=()=>({title:'',color:'#995F2F',paper_color:'#E4D6A9',branch_id:'',starts_at:localDate(new Date()),ends_at:localDate(new Date(Date.now()+86400000*30)),requires_visit:true,max_spins:1,spins_per_visit:1,reward_valid_days:30})
const initialPrizes=():PrizeDraft[]=>[{name:'Extra digital stamp',description:'One extra stamp for this business.',kind:'stamp',amount:'1',probability:'50',quantity:''},{name:'Better luck next time',description:'Thanks for visiting.',kind:'none',amount:'1',probability:'50',quantity:''}]
export default function WheelManager({shopId,branches,subscription,onUpgrade}:{shopId:string;branches:Branch[];subscription:Subscription|null;onUpgrade:()=>void}) {
  const [campaigns,setCampaigns]=useState<Campaign[]>([])
  const [config,setConfig]=useState(initial)
  const [prizes,setPrizes]=useState(initialPrizes)
  const [selected,setSelected]=useState<string|null>(null)
  const [editing,setEditing]=useState(false)
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(true)
  const [message,setMessage]=useState('')
  const [failed,setFailed]=useState(false)
  const [revision,setRevision]=useState(0)
  const allowed=entitled(subscription,'mini_games',true)
  useEffect(()=>{
    if(!allowed)return
    let active=true
    async function load() {
    setLoading(true)
    await Promise.resolve(supabase.from('game_campaigns').select('*,game_prizes(*)').eq('shop_id',shopId).order('created_at',{ascending:false})).then(({data,error})=>{if(active){if(error){setFailed(true);setMessage(error.message)}else setCampaigns((data??[]) as Campaign[]);setLoading(false)}}).catch(error=>{if(active){setFailed(true);setMessage(errorText(error));setLoading(false)}})
    }
    void load()
    return ()=>{active=false}
  },[shopId,revision,allowed])
  const segments=prizes.map((prize,index)=>({name:prize.name||'Prize '+(index+1),description:prize.description,kind:prize.kind,stamp_amount:Number(prize.amount),weight:Math.round(Number(prize.probability)*100),quantity:prize.quantity?Number(prize.quantity):null,position:index}))
  const probability=segments.reduce((sum,prize)=>sum+prize.weight,0)
  function edit(campaign?:Campaign) {
    setMessage('');setSelected(campaign?.id??null);setEditing(true)
    if(!campaign){setConfig(initial());setPrizes(initialPrizes());return}
    setConfig({...campaign,branch_id:campaign.branch_id??'',starts_at:localDate(campaign.starts_at),ends_at:localDate(campaign.ends_at)})
    setPrizes([...campaign.game_prizes].sort((a,b)=>(a.position??0)-(b.position??0)).map(prize=>({name:prize.name,description:prize.description,kind:prize.kind,amount:String(prize.stamp_amount),probability:String(prize.weight/100),quantity:prize.quantity===null?'':String(prize.quantity)})))
  }
  function changePrize(index:number,update:Partial<PrizeDraft>) {setPrizes(current=>current.map((prize,position)=>position===index?{...prize,...update}:prize))}
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(busy)return
    const state=((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value==='active'?'active':'draft'
    setBusy(true);setMessage('')
    try {
      if(probability!==10000||segments.some(prize=>prize.weight<=0))throw new Error('Give every segment a positive probability totaling exactly 100%.')
      const settings={...config,status:state,starts_at:new Date(config.starts_at+':00+08:00').toISOString(),ends_at:new Date(config.ends_at+':00+08:00').toISOString()}
      const {error}=await supabase.rpc('save_wheel',{p_shop_id:shopId,p_id:selected,p_config:settings,p_prizes:segments})
      if(error)throw error
      setFailed(false);setMessage(state==='active'?'Campaign published. Eligible customers can now spin.':'Draft saved.');setEditing(false);setRevision(value=>value+1)
    } catch(error){setFailed(true);setMessage(errorText(error))} finally {setBusy(false)}
  }
  async function changeState(id:string,state:string) {
    if(state==='ended'&&!window.confirm('End this campaign? New spins will stop. Existing earned rewards remain claimable.'))return
    setBusy(true);setMessage('')
    try{const {error}=await supabase.rpc('set_wheel_state',{p_id:id,p_state:state});if(error)throw error;setFailed(false);setMessage('Campaign status updated.');setRevision(value=>value+1)}catch(error){setFailed(true);setMessage(errorText(error))}finally{setBusy(false)}
  }
  if(!allowed)return <section><h2>Mini-game campaigns</h2><p>Customizable promotional games are included with active Digi Gold membership.</p><button className="text-button" type="button" onClick={onUpgrade}>Compare memberships</button></section>
  return <section><div className="section-heading"><div><h2>Spin the Wheel</h2><p className="subtitle">An optional promotion, funded by your business.</p></div>{!editing&&<button className="wallet-refresh" type="button" onClick={()=>edit()}>New campaign</button>}</div>
    {!editing&&<>{loading?<p role="status">Loading campaigns…</p>:!campaigns.length?<p className="status-message">No mini-games yet. Create a draft and preview it before publishing.</p>:<ul className="activity-list">{campaigns.map(campaign=><li key={campaign.id}><strong>{campaign.title} · {campaign.status}</strong><span>{displayDate(campaign.starts_at)} – {displayDate(campaign.ends_at)}</span><small>{campaign.branch_id?branches.find(branch=>branch.id===campaign.branch_id)?.name:'All business branches'}</small><div className="action-row">{campaign.status==='draft'?<button type="button" className="wallet-refresh" disabled={busy} onClick={()=>edit(campaign)}>Edit & preview</button>:campaign.status!=='ended'&&<><button type="button" className="wallet-refresh" disabled={busy} onClick={()=>void changeState(campaign.id,campaign.status==='active'?'paused':'active')}>{campaign.status==='active'?'Pause':'Resume'}</button><button type="button" className="text-button" disabled={busy} onClick={()=>void changeState(campaign.id,'ended')}>End campaign</button></>}</div><details><summary>Prize allocation</summary>{campaign.game_prizes.map((prize,index)=><p key={index}>{prize.name} · {prize.weight/100}% weight · {prize.awarded_count??0} awarded / {prize.quantity??'unlimited'}</p>)}</details></li>)}</ul>}</>}
    {editing&&<div className="wheel-editor"><form onSubmit={save}><fieldset disabled={busy}><legend>{selected?'Edit draft':'Create campaign'}</legend><label>Wheel title<input value={config.title} required maxLength={100} onChange={event=>setConfig({...config,title:event.target.value})} /></label><div className="form-columns"><label>Wheel accent<input type="color" value={config.color} onChange={event=>setConfig({...config,color:event.target.value})} /></label><label>Wheel paper<input type="color" value={config.paper_color} onChange={event=>setConfig({...config,paper_color:event.target.value})} /></label></div><label>Branch<select value={config.branch_id} onChange={event=>setConfig({...config,branch_id:event.target.value})}><option value="">All business branches</option>{branches.filter(branch=>branch.is_active).map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label><div className="form-columns"><label>Starts · Manila time<input type="datetime-local" required value={config.starts_at} onChange={event=>setConfig({...config,starts_at:event.target.value})} /></label><label>Ends · Manila time<input type="datetime-local" required min={config.starts_at} value={config.ends_at} onChange={event=>setConfig({...config,ends_at:event.target.value})} /></label></div><label className="checkbox-label"><input type="checkbox" checked={config.requires_visit} onChange={event=>setConfig({...config,requires_visit:event.target.checked})} />Require a verified purchase during the campaign</label><div className="form-columns"><label>Maximum spins per customer<input type="number" required min={1} max={20} value={config.max_spins} onChange={event=>setConfig({...config,max_spins:Number(event.target.value)})} /></label><label>Maximum spins per verified visit<input type="number" required min={1} max={3} value={config.spins_per_visit} onChange={event=>setConfig({...config,spins_per_visit:Number(event.target.value)})} /></label></div><label>Reward valid for (days)<input type="number" required min={1} max={90} value={config.reward_valid_days} onChange={event=>setConfig({...config,reward_valid_days:Number(event.target.value)})} /></label>
      <h3>Prize segments</h3>{prizes.map((prize,index)=><fieldset className="prize-editor" key={index}><legend>Prize {index+1}</legend><label>Name<input required maxLength={80} value={prize.name} onChange={event=>changePrize(index,{name:event.target.value})} /></label><label>Description<textarea maxLength={500} value={prize.description} onChange={event=>changePrize(index,{description:event.target.value})} /></label><label>Reward type<select value={prize.kind} onChange={event=>changePrize(index,{kind:event.target.value})}><option value="stamp">Extra digital stamp</option><option value="perk">Non-cash perk / discount / upgrade</option><option value="none">Better luck next time</option></select></label>{prize.kind==='stamp'&&<label>Extra stamps<input type="number" min={1} max={5} required value={prize.amount} onChange={event=>changePrize(index,{amount:event.target.value})} /></label>}<div className="form-columns"><label>Probability weight (%)<input type="number" required min="0.01" max="99.99" step="0.01" value={prize.probability} onChange={event=>changePrize(index,{probability:event.target.value})} /></label><label>Quantity (blank = unlimited)<input type="number" min={1} max={1000000} value={prize.quantity} onChange={event=>changePrize(index,{quantity:event.target.value})} /></label></div><button className="text-button" type="button" disabled={prizes.length<=2} onClick={()=>setPrizes(current=>current.filter((_,position)=>position!==index))}>Remove prize {index+1}</button></fieldset>)}<button className="wallet-refresh" type="button" disabled={prizes.length>=24} onClick={()=>setPrizes(current=>[...current,{name:'',description:'',kind:'perk',amount:'1',probability:'0',quantity:''}])}>Add prize segment</button><p className={probability===10000?'wallet-note':'error'}>Total probability weight: {probability/100}% · must equal 100%.</p><p className="wallet-note">Prizes cannot be awarded beyond their available quantity. After a prize runs out, remaining weights are normalized among available prizes. Published terms are locked; pause or end a campaign to stop new spins.</p><div className="action-row"><button className="wallet-refresh" type="submit" value="draft">Save draft</button><button className="primary-button" type="submit" value="active">Publish campaign</button><button className="text-button" type="button" disabled={busy} onClick={()=>setEditing(false)}>Cancel</button></div></fieldset></form>
      <aside className="wheel-preview"><h3>Live preview</h3><p>{config.title||'Your promotional wheel'}</p><Wheel prizes={segments.map(prize=>({...prize,weight:Math.max(prize.weight,1)}))} color={config.color} paper={config.paper_color} /><ol>{segments.map((prize,index)=><li key={index}>{prize.name} · {prize.weight/100}%</li>)}</ol><p className="wallet-note">Preview only. No spin or reward is recorded.</p></aside>
    </div>}
    {message&&<p role="status" className={failed?'error':'success'}>{message}</p>}
  </section>
}
