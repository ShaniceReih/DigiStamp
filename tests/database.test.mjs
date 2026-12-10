import assert from 'node:assert/strict'
import test from 'node:test'
import { database,asRole,fixtureUser,fixtureShop } from './helpers/database.mjs'

test('nonempty legacy data survives the upgrade with identical accounts, balances, receipts and trial expiration',async()=>{
  let legacy
  const db=await database({legacyFixture:async db=>{
    const owner=await fixtureUser(db,'legacy_owner')
    const cashier=await fixtureUser(db,'legacy_cashier')
    const customer=await fixtureUser(db,'legacy_customer')
    const shop=(await db.query("INSERT INTO public.shops(name,qr_code) VALUES('Existing café','existing-cafe') RETURNING id")).rows[0].id
    await db.query("INSERT INTO public.shop_staff(shop_id,user_id,role) VALUES($1,$2,'owner'),($1,$3,'cashier')",[shop,owner,cashier])
    await db.query("UPDATE public.shop_feature_access SET trial_ends_at='2027-01-10T00:00:00Z' WHERE shop_id=$1",[shop])
    const tx=(await asRole(db,'authenticated',cashier,()=>db.query("SELECT * FROM public.award_purchase_stamp($1,$2,'LEGACY-RECEIPT')",[shop,customer]))).rows[0].transaction_id
    await db.query("UPDATE public.purchase_transactions SET created_at='2026-09-15T03:00:00Z' WHERE id=$1",[tx])
    await db.query('UPDATE public.loyalty_accounts SET stamps=7,points=12 WHERE shop_id=$1 AND customer_id=$2',[shop,customer])
    const account=(await db.query('SELECT * FROM public.loyalty_accounts WHERE shop_id=$1 AND customer_id=$2',[shop,customer])).rows[0]
    const profile=(await db.query('SELECT customer_code,username FROM public.profiles WHERE id=$1',[customer])).rows[0]
    legacy={owner,cashier,customer,shop,tx,account,profile}
  }})
  try {
    const account=(await db.query('SELECT * FROM public.loyalty_accounts WHERE id=$1',[legacy.account.id])).rows[0]
    assert.equal(account.stamps,7);assert.equal(account.points,12);assert.equal(account.customer_id,legacy.customer)
    const profile=(await db.query('SELECT customer_code,username FROM public.profiles WHERE id=$1',[legacy.customer])).rows[0]
    assert.deepEqual(profile,legacy.profile)
    const tx=(await db.query('SELECT * FROM public.purchase_transactions WHERE id=$1',[legacy.tx])).rows[0]
    assert.equal(tx.receipt_reference,'LEGACY-RECEIPT')
    assert.equal(new Date(tx.created_at).toISOString(),'2026-09-15T03:00:00.000Z')
    assert.equal(tx.customer_key,account.analytics_key)
    assert.equal(tx.campaign_id,null)
    assert.equal((await db.query('SELECT count(*) AS total FROM public.purchase_transactions')).rows[0].total,1)
    const branch=(await db.query('SELECT * FROM public.branches WHERE id=$1',[tx.branch_id])).rows[0]
    assert.equal(branch.shop_id,legacy.shop);assert.equal(branch.is_primary,true)
    const staff=(await db.query('SELECT branch_id FROM public.shop_staff WHERE user_id=$1',[legacy.cashier])).rows[0]
    assert.equal(staff.branch_id,branch.id)
    const sub=(await asRole(db,'authenticated',legacy.owner,()=>db.query('SELECT public.get_shop_subscription($1) AS subscription',[legacy.shop]))).rows[0].subscription
    assert.equal(sub.kind,'complimentary');assert.equal(sub.plan.key,'premium')
    assert.equal(new Date(sub.ends_at).toISOString(),'2027-01-10T00:00:00.000Z')
  } finally {await db.close()}
})

