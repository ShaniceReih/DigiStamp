import { billingPackages,customizationServices,formatPesos } from './lib/billingCatalog'
import type { Plan } from './lib/subscriptions'
export default function BillingPackages({plans=[]}:{plans?:Plan[]}) {
 return <section className="billing-packages" aria-labelledby="billing-packages-title"><h3 id="billing-packages-title">Compare memberships</h3>
 <div className="billing-plan-list">{billingPackages.map(plan=>{
 const configured=plans.find(item=>item.name===plan.name)
 return <article className="billing-package" key={plan.name} aria-label={plan.name+' package'}><div className="billing-package-heading"><h4>{plan.name}</h4><p><strong>{formatPesos(configured?.monthly_price??plan.monthlyPrice)}</strong><span>per month</span></p></div>
 {plan.includes&&<p className="billing-note">Everything in {plan.includes}, plus:</p>}
 <ul className="billing-inclusions">{plan.features.map(feature=><li key={feature.name}>{feature.name}</li>)}</ul>
 {configured&&<p className="billing-note">{configured.branch_limit} location(s) · {configured.campaign_limit} active loyalty campaign(s).</p>}
 </article>})}</div>
 <details className="billing-services"><summary>Optional one-time services</summary><dl>{customizationServices.map(service=><div key={service.name}><dt>{service.name}</dt><dd>{service.fee}</dd></div>)}</dl></details>
 <p className="billing-note">Standard onboarding and basic customization are included. Membership assignments are managed by a DigiStamp administrator. Online payments are not connected.</p>
 </section>
}
