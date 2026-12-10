import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import ts from 'typescript'

const source = fs.readFileSync(new URL('../supabase/functions/account-management/index.ts', import.meta.url),'utf8').replace(/^import[^\n]*\n/, '')
const compiled = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText
const userId='70000000-0000-0000-0000-000000000001'
const targetId='70000000-0000-0000-0000-000000000002'

function endpoint({admin=false,invalid=false,blocked=false,photoCleanupFailed=false,wrongPassword=false,revoked=false,rateLimited=false,recoveryFailed=false,recovery=false,oldRecovery=false}={}) {
  let handler
  const calls=[]
  const service={rpc:async(name,args)=>{calls.push({rpc:name,args});return {data:name==='is_verified_session'?!revoked:name==='consume_security_limit'?!rateLimited:name==='secure_award_purchase'?[{transaction_id:'verified-transaction',total_stamps:1}]:null,error:null}},storage:{from:bucket=>({remove:async paths=>{calls.push({action:'remove_photo',bucket,paths});return {error:photoCleanupFailed?{message:'storage unavailable'}:null}}})},auth:{getUser:async _token=>({data:{user:invalid?null:{id:userId,email:'caller@example.test'}},error:invalid?{message:'invalid'}:null}),resetPasswordForEmail:async(email,options)=>{calls.push({action:'recover',email,options});return {error:recoveryFailed?{message:'unknown account'}:null}},admin:{
    signOut:async(token,scope)=>{calls.push({action:'signout',token,scope});return {error:null}},
    deleteUser:async id=>{calls.push({action:'delete',id});return {error:null}},
    updateUserById:async(id,data)=>{calls.push({action:'email',id,data});return {error:null}},
    inviteUserByEmail:async(email,data)=>{calls.push({action:'invite',email,data});return {data:{user:{id:targetId}},error:null}},
  },signInWithOtp:async()=>({error:null})},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:null,error:null})})})})}
  const scoped={rpc:async(name,args)=>{
    calls.push({rpc:name,args})
    if(name==='is_platform_admin')return {data:admin,error:null}
    if(name==='check_account_deletion')return {error:blocked?{message:'Transfer café ownership first'}:null}
    if(name==='username_available')return {data:true,error:null}
    return {data:null,error:null}
  }}
  const isolated={auth:{signInWithPassword:async(credentials)=>{calls.push({action:'verify',email:credentials.email});return {data:{user:wrongPassword?null:{id:userId},session:wrongPassword?null:{access_token:'short-lived-proof'}},error:wrongPassword?{message:'wrong password'}:null}}}}
  const deno={env:{get:key=>key==='SUPABASE_SERVICE_ROLE_KEY'?'service-test-key':key==='SUPABASE_URL'?'https://fixture.supabase.test':key==='APP_ORIGIN'?'https://app.example.test':key==='SECURE_EMAIL_CHANGE_ENABLED'?'true':'test'},serve:callback=>{handler=callback}}
  const authFetch=async(url,options)=>{assert.equal(url.pathname,'/auth/v1/user');assert.equal(options.method,'PUT');assert.equal(options.headers.apikey,'test');assert.ok(options.headers.Authorization.startsWith('Bearer '));calls.push({action:'scoped_update',data:JSON.parse(options.body),redirect:url.searchParams.get('redirect_to')});return new Response(JSON.stringify({id:userId}),{status:200,headers:{'Content-Type':'application/json'}})}
  new Function('Deno','createClient','exports','fetch',compiled)(deno,(_url,key,options)=>key==='service-test-key'?service:options?.global?scoped:isolated,{},authFetch)
  const jwt='e30.'+Buffer.from(JSON.stringify({sub:userId,session_id:targetId,amr:[{method:recovery?'otp':'password',timestamp:Math.floor(Date.now()/1000)-(oldRecovery?1000:0)}]})).toString('base64url')+'.verified'
  return {calls,request:async(body,auth=true)=>handler(new Request('https://example.test/function',{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+jwt}:{})},body:JSON.stringify({password:'FixturePassword1',...body})}))}
}

test('missing or invalid credentials cannot perform account operations',async()=>{
  const missing=endpoint();assert.equal((await missing.request({action:'delete_self',confirmation:'DELETE'},false)).status,401);assert.equal(missing.calls.length,0)
  const invalid=endpoint({invalid:true});assert.equal((await invalid.request({action:'delete_self',confirmation:'DELETE'})).status,401)
})
test('self deletion ignores supplied target IDs and requires explicit confirmation',async()=>{
  const server=endpoint()
  assert.equal((await server.request({action:'delete_self',confirmation:'no',user_id:targetId})).status,400)
  assert.equal((await server.request({action:'delete_self',confirmation:'DELETE',user_id:targetId})).status,200)
  assert.deepEqual(server.calls.filter(call=>call.action==='delete'),[{action:'delete',id:userId}])
  assert.deepEqual(server.calls.find(call=>call.action==='remove_photo'),{action:'remove_photo',bucket:'profile-photos',paths:[`${userId}/profile.jpg`]})
  assert.ok(server.calls.findIndex(call=>call.action==='remove_photo')<server.calls.findIndex(call=>call.action==='delete'))
})
test('ownership and last-admin guards block deletion before the Auth API',async()=>{
  const server=endpoint({blocked:true})
  assert.equal((await server.request({action:'delete_self',confirmation:'DELETE'})).status,400)
  assert.equal(server.calls.some(call=>call.action==='delete'),false)
  assert.equal(server.calls.some(call=>call.action==='remove_photo'),false)
})
test('customers cannot use admin account operations',async()=>{
  for(const action of ['delete_user','update_email','invite_user']){
    const server=endpoint();assert.equal((await server.request({action,user_id:targetId,confirmation:'DELETE',reason:'test change'})).status,403)
    assert.equal(server.calls.some(call=>call.action),false)
  }
})
test('admin cannot bypass the account-owner email verification workflow',async()=>{
  const server=endpoint({admin:true})
  assert.equal((await server.request({action:'update_email',user_id:targetId,email:'new@example.test',reason:'Requested email correction'})).status,400)
  assert.equal(server.calls.some(call=>call.action==='email'),false)
})
test('admin user deletion still requires typed confirmation and an audit reason',async()=>{
  const server=endpoint({admin:true})
  assert.equal((await server.request({action:'delete_user',user_id:targetId,confirmation:'DELETE',reason:''})).status,400)
  assert.equal((await server.request({action:'delete_user',user_id:targetId,confirmation:'no',reason:'Delete test user'})).status,400)
  assert.equal((await server.request({action:'delete_user',user_id:targetId,confirmation:'DELETE',reason:'Delete test user'})).status,200)
  assert.ok(server.calls.some(call=>call.action==='delete'&&call.id===targetId))
  assert.deepEqual(server.calls.find(call=>call.action==='remove_photo').paths,[`${targetId}/profile.jpg`])
})