test('all migrations apply and subscriptions are owner scoped, admin controlled and expire on the server',async()=>{
  const db=await database()
  try {
    const owner=await fixtureUser(db,'fixture_owner')
    const stranger=await fixtureUser(db,'fixture_stranger')
    const admin=await fixtureUser(db,'fixture_admin')
    await db.query('INSERT INTO public.platform_admins(user_id) VALUES($1)',[admin])
    const {shop}=await fixtureShop(db,owner)
    const assign=()=>db.query("SELECT public.admin_assign_subscription($1,'premium','complimentary',NULL,'Campus partnership',0)",[shop])
    await assert.rejects(asRole(db,'authenticated',owner,assign),/Administrator access required/)
    await asRole(db,'authenticated',admin,assign)
    await assert.rejects(asRole(db,'authenticated',admin,assign),/already received/)
    const sub=await asRole(db,'authenticated',owner,()=>db.query('SELECT public.get_shop_subscription($1) AS subscription',[shop]))
    assert.equal(sub.rows[0].subscription.kind,'complimentary')
    assert.equal(sub.rows[0].subscription.plan.monthly_price,1299)
    assert.equal(sub.rows[0].subscription.read_only,false)
    await assert.rejects(asRole(db,'authenticated',stranger,()=>db.query('SELECT public.get_shop_subscription($1)',[shop])),/Business access required/)
    const hidden=await asRole(db,'authenticated',stranger,()=>db.query('SELECT * FROM public.merchant_subscriptions'))
    assert.equal(hidden.rows.length,0)
    await db.query("UPDATE public.merchant_subscriptions SET starts_at=now()-interval '2 months',ends_at=now()-interval '1 month',grace_until=NULL WHERE shop_id=$1",[shop])
    const expired=await asRole(db,'authenticated',owner,()=>db.query('SELECT public.get_shop_subscription($1) AS subscription',[shop]))
    assert.equal(expired.rows[0].subscription.read_only,true)
    assert.deepEqual(expired.rows[0].subscription.features,[])
    await assert.rejects(asRole(db,'authenticated',owner,()=>db.query("SELECT public.consume_security_limit('reauth','fixture')")),/permission denied/)
    const limits=[]
    for(let index=0;index<6;index++)limits.push((await asRole(db,'service_role',null,()=>db.query("SELECT public.consume_security_limit('reauth','fixture') AS allowed"))).rows[0].allowed)
    assert.deepEqual(limits,[true,true,true,true,true,false])
    for(let index=0;index<20;index++) {
      const allowed=await asRole(db,'service_role',null,()=>db.query("SELECT public.consume_security_limit('reauth','legitimate_cashier') AS allowed"))
      assert.equal(allowed.rows[0].allowed,true)
      await asRole(db,'service_role',null,()=>db.query("SELECT public.release_verified_attempt('legitimate_cashier')"))
    }
  } finally { await db.close() }
})

