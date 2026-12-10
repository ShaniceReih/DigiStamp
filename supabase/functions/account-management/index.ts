import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0'

Deno.serve(async request => {
  const allowedOrigins=(Deno.env.get('APP_ORIGIN')??'').split(',').map(value=>value.trim()).filter(Boolean)
  const origin=request.headers.get('Origin')
  const cors={'Access-Control-Allow-Origin':origin&&allowedOrigins.includes(origin)?origin:allowedOrigins[0]??'',Vary:'Origin','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'}
  const respond=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}})
  if(origin&&!allowedOrigins.includes(origin))return respond({error:'Origin is not allowed'},403)
  if(request.method==='OPTIONS')return new Response('ok',{headers:cors})
  if(request.method!=='POST')return respond({error:'Method not allowed'},405)
  let proofToken:string|undefined
  let service:SupabaseClient|undefined
  try {
    const raw=await request.text()
    if(raw.length>16000)return respond({error:'Request is too large'},413)
    const body=JSON.parse(raw)
    const url=Deno.env.get('SUPABASE_URL')!
    const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const publicKey=Deno.env.get('SUPABASE_ANON_KEY')!
    service=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
    const limiterKeys=new Map<string,string>()
    async function limited(scope:string,key:string) {
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret+':'+key))
      const hashed=Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('')
      limiterKeys.set(scope+':'+key,hashed)
      const result=await service!.rpc('consume_security_limit',{p_scope:scope,p_key:hashed})
      if(result.error)throw new Error('Security checks are unavailable. Please try again later.')
      return result.data===true
    }
    if(body.action==='recover_password') {
      const email=typeof body.email==='string'?body.email.trim().toLowerCase():''
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>320)return respond({error:'Enter a valid email address'},400)
      if(!allowedOrigins[0])return respond({error:'Account recovery is not configured. Contact your DigiStamp administrator.'},503)
      const ip=request.headers.get('cf-connecting-ip')??request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()??'unknown'
      const allowed=await limited('recovery_email',email)
      const ipAllowed=await limited('recovery_ip',ip)
      // Keep the response identical for unknown accounts, throttling and provider rejection.
      if(allowed&&ipAllowed)await service.auth.resetPasswordForEmail(email,{redirectTo:new URL('/?recovery=1',allowedOrigins[0]).toString()})
      return respond({success:true,message:'If an account matches that email, a reset link will be sent. Check your inbox and spam folder.'})
    }
    const authorization=request.headers.get('Authorization')??''
    if(!authorization.startsWith('Bearer '))return respond({error:'Sign in to continue'},401)
    const jwt=authorization.slice(7)
    const {data:{user},error:authError}=await service.auth.getUser(jwt)
    if(authError||!user)return respond({error:'Your session is invalid. Sign in again.'},401)
    let sessionId:string
    try {sessionId=JSON.parse(atob(jwt.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).session_id} catch {return respond({error:'Sign in again to continue'},401)}
    if(typeof sessionId!=='string'||!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(sessionId))return respond({error:'Sign in again to continue'},401)
    const session=await service.rpc('is_verified_session',{p_session_id:sessionId,p_user_id:user.id})
    if(session.error||session.data!==true)return respond({error:'This session has ended. Sign in again.'},401)
    const scoped=createClient(url,publicKey,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
    async function updateAuthenticatedUser(attributes:{email?:string;password?:string},redirect?:string) {
      // auth.updateUser requires an SDK-managed session; a forwarded Authorization
      // header alone does not create one. Use Auth's user endpoint with the
      // already-verified bearer token, never an administrative email/password write.
      const endpoint=new URL('/auth/v1/user',url)
      if(redirect)endpoint.searchParams.set('redirect_to',redirect)
      const response=await fetch(endpoint,{method:'PUT',headers:{apikey:publicKey,Authorization:authorization,'Content-Type':'application/json'},body:JSON.stringify(attributes)})
      if(!response.ok){const failure=await response.json().catch(()=>({}));throw new Error(failure.msg??failure.message??'The account update could not be completed. Request a fresh link or sign in again.')}
    }
    async function audit(action:string,shop:string|null=null,details:Record<string,unknown>={}) {
      const result=await service!.rpc('record_security_event',{p_actor:user!.id,p_shop_id:shop,p_action:action,p_details:details})
      if(result.error)throw new Error('Could not record this security action. Please retry.')
    }
    async function reauthenticate() {
      if(!await limited('reauth',user!.id))throw new Error('Too many verification attempts. Wait up to 10 minutes before trying again.')
      if(typeof body.password!=='string'||!body.password||body.password.length>1024||!user!.email)throw new Error('Enter your current password')
      const isolated=createClient(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
      const result=await isolated.auth.signInWithPassword({email:user!.email,password:body.password})
      proofToken=result.data?.session?.access_token
      if(result.error||result.data?.user?.id!==user!.id||!proofToken) {
        await audit('REAUTH_DENIED')
        if(result.error?.status===429)throw new Error('The authentication service is limiting requests. Please wait before trying again.')
        if(result.error?.status&&result.error.status>=500)throw new Error('Password verification is temporarily unavailable. Please try again later.')
        throw new Error('Password verification failed. Check your current password.')
      }
      const release=await service!.rpc('release_verified_attempt',{p_key:limiterKeys.get('reauth:'+user!.id)})
      if(release.error)throw new Error('Security checks are unavailable. Please retry later.')
    }
    const target=typeof body.user_id==='string'&&/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(body.user_id)?body.user_id:null
    async function removePhoto(id:string) {
      const {error}=await service!.storage.from('profile-photos').remove([id+'/profile.jpg'])
      if(error)throw new Error('Could not remove the profile photo. Please retry account deletion.')
    }
    if(body.action==='award_stamp') {
      await reauthenticate()
      const result=await service.rpc('secure_award_purchase',{p_actor:user.id,p_shop_id:body.shop_id,p_branch_id:body.branch_id,p_customer:body.customer,p_receipt:body.receipt,p_campaign_id:body.campaign_id??null})
      if(result.error){await audit('STAMP_DENIED',null,{reason:result.error.message});throw result.error}
      return respond({success:true,transaction:result.data?.[0]})
    }
    if(body.action==='claim_prize') {
      await reauthenticate()
      const result=await service.rpc('secure_claim_promotion',{p_actor:user.id,p_spin_id:body.spin_id,p_customer:body.customer})
      if(result.error)throw result.error
      return respond({success:true,message:'Promotional reward claimed.'})
    }
    if(body.action==='change_email') {
      if(Deno.env.get('SECURE_EMAIL_CHANGE_ENABLED')!=='true')return respond({error:'Email changes are not configured. Contact your DigiStamp administrator.'},503)
      const email=typeof body.email==='string'?body.email.trim():''
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>320)return respond({error:'Enter a valid email address'},400)
      if(email.toLowerCase()===user.email?.toLowerCase())return respond({error:'Enter a different email address'},400)
      await reauthenticate()
      await audit('EMAIL_CHANGE_REQUEST')
      await updateAuthenticatedUser({email},allowedOrigins[0])
      return respond({success:true,message:'Change requested. Confirm the links sent to your current and new email addresses. Your sign-in email remains unchanged until both confirmations.'})
    }
    if(body.action==='finish_password_reset') {
      const claims=JSON.parse(atob(jwt.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))
      const seconds=Date.now()/1000
      if(!Array.isArray(claims.amr)||!claims.amr.some((entry:{method?:string;timestamp?:number})=>['otp','recovery'].includes(entry.method??'')&&typeof entry.timestamp==='number'&&entry.timestamp>=seconds-900&&entry.timestamp<=seconds+30))return respond({error:'Use a fresh password reset link. This recovery session has expired.'},403)
      const password=typeof body.new_password==='string'?body.new_password:''
      if(password.length<12||password.length>128||!/[a-z]/.test(password)||!/[A-Z]/.test(password)||!/[0-9]/.test(password))return respond({error:'Use 12–128 characters with uppercase, lowercase and a number'},400)
      await audit('PASSWORD_RESET',null,{status:'requested'})
      await updateAuthenticatedUser({password})
      const logout=await service.auth.admin.signOut(jwt,'global').catch(()=>({error:true}))
      if(logout.error)return respond({success:false,password_changed:true,error:'Password changed, but session revocation failed. Use Sign out everywhere and retry.'},503)
      return respond({success:true,message:'Password reset. Sign in with your new password.'})
    }
    if(body.action==='delete_self') {
      if(body.confirmation!=='DELETE')return respond({error:'Type DELETE to confirm'},400)
      await reauthenticate()
      const check=await scoped.rpc('check_account_deletion',{p_user_id:user.id})
      if(check.error)throw check.error
      await audit('DELETE_REQUEST')
      const logout=await service.auth.admin.signOut(jwt,'global')
      if(logout.error)throw new Error('Could not revoke active sessions. Account was not deleted.')
      await removePhoto(user.id)
      const result=await service.auth.admin.deleteUser(user.id)
      if(result.error)throw result.error
      return respond({success:true})
    }
    const admin=await scoped.rpc('is_platform_admin')
    if(admin.error||admin.data!==true)return respond({error:'Administrator access required'},403)
    const reason=typeof body.reason==='string'?body.reason.trim():''
    if(reason.length<5||reason.length>500)return respond({error:'Enter an audit reason (5–500 characters)'},400)
    const email=typeof body.email==='string'?body.email.trim():''
    async function adminAudit(action:string,id:string|null=target) {
      const result=await scoped.rpc('admin_record_account_action',{p_target:id,p_action:action,p_details:{email},p_reason:reason})
      if(result.error)throw result.error
    }
    if(body.action==='delete_user'&&target) {
      if(body.confirmation!=='DELETE')return respond({error:'Type DELETE to confirm'},400)
      await reauthenticate()
      const check=await scoped.rpc('check_account_deletion',{p_user_id:target})
      if(check.error)throw check.error
      await adminAudit('DELETE_REQUEST')
      await removePhoto(target)
      const result=await service.auth.admin.deleteUser(target)
      if(result.error)throw result.error
      return respond({success:true})
    }
    if(body.action==='update_email')return respond({error:'The account owner must verify their password and request an email change in Account settings.'},400)
    if(body.action==='invite_user') {
      const username=typeof body.username==='string'?body.username.trim().toLowerCase():''
      const name=typeof body.full_name==='string'?body.full_name.trim():''
      if(!name||name.length>120||!/^[a-z][a-z0-9_]{2,39}$/.test(username)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>320)return respond({error:'Enter a full name, valid username, and email'},400)
      const available=await scoped.rpc('username_available',{p_username:username})
      const exists=await service.from('profiles').select('id').eq('username',username).maybeSingle()
      if(available.error||available.data!==true||exists.error||exists.data)return respond({error:'This username is taken, reserved, or could not be verified'},400)
      await adminAudit('INVITE_REQUEST',null)
      const result=await service.auth.admin.inviteUserByEmail(email,{data:{full_name:name,username},redirectTo:allowedOrigins[0]})
      if(result.error)throw result.error
      await adminAudit('INVITED',result.data.user?.id??null)
      return respond({success:true,message:'Invitation sent. Assign staff or admin access separately.'})
    }
    return respond({error:'Unknown account action'},400)
  } catch(error) {
    return respond({error:error&&typeof error==='object'&&'message' in error?String(error.message):'Account request failed'},400)
  } finally {
    if(proofToken&&service)await service.auth.admin.signOut(proofToken,'local').catch(()=>{})
  }
})