test('photo cleanup failure prevents Auth deletion and can be retried',async()=>{
  const server=endpoint({photoCleanupFailed:true})
  assert.equal((await server.request({action:'delete_self',confirmation:'DELETE'})).status,400)
  assert.equal(server.calls.some(call=>call.action==='delete'),false)
})

test('wrong passwords, revoked sessions and throttled callers cannot issue stamps or delete accounts',async()=>{
  for(const config of [{wrongPassword:true},{revoked:true},{rateLimited:true}]) {
    for(const action of ['award_stamp','delete_self','change_email','claim_prize']) {
      const server=endpoint(config)
      const response=await server.request({action,confirmation:'DELETE',email:'new@example.test',shop_id:targetId,branch_id:targetId,customer:targetId,receipt:'RCPT-1000'})
      assert.ok(response.status>=400)
      assert.equal(server.calls.some(call=>call.rpc==='secure_award_purchase'||call.action==='delete'||call.action==='scoped_update'),false)
    }
  }
})

test('promotional claims require password verification and pass the verified staff identity to the private RPC',async()=>{
  const server=endpoint()
  assert.equal((await server.request({action:'claim_prize',user_id:targetId,spin_id:targetId,customer:'DS-000001'})).status,200)
  const claim=server.calls.find(call=>call.rpc==='secure_claim_promotion')
  assert.equal(claim.args.p_actor,userId)
  assert.equal(claim.args.p_spin_id,targetId)
  assert.equal(claim.args.p_customer,'DS-000001')
  assert.ok(server.calls.findIndex(call=>call.action==='verify')<server.calls.findIndex(call=>call.rpc==='secure_claim_promotion'))
})

test('stamp issuance uses the verified actor and destroys the isolated password-check session',async()=>{
  const server=endpoint()
  assert.equal((await server.request({action:'award_stamp',user_id:targetId,shop_id:targetId,branch_id:targetId,customer:'DS-000001',receipt:'RCPT-1000'})).status,200)
  assert.equal(server.calls.find(call=>call.rpc==='secure_award_purchase').args.p_actor,userId)
  assert.ok(server.calls.some(call=>call.action==='signout'&&call.token==='short-lived-proof'&&call.scope==='local'))
  assert.equal(JSON.stringify(server.calls).includes('FixturePassword1'),false)
})

test('recovery is generic for existing, missing and throttled accounts and fixes the redirect origin',async()=>{
  const messages=[]
  for(const config of [{},{recoveryFailed:true},{rateLimited:true}]) {
    const server=endpoint(config)
    const response=await server.request({action:'recover_password',email:'someone@example.test',redirectTo:'https://attacker.example'},false)
    assert.equal(response.status,200)
    messages.push(await response.json())
    const sent=server.calls.find(call=>call.action==='recover')
    if(sent)assert.equal(sent.options.redirectTo,'https://app.example.test/?recovery=1')
    if(config.rateLimited)assert.equal(sent,undefined)
  }
  assert.deepEqual(messages[0],messages[1]);assert.deepEqual(messages[0],messages[2])
})

test('email changes reauthenticate the current user and use the confirmation workflow',async()=>{
  const server=endpoint()
  assert.equal((await server.request({action:'change_email',user_id:targetId,email:'new@example.test'})).status,200)
  assert.deepEqual(server.calls.find(call=>call.action==='scoped_update').data,{email:'new@example.test'})
  assert.equal(server.calls.find(call=>call.action==='verify').email,'caller@example.test')
  assert.equal(server.calls.some(call=>call.action==='email'),false)
})

test('password reset validates strength and revokes all refresh sessions',async()=>{
  const server=endpoint({recovery:true})
  assert.equal((await server.request({action:'finish_password_reset',new_password:'short'})).status,400)
  assert.equal(server.calls.some(call=>call.action==='scoped_update'),false)
  assert.equal((await server.request({action:'finish_password_reset',new_password:'NewFixturePassword1'})).status,200)
  assert.ok(server.calls.some(call=>call.action==='signout'&&call.scope==='global'))
  for(const config of [{},{recovery:true,oldRecovery:true}]) {
    const stale=endpoint(config)
    assert.equal((await stale.request({action:'finish_password_reset',new_password:'NewFixturePassword1'})).status,403)
    assert.equal(stale.calls.some(call=>call.action==='scoped_update'),false)
  }
})
