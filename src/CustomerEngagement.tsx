import { useEffect,useRef,useState } from 'react'
import { supabase } from './lib/supabase'
import { errorText } from './lib/loyalty'
import { displayDate } from './lib/reports'
import Wheel from './Wheel'

type Visit={id:string;shop_id:string;branch_id:string;business:string;branch:string;created_at:string;stamps_awarded:number;feedback_submitted:boolean}
type Prize={id:string;name:string;description:string;position:number;weight:number}
type Campaign={id:string;shop_id:string;branch_id:string|null;business:string;branch:string|null;title:string;color:string;paper_color:string;starts_at:string;ends_at:string;requires_visit:boolean;spins_used:number;max_spins:number;spins_per_visit:number;reward_valid_days:number;prizes:Prize[]}
type Outcome={name:string;description:string;kind:string;stamp_amount:number;position:number}
type GameReward={id:string;business:string;status:string;outcome:Outcome;expires_at:string;created_at:string}
type Engagement={visits:Visit[];campaigns:Campaign[];rewards:GameReward[]}

export default function CustomerEngagement({mode,shopId,onChanged}:{mode:'play'|'history'|'rewards';shopId?:string;onChanged?:()=>void}) {
  const [data,setData]=useState<Engagement|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [message,setMessage]=useState('')
  const [revision,setRevision]=useState(0)
  const [gameId,setGameId]=useState('')
  const [visitId,setVisitId]=useState('')
  const [feedbackVisit,setFeedbackVisit]=useState<Visit|null>(null)
  const [rating,setRating]=useState(0)
  const [body,setBody]=useState('')
  const [busy,setBusy]=useState(false)
  const [rotation,setRotation]=useState(0)
  const [result,setResult]=useState<GameReward|null>(null)
  const [now,setNow]=useState(()=>Date.now())
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return ()=>clearInterval(timer)},[])
  const request=useRef<{game:string;visit:string;id:string}|null>(null)
  const feedbackHeading=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{if(feedbackVisit){feedbackHeading.current?.focus();feedbackHeading.current?.scrollIntoView({block:'nearest'})}},[feedbackVisit])
  useEffect(()=>{
    let active=true
    async function load() {
    setLoading(true);setError('')
    await Promise.resolve(supabase.rpc('customer_engagement',{p_shop_id:shopId??null})).then(({data,error})=>{if(active){if(error)setError(error.message);else{const activity=data as Engagement;setData(activity);setGameId(current=>activity.campaigns.some(game=>game.id===current)?current:activity.campaigns[0]?.id??'')}setLoading(false)}}).catch(error=>{if(active){setError(errorText(error));setLoading(false)}})
    }
    void load()
    return ()=>{active=false}
  },[shopId,revision])
  const game=data?.campaigns.find(item=>item.id===gameId)
  const eligible=data?.visits.filter(visit=>game&&visit.shop_id===game.shop_id&&(!game.branch_id||visit.branch_id===game.branch_id)&&Date.parse(visit.created_at)>=Date.parse(game.starts_at)&&Date.parse(visit.created_at)<Date.parse(game.ends_at))??[]
  async function spin() {
    if(!game||busy)return
    setBusy(true);setError('');setMessage('');setResult(null)
    try {
      if(game.requires_visit&&!visitId)throw new Error('Choose an eligible verified purchase first.')
      if(!request.current||request.current.game!==game.id||request.current.visit!==visitId)request.current={game:game.id,visit:visitId,id:crypto.randomUUID()}
      const {data,error}=await supabase.rpc('spin_wheel',{p_campaign_id:game.id,p_visit_id:visitId||null,p_request_id:request.current.id})
      if(error)throw error
      const reward=data as GameReward
      const ordered=[...game.prizes].sort((a,b)=>a.position-b.position)
      const index=ordered.findIndex(prize=>prize.position===reward.outcome.position)
      const total=ordered.reduce((sum,prize)=>sum+prize.weight,0)
      const middle=(ordered.slice(0,index).reduce((sum,prize)=>sum+prize.weight,0)+(ordered[index]?.weight??0)/2)/total*360
      setRotation(current=>Math.ceil(current/360)*360+1800-middle)
      await new Promise(resolve=>setTimeout(resolve,matchMedia('(prefers-reduced-motion: reduce)').matches?0:1800))
      setResult(reward);request.current=null;setRevision(value=>value+1);onChanged?.()
    } catch(error){setError(errorText(error))} finally {setBusy(false)}
  }
  async function submitFeedback() {
    if(!feedbackVisit||!rating||busy)return
    setBusy(true);setError('');setMessage('')
    try {
      const {error}=await supabase.rpc('submit_feedback',{p_visit_id:feedbackVisit.id,p_rating:rating,p_body:body.trim()})
      if(error)throw error
      setMessage('Thank you. Your feedback was sent privately to the business.');setFeedbackVisit(null);setRating(0);setBody('');setRevision(value=>value+1)
    } catch(error){setError(errorText(error))} finally {setBusy(false)}
  }
  return <section className="customer-engagement"><div className="section-heading"><h2>{mode==='play'?'Café games':mode==='history'?'My purchase history':'Promotional rewards'}</h2><button type="button" className="text-button" disabled={loading||busy} onClick={()=>setRevision(value=>value+1)}>Refresh</button></div>
    {loading&&!data&&<p role="status">Loading your activity…</p>}{error&&<p role="alert" className="error">{error}</p>}{message&&<p role="status" className="success">{message}</p>}
    {data&&mode==='play'&&<>{!data.campaigns.length?<p className="status-message">No games are available from your cafés right now. Your stamps and rewards are still in your wallet.</p>:<><label>Campaign<select disabled={busy} value={gameId} onChange={event=>{setGameId(event.target.value);setVisitId('');setRotation(0);setResult(null);setError('')}}>{data.campaigns.map(game=><option key={game.id} value={game.id}>{game.business} · {game.title}</option>)}</select></label>{game&&<><h3>{game.title}</h3><p className="wallet-note">{game.branch||'All business branches'} · ends {displayDate(game.ends_at)}.</p><Wheel prizes={game.prizes} color={game.color} paper={game.paper_color} rotation={rotation} /><ol className="wheel-prize-list">{game.prizes.map(prize=><li key={prize.id}>{prize.name}<small>{prize.description}</small></li>)}</ol><p className="wallet-note">{game.spins_used} / {game.max_spins} spins used. {game.requires_visit?'A verified purchase during the campaign is required.':'No purchase is required for this campaign.'} Reward validity: {game.reward_valid_days} day(s). Prize weights adjust to remaining stock.</p>{(game.requires_visit||eligible.length>0)&&<label>Eligible purchase<select aria-label="Eligible purchase" disabled={busy} required={game.requires_visit} value={visitId} onChange={event=>setVisitId(event.target.value)}><option value="">{game.requires_visit?'Choose a verified purchase':'No purchase required'}</option>{eligible.map(visit=><option key={visit.id} value={visit.id}>{displayDate(visit.created_at)} · {visit.branch}</option>)}</select></label>}{game.requires_visit&&!eligible.length&&<p>No eligible verified purchase is recorded yet.</p>}<button className="primary-button" type="button" disabled={busy||game.spins_used>=game.max_spins||(game.requires_visit&&!visitId)} onClick={()=>void spin()}>{busy?'Spinning…':game.spins_used>=game.max_spins?'All campaign spins used':'Spin the wheel'}</button>{result&&<section className="spin-result" role="status"><h3>{result.status==='not_won'?'Thanks for playing':result.status==='applied'?'Extra stamps added':'You earned a reward'}</h3><p>{result.outcome.name}</p><p>{result.outcome.description}</p>{result.status==='won'&&<><p>Show this claim ID and your customer QR to authorized staff before {displayDate(result.expires_at)}:</p><code>{result.id}</code></>}</section>}</>}</>}</>}
    {data&&mode==='history'&&<>{feedbackVisit&&<form className="feedback-form" onSubmit={event=>{event.preventDefault();void submitFeedback()}}><h3 ref={feedbackHeading} tabIndex={-1}>Feedback for {feedbackVisit.business}</h3><p>{feedbackVisit.branch} · {displayDate(feedbackVisit.created_at)}</p><fieldset disabled={busy}><legend>Your rating</legend><div className="star-rating" role="group" aria-label="Choose 1 to 5 stars">{[1,2,3,4,5].map(stars=><button key={stars} type="button" aria-label={stars+' star'+(stars>1?'s':'')} aria-pressed={rating===stars} onClick={()=>setRating(stars)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3L2.9 9.6l6.3-.9Z" fill={stars<=rating?'currentColor':'none'} stroke="currentColor" strokeWidth="1.5" /></svg><span>{stars}</span></button>)}</div><label>Written feedback (optional)<textarea maxLength={2000} value={body} onChange={event=>setBody(event.target.value)} /></label><button className="primary-button" disabled={!rating} type="submit">Send private feedback</button><button className="text-button" type="button" onClick={()=>setFeedbackVisit(null)}>Cancel feedback</button></fieldset></form>}
      {data.visits.length?<ul className="activity-list">{data.visits.map(visit=><li key={visit.id}><strong>{visit.business}</strong><span>{visit.branch} · {visit.stamps_awarded} purchase stamp(s)</span><small>{displayDate(visit.created_at)}</small>{visit.feedback_submitted?<span className="wallet-note">Feedback sent</span>:<button className="text-button" type="button" disabled={busy} onClick={()=>{setFeedbackVisit(visit);setRating(0);setBody('');setError('')}}>Rate this visit</button>}</li>)}</ul>:<p>No verified purchases yet. A café QR scan does not add a purchase.</p>}<p className="wallet-note">Latest 100 verified visits · Manila time. Feedback is private to the business.</p>
    </>}
    {data&&mode==='rewards'&&<>{!data.rewards.length?<p>No promotional rewards recorded yet.</p>:<ul className="activity-list">{data.rewards.map(reward=><li key={reward.id}><strong>{reward.outcome.name}</strong><span>{reward.business}</span><p>{reward.outcome.description}</p><span>{reward.status==='won'&&Date.parse(reward.expires_at)<=now?'Expired':reward.status==='won'?'Ready to claim':reward.status==='applied'?'Automatically added to your stamps':reward.status==='claimed'?'Claimed':'No prize this time'}</span>{reward.status==='won'&&Date.parse(reward.expires_at)>now&&<><small>Claim by {displayDate(reward.expires_at)}. Show this ID and your customer QR to staff.</small><code>{reward.id}</code></>}</li>)}</ul>}<p className="wallet-note">Recent promotional outcomes. These rewards belong to the issuing business.</p></>}
  </section>
}
