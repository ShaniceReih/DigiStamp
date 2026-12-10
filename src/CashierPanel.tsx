import { useEffect,useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from './lib/supabase'
import { errorText } from './lib/loyalty'
import CustomerQrScanner from './CustomerQrScanner'
import StampIcon from './StampIcon'
import PasswordField from './PasswordField'
import { accountAction } from './lib/accountSecurity'
import type { Reward } from './lib/loyalty'
import { displayDate } from './lib/reports'

export default function CashierPanel({ shopId,branchId,rewards=[],enabled=true }: { shopId: string;branchId:string;rewards?:Reward[];enabled?:boolean }) {
  const [customerId, setCustomerId] = useState('')
  const [receipt, setReceipt] = useState('')
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [scanMessage, setScanMessage] = useState('')
  const [password,setPassword]=useState('')
  const [campaign,setCampaign]=useState('')
  const [claimId,setClaimId]=useState('')
  const [claimCustomer,setClaimCustomer]=useState('')
  const [claimPassword,setClaimPassword]=useState('')
  const [history,setHistory]=useState<{id:string;receipt_reference:string;stamps_awarded:number;created_at:string;status:string}[]>([])
  const [historyError,setHistoryError]=useState('')
  const [historyLoading,setHistoryLoading]=useState(true)
  const [revision,setRevision]=useState(0)
  useEffect(()=>{
    let active=true
    async function load() {
    setHistoryLoading(true);setHistoryError('')
    await Promise.resolve(supabase.from('purchase_transactions').select('id,receipt_reference,stamps_awarded,created_at,status').eq('shop_id',shopId).eq('branch_id',branchId).order('created_at',{ascending:false}).limit(20)).then(({data,error})=>{if(active){if(error)setHistoryError(error.message);else setHistory(data??[]);setHistoryLoading(false)}}).catch(error=>{if(active){setHistoryError(errorText(error));setHistoryLoading(false)}})
    }
    void load()
    return ()=>{active=false}
  },[shopId,branchId,revision])
  const receiptRef = useRef<HTMLInputElement>(null)
  async function award(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setScanning(false)
    setMessage('')
    try {
      const id = customerId.trim()
      const data=await accountAction({action:'award_stamp',shop_id:shopId,branch_id:branchId,customer:id,receipt:receipt.trim(),campaign_id:campaign||null,password})
      if (!data.transaction) throw new Error('No confirmation received. Check the receipt before retrying.')
      setFailed(false)
      setMessage(`Purchase verified. Customer balance: ${data.transaction.total_stamps} stamps.`)
      setCustomerId('')
      setReceipt('')
      setScanMessage('')
      setRevision(value=>value+1)
    } catch (error) { setFailed(true); setMessage(errorText(error)) }
    finally { setSaving(false);setPassword('') }
  }
  return <section className="cashier-panel">
    <h2>Award a stamp</h2><p className="subtitle">Verify the purchase before crediting a stamp.</p>
    {!enabled&&<p className="status-message">Stamp awarding is unavailable for this branch or membership. Ask the owner to review Subscription. Your purchase history and earned reward claims remain available.</p>}
    <button type="button" className="wallet-refresh scan-customer-button" disabled={!enabled||saving || scanning} onClick={() => { setScanning(true); setScanMessage('') }}><StampIcon kind="qr" />Scan customer QR</button>
    {scanning && <CustomerQrScanner onClose={() => setScanning(false)} onDetected={id => { setCustomerId(id); setScanning(false); setMessage(''); setScanMessage('Customer QR scanned. Verify the purchase and enter the receipt to continue.'); receiptRef.current?.focus() }} />}
    {scanMessage && <p className="success" role="status">{scanMessage}</p>}
    <form onSubmit={award}>
      <fieldset disabled={!enabled||saving}>
        <legend className="visually-hidden">Purchase details</legend>
        <label>Customer ID or username<input value={customerId} onChange={event => { setCustomerId(event.target.value); setScanMessage('') }} autoCapitalize="none" autoCorrect="off" spellCheck={false} required pattern="(?:@?[a-zA-Z][a-zA-Z0-9_]{2,39}|[Dd][Ss]-[0-9]{6,19}|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})" placeholder="@username, DS-000001, or scan QR" /></label>
        <label>Receipt reference<input ref={receiptRef} value={receipt} onChange={event => setReceipt(event.target.value)} required minLength={4} maxLength={80} placeholder="Enter the purchase receipt number" /></label>
        {rewards.length>0&&<label>Loyalty campaign<select value={campaign} onChange={event=>setCampaign(event.target.value)}><option value="">Standard purchase · 1 stamp</option>{rewards.filter(reward=>reward.is_active).map(reward=><option key={reward.id} value={reward.id}>{reward.title} · {reward.stamps_per_visit??1} stamp(s)</option>)}</select></label>}
        <PasswordField label="Your password to authorize this purchase" value={password} onChange={setPassword} />
        <p className="wallet-note">Verify with your own account password for every purchase. Passwords are never saved.</p>
        <button type="submit" className="primary-button" disabled={!branchId}>{saving ? 'Verifying…' : 'Verify purchase & award stamps'}</button>
      </fieldset>
    </form>
    {message && <p role="status" className={failed ? 'error' : 'success'}>{message}</p>}
    <p className="wallet-note">Each receipt can be credited once per branch. Loyalty reward redemption is not available yet.</p>
    <details className="report-section"><summary>Claim a promotional reward</summary><form onSubmit={async event=>{event.preventDefault();if(saving)return;setSaving(true);setMessage('');try{const data=await accountAction({action:'claim_prize',spin_id:claimId.trim(),customer:claimCustomer.trim(),password:claimPassword});setFailed(false);setMessage(data.message);setClaimId('');setClaimCustomer('')}catch(error){setFailed(true);setMessage(errorText(error))}finally{setClaimPassword('');setSaving(false)}}}><fieldset disabled={saving}><label>Reward claim ID<input required value={claimId} onChange={event=>setClaimId(event.target.value)} placeholder="Shown on the customer's earned reward" /></label><label>Reward recipient ID or username<input required value={claimCustomer} onChange={event=>setClaimCustomer(event.target.value)} /></label><PasswordField label="Your password to confirm this claim" value={claimPassword} onChange={setClaimPassword} /><button className="primary-button" type="submit">Confirm reward claim</button></fieldset></form></details>
    <section className="report-section"><div className="section-heading"><h3>Recent verified purchases</h3><button type="button" className="text-button" disabled={historyLoading} onClick={()=>setRevision(value=>value+1)}>Refresh history</button></div>{historyLoading?<p role="status">Loading purchases…</p>:historyError?<p className="error" role="alert">{historyError}</p>:history.length?<ul className="activity-list">{history.map(row=><li key={row.id}><strong>{row.receipt_reference}</strong><span>{row.stamps_awarded} stamp(s) · {row.status}</span><small>{displayDate(row.created_at)}</small></li>)}</ul>:<p>No verified purchases for this branch.</p>}<p className="wallet-note">Latest 20 purchases · Manila time.</p></section>
  </section>
}
