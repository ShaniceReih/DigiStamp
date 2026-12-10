import { useState } from 'react'
import type { FormEvent } from 'react'
import PasswordField from './PasswordField'
import { accountAction,passwordError } from './lib/accountSecurity'
import { supabase } from './lib/supabase'
import { errorText } from './lib/loyalty'

export default function PasswordRecovery({state,onBack}:{state:'request'|'link'|'ready'|'invalid';onBack:()=>void}) {
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [confirmation,setConfirmation]=useState('')
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [failed,setFailed]=useState(false)
  const [sent,setSent]=useState(false)
  const [changed,setChanged]=useState(false)
  async function submit(event:FormEvent) {
    event.preventDefault()
    if(busy)return
    setBusy(true);setMessage('');setFailed(false)
    try {
      if(state==='request') {
        const response=await accountAction({action:'recover_password',email:email.trim()})
        setMessage(response.message);setSent(true)
      } else {
        if(!changed) {
          if(passwordError(password))throw new Error(passwordError(password))
          if(password!==confirmation)throw new Error('The passwords do not match.')
          await accountAction({action:'finish_password_reset',new_password:password})
        } else {
          const result=await supabase.auth.signOut({scope:'global'})
          if(result.error)throw result.error
        }
        await supabase.auth.signOut({scope:'local'})
        sessionStorage.removeItem('digistamp-recovery-session')
        setPassword('');setConfirmation('');setChanged(true);setSent(true)
        setMessage('Password reset. Sign in with your new password.')
      }
    } catch(error) {
      if(error && typeof error==='object' && 'passwordChanged' in error && error.passwordChanged) {setChanged(true);setPassword('');setConfirmation('')}
      setFailed(true);setMessage(errorText(error))
    } finally {setBusy(false)}
  }
  return <main className="page"><section className="auth-card"><p className="wordmark"><img className="brand-wordmark" src="/brand/digistamp-wordmark.svg" alt="DigiStamp" width="577" height="129" /></p><h1 className="auth-title">{state==='request'?'Forgot password':sent?'Password updated':'Reset password'}</h1>
    {state==='link'&&<p role="status">Checking your reset link…</p>}
    {state==='invalid'&&<p className="error" role="alert">This reset link is invalid, expired, or has already been used. Request a new link from Sign in.</p>}
    {(state==='request'||state==='ready')&&!sent&&<form onSubmit={submit}><fieldset disabled={busy}>
      {state==='request'?<><p>Enter your sign-in email. If it matches an account, we’ll send a reset link.</p><label>Email address<input type="email" required autoComplete="email" maxLength={320} value={email} onChange={event=>setEmail(event.target.value)} /></label></>:!changed&&<><p className="wallet-note">Use 12–128 characters with uppercase, lowercase, and a number.</p><PasswordField label="New password" value={password} onChange={setPassword} newPassword /><PasswordField label="Confirm new password" value={confirmation} onChange={setConfirmation} newPassword /></>}
      <button className="primary-button" type="submit">{busy?'Please wait…':state==='request'?'Send reset link':changed?'Sign out everywhere':'Reset password'}</button>
    </fieldset></form>}
    {message&&<p role="status" className={failed?'error':'success'}>{message}</p>}
    <button className="text-button" type="button" disabled={busy} onClick={onBack}>Back to sign in</button>
  </section></main>
}
