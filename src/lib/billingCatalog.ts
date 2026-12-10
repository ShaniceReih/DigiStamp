export type PackageFeature = {name:string;comingSoon?:boolean}
export type BillingPackage = {name:string;monthlyPrice:number;includes?:string;features:PackageFeature[];note?:string}
// Display catalog only. Database entitlements authorize access.
export const billingPackages:BillingPackage[]=[
 {name:'Digi Basic',monthlyPrice:799,features:[{name:'One business location'},{name:'Digital loyalty cards & verified stamps'},{name:'Dual QR verification'},{name:'Custom branding & rewards'},{name:'Customer count, visits, new & returning customers'},{name:'Repeat customer rate & customer feedback'},{name:'Standard technical support'}]},
 {name:'Digi Premium',monthlyPrice:1299,includes:'Digi Basic',features:[{name:'Enhanced customization & multiple loyalty campaigns'},{name:'Visit frequency analysis'},{name:'Loyalty campaign performance'},{name:'Downloadable CSV reports'},{name:'Priority support'}]},
 {name:'Digi Gold',monthlyPrice:1999,includes:'Digi Premium',features:[{name:'Customer inactivity analysis'},{name:'Multi-branch management & analytics'},{name:'Customizable Spin the Wheel campaigns'},{name:'Promotional reward configuration'},{name:'Dedicated merchant support'}]},
]
export const customizationServices=[
 {name:'Advanced business customization',fee:'PHP 1,500 per service'},
 {name:'On-site staff training',fee:'PHP 1,500 per service'},
 {name:'Specialized system configuration',fee:'PHP 1,500 per service'},
]
export function formatPesos(amount:number) {
 return new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP',minimumFractionDigits:0,maximumFractionDigits:0}).format(amount)
}