test('verified visits, branch isolation, campaign metrics, feedback, atomic promotions and safe deletion',async()=>{
  const db=await database()
  try {
    const owner=await fixtureUser(db,'cafe_owner')
    const cashier=await fixtureUser(db,'cafe_cashier')
    const otherOwner=await fixtureUser(db,'other_owner')
    const anna=await fixtureUser(db,'customer_anna')
    const ben=await fixtureUser(db,'customer_ben')
    const admin=await fixtureUser(db,'platform_admin')
    await db.query('INSERT INTO public.platform_admins(user_id) VALUES($1)',[admin])
    const {shop,branch}=await fixtureShop(db,owner)
    await fixtureShop(db,otherOwner,'Other business')
    const expiry=new Date(Date.now()+86400000*90).toISOString()
    async function plan(key) {await asRole(db,'authenticated',admin,()=>db.query("SELECT public.admin_assign_subscription($1,$2,'manual',$3,'Isolated regression fixture',0)",[shop,key,expiry]))}
    await plan('gold')
    const {rows:branchResult}=await asRole(db,'authenticated',owner,()=>db.query("SELECT public.save_branch($1,NULL,'Campus branch','Campus road',true) AS id",[shop]))
    const second=branchResult[0].id
    await db.query("INSERT INTO public.shop_staff(shop_id,user_id,role) VALUES($1,$2,'cashier')",[shop,cashier])
    const {rows:campaignResult}=await asRole(db,'authenticated',owner,()=>db.query("SELECT public.save_loyalty_campaign($1,NULL,'Coffee reward',4,true,2,NULL,NULL) AS id",[shop]))
    const campaign=campaignResult[0].id
    await db.query("UPDATE public.rewards SET created_at='2026-09-01T00:00:00Z' WHERE id=$1",[campaign])
    let reference=0
    const award=(customer,location=branch,campaignId=campaign,actor=cashier,receipt='RCPT-'+String(++reference).padStart(5,'0'))=>asRole(db,'service_role',null,()=>db.query('SELECT * FROM public.secure_award_purchase($1,$2,$3,$4,$5,$6)',[actor,shop,location,customer,receipt,campaignId]))
    await assert.rejects(asRole(db,'authenticated',cashier,()=>db.query('SELECT * FROM public.award_purchase_stamp($1,$2,$3)',[shop,anna,'BYPASS-0001'])),/permission denied/)
    await assert.rejects(asRole(db,'authenticated',cashier,()=>db.query('SELECT * FROM public.secure_award_purchase($1,$2,$3,$4,$5,NULL)',[cashier,shop,branch,anna,'BYPASS-0002'])),/permission denied/)
    await assert.rejects(award(anna,second),/not authorized/)
    const past=(await award(anna,branch,null)).rows[0].transaction_id
    const a1=(await award(anna)).rows[0].transaction_id
    const a2=(await award(anna)).rows[0].transaction_id
    const a3=(await award(anna,second,campaign,owner)).rows[0].transaction_id
    const b1=(await award(ben)).rows[0].transaction_id
    const receipt=(await db.query('SELECT receipt_reference FROM public.purchase_transactions WHERE id=$1',[a1])).rows[0].receipt_reference
    await assert.rejects(award(anna,branch,campaign,cashier,' '+receipt.toLowerCase()+' '),/already been credited/)
    for(const [id,date] of [[past,'2026-09-25T02:00:00Z'],[a1,'2026-09-30T16:00:00Z'],[a2,'2026-10-01T16:00:00Z'],[a3,'2026-10-02T16:00:00Z'],[b1,'2026-10-02T02:00:00Z']])await db.query('UPDATE public.purchase_transactions SET created_at=$2 WHERE id=$1',[id,date])
    const report=()=>db.query("SELECT public.merchant_analytics($1,'2026-10-01','2026-10-31') AS report",[shop])
    const analytics=(await asRole(db,'authenticated',owner,report)).rows[0].report
    assert.equal(analytics.current.verified_visits,4)
    assert.equal(analytics.current.stamps_issued,8)
    assert.equal(analytics.current.active_customers,2)
    assert.equal(analytics.current.new_customers,1)
    assert.equal(analytics.current.returning_customers,1)
    assert.equal(analytics.current.repeat_rate,50)
    assert.equal(analytics.current.average_visits,2)
    assert.equal(analytics.current.average_gap_days,1)
    assert.equal(analytics.current.campaigns[0].goals_reached,1)
    assert.equal(analytics.current.campaigns[0].completion_rate,50)
    assert.equal(analytics.current.series.find(row=>row.date==='2026-10-01').visits,1)
    assert.equal(analytics.previous_start,'2026-09-01')
    assert.equal(analytics.branches.reduce((sum,row)=>sum+row.metrics.active_customers,0),3)
    await assert.rejects(asRole(db,'authenticated',cashier,report),/owner access/)
    await assert.rejects(asRole(db,'authenticated',otherOwner,report),/owner access/)
    const permitted=await asRole(db,'authenticated',cashier,()=>db.query('SELECT branch_id FROM public.purchase_transactions'))
    assert.ok(permitted.rows.every(row=>row.branch_id===branch))
    await assert.rejects(asRole(db,'authenticated',ben,()=>db.query("SELECT public.submit_feedback($1,5,'wrong customer')",[a1])),/verified purchases/)
    await asRole(db,'authenticated',anna,()=>db.query("SELECT public.submit_feedback($1,5,'Lovely visit <script>not executable</script>')",[a1]))
    await assert.rejects(asRole(db,'authenticated',anna,()=>db.query("SELECT public.submit_feedback($1,4,'Duplicate')",[a1])),/already been submitted/)
    const feedback=(await asRole(db,'authenticated',owner,()=>db.query("SELECT public.merchant_feedback($1,'2026-01-01',(now() AT TIME ZONE 'Asia/Manila')::date) AS feedback",[shop]))).rows[0].feedback
    assert.equal(feedback.average,5)
    assert.equal(feedback.total,1)
    await asRole(db,'authenticated',owner,()=>db.query('SELECT public.review_feedback($1)',[feedback.rows[0].id]))
    assert.equal((await asRole(db,'authenticated',otherOwner,()=>db.query('SELECT * FROM public.customer_feedback'))).rows.length,0)
    const config={title:'Fixture wheel',color:'#995F2F',paper_color:'#E4D6A9',status:'active',starts_at:'2026-01-01T00:00:00Z',ends_at:expiry,requires_visit:true,max_spins:2,spins_per_visit:1,reward_valid_days:30}
    const prizes=[{name:'Drink add-on',kind:'perk',weight:5000,quantity:1},{name:'Product upgrade',kind:'perk',weight:5000,quantity:1}]
    await assert.rejects(asRole(db,'authenticated',owner,()=>db.query('SELECT public.save_wheel($1,NULL,$2,$3)',[shop,config,[...prizes,{name:'Bad odds',kind:'none',weight:1}]])),/100%/)
    const game=(await asRole(db,'authenticated',owner,()=>db.query('SELECT public.save_wheel($1,NULL,$2,$3) AS id',[shop,config,prizes]))).rows[0].id
    const request='10000000-0000-4000-8000-000000000001'
    const spin=(person,visit,req)=>asRole(db,'authenticated',person,()=>db.query('SELECT public.spin_wheel($1,$2,$3) AS result',[game,visit,req]))
    await assert.rejects(spin(ben,a1,request),/eligible verified/)
    const won=(await spin(anna,a1,request)).rows[0].result
    assert.equal((await spin(anna,a1,request)).rows[0].result.id,won.id)
    await assert.rejects(spin(anna,a1,'10000000-0000-4000-8000-000000000002'),/eligible spins/)
    await spin(ben,b1,'10000000-0000-4000-8000-000000000003')
    await assert.rejects(spin(anna,a2,'10000000-0000-4000-8000-000000000004'),/allocated/)
    assert.equal((await db.query('SELECT sum(awarded_count) AS total FROM public.game_prizes WHERE campaign_id=$1',[game])).rows[0].total,2)
    await asRole(db,'service_role',null,()=>db.query('SELECT public.secure_claim_promotion($1,$2,$3)',[owner,won.id,anna]))
    await assert.rejects(asRole(db,'service_role',null,()=>db.query('SELECT public.secure_claim_promotion($1,$2,$3)',[owner,won.id,anna])),/already claimed/)
    const exported=(await asRole(db,'authenticated',owner,()=>db.query("SELECT public.merchant_export($1,'2026-10-01','2026-10-31','visits') AS report",[shop]))).rows[0].report
    assert.equal(exported.rows.length,4)
    assert.equal(exported.rows[0].timezone,'Asia/Manila')
    assert.equal(JSON.stringify(exported).includes('@example.test'),false)
    const bonusPrizes=[{name:'One bonus stamp',kind:'stamp',stamp_amount:1,weight:5000,quantity:1},{name:'Two bonus stamps',kind:'stamp',stamp_amount:2,weight:5000,quantity:1}]
    const bonus=(await asRole(db,'authenticated',owner,()=>db.query('SELECT public.save_wheel($1,NULL,$2,$3) AS id',[shop,{...config,title:'Bonus stamp regression'},bonusPrizes]))).rows[0].id
    for(const [visit,request] of [[a1,'10000000-0000-4000-8000-000000000005'],[a2,'10000000-0000-4000-8000-000000000006']])await asRole(db,'authenticated',anna,()=>db.query('SELECT public.spin_wheel($1,$2,$3)',[bonus,visit,request]))
    const bonusReport=(await asRole(db,'authenticated',owner,()=>db.query("SELECT public.merchant_analytics($1,date_trunc('month',now() AT TIME ZONE 'Asia/Manila')::date,(now() AT TIME ZONE 'Asia/Manila')::date) AS report",[shop]))).rows[0].report
    assert.equal(bonusReport.current.verified_visits,0)
    assert.equal(bonusReport.current.purchase_stamps,0)
    assert.equal(bonusReport.current.stamps_issued,3)
    const bonusCsv=(await asRole(db,'authenticated',owner,()=>db.query("SELECT public.merchant_export($1,date_trunc('month',now() AT TIME ZONE 'Asia/Manila')::date,(now() AT TIME ZONE 'Asia/Manila')::date,'stamps') AS report",[shop]))).rows[0].report
    assert.equal(bonusCsv.rows.reduce((total,row)=>total+row.stamps,0),3)
    const tied=(await award(ben)).rows[0].transaction_id
    await db.query('UPDATE public.purchase_transactions SET created_at=(SELECT created_at FROM public.purchase_transactions WHERE id=$2) WHERE id=$1',[tied,b1])
    const tiedReport=(await asRole(db,'authenticated',owner,report)).rows[0].report
    assert.equal(tiedReport.current.series.reduce((total,row)=>total+row.first_visits,0),1)
    assert.equal(tiedReport.current.series.reduce((total,row)=>total+row.returning_visits,0),4)
    await plan('basic')
    await assert.rejects(award(ben),/requires Digi Premium/)
    await assert.rejects(asRole(db,'authenticated',owner,()=>db.query("SELECT public.merchant_export($1,'2026-10-01','2026-10-31','visits')",[shop])),/eligible active membership/)
    const basic=(await asRole(db,'authenticated',owner,report)).rows[0].report
    assert.equal(basic.current.campaigns,undefined)
    assert.equal(basic.current.frequency,undefined)
    assert.equal(basic.branches,null)
    await assert.rejects(award(anna,second,campaign,owner),/eligible branch/)
    await assert.rejects(db.query('DELETE FROM auth.users WHERE id=$1',[owner]),/ownership/)
    await db.query("UPDATE auth.users SET email='changed_anna@example.test' WHERE id=$1",[anna])
    await db.query('DELETE FROM auth.users WHERE id=$1',[anna])
    assert.equal((await db.query('SELECT count(*) AS total FROM public.purchase_transactions WHERE customer_id IS NULL')).rows[0].total,4)
    assert.equal((await db.query('SELECT body FROM public.customer_feedback')).rows[0].body,null)
    const snapshots=(await db.query("SELECT count(*) AS total FROM public.audit_events WHERE coalesce(before_data::text,'') LIKE $1 OR coalesce(after_data::text,'') LIKE $1",['%'+anna+'%'])).rows[0].total
    assert.equal(snapshots,0)
    const leakedEmail=(await db.query("SELECT count(*) AS total FROM public.audit_events WHERE coalesce(before_data::text,'') LIKE '%anna@example.test%' OR coalesce(after_data::text,'') LIKE '%anna@example.test%'")).rows[0].total
    assert.equal(leakedEmail,0)
    assert.equal((await asRole(db,'authenticated',owner,report)).rows[0].report.lifetime_customers,2)
    assert.equal((await db.query('SELECT stamps FROM public.loyalty_accounts WHERE customer_id=$1',[ben])).rows[0].stamps,4)
  } finally {await db.close()}
})
