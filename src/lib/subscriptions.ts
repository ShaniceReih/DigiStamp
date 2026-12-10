import type { FeatureAccess } from './loyalty'

export type Plan = {key:string;name:string;monthly_price:number;features:string[];branch_limit:number;campaign_limit:number}
export type Subscription = {id:string;kind:'complimentary'|'manual'|'paid';status:string;starts_at:string;ends_at:string|null;grace_until:string|null;features:string[];plan:Plan;read_only:boolean}
export type Branch = {id:string;shop_id:string;name:string;address:string;is_primary:boolean;is_active:boolean}

export function entitled(subscription:Subscription|null,feature:string,write=false,now=Date.now()) {
  if(!subscription||subscription.status!=='active'||!Number.isFinite(Date.parse(subscription.starts_at))||Date.parse(subscription.starts_at)>now)return false
  const end=subscription.ends_at===null?Infinity:Date.parse(subscription.ends_at)
  const grace=!write&&subscription.grace_until?Date.parse(subscription.grace_until):-Infinity
  return subscription.features.includes(feature)&&(end>now||grace>now)
}

export function subscriptionStatus(subscription:Subscription|null,now=Date.now()):{state:string;label:string;description:string} {
  if(!subscription)return {state:'unassigned',label:'Not assigned',description:'No membership has been assigned. Ask your DigiStamp administrator to set up access.'}
  if(subscription.status!=='active')return {state:subscription.status,label:subscription.status==='cancelled'?'Cancelled':'Previous membership',description:'This membership has ended. Ask your DigiStamp administrator to restore access. Your existing records are preserved.'}
  const start=Date.parse(subscription.starts_at),end=subscription.ends_at===null?Infinity:Date.parse(subscription.ends_at)
  if(!Number.isFinite(start)||Number.isNaN(end))return {state:'unknown',label:'Needs review',description:'Membership dates could not be verified. Ask your DigiStamp administrator to review access.'}
  if(start>now)return {state:'scheduled',label:'Scheduled',description:'This membership has not started yet. Your existing records are preserved.'}
  if(end>now)return {state:'active',label:'Active',description:subscription.kind==='complimentary'?'Your complimentary membership is active. No payment is required.':'Your membership is active.'}
  if(subscription.grace_until&&Date.parse(subscription.grace_until)>now)return {state:'grace',label:'Read-only grace',description:'Your membership has expired. Eligible reports remain available during grace; new purchases and configuration changes are paused.'}
  return {state:'expired',label:'Expired',description:'Your membership has expired. Ask your DigiStamp administrator to restore access. Your existing records are preserved.'}
}

export function customizationAccess(subscription:Subscription|null,now=Date.now()):FeatureAccess|null {
  if(!subscription)return null
  return {status:subscription.kind==='complimentary'&&entitled(subscription,'custom_branding',true,now)?'trial':entitled(subscription,'custom_branding',true,now)?'active':'disabled',trial_ends_at:subscription.ends_at??'',features:subscription.features}
}

export const featureLabels:Record<string,string>={
  loyalty_read:'Digital loyalty cards',stamp_awarding:'Verified stamps & dual QR',custom_branding:'Business branding',custom_rewards:'Custom rewards',analytics_basic:'Customer retention overview',feedback:'Customer feedback',enhanced_customization:'Enhanced customization',multiple_campaigns:'Multiple loyalty campaigns',analytics_frequency:'Visit frequency analysis',analytics_campaigns:'Campaign performance',csv_reports:'CSV reports',analytics_inactivity:'Customer inactivity',analytics_branches:'Branch comparisons',branch_management:'Branch management',mini_games:'Spin the Wheel',advanced_promotions:'Promotional reward configuration',
}
