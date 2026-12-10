import { mkdir,writeFile } from 'node:fs/promises'

const email=/^[^\s@]+@[^\s@]+\.[^\s@]+$/
for(const name of ['EMAIL_FROM_ADDRESS','EMAIL_REPLY_TO'])if(process.env[name]&&!email.test(process.env[name]))throw new Error(name+' must be a valid address owned by your organization')
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const reply=process.env.EMAIL_REPLY_TO?.trim()
const templates=[
 ['confirmation','Confirm your DigiStamp account','Confirm your email','Confirm this address to finish creating your DigiStamp account.','Confirm email'],
 ['invite','Your DigiStamp invitation','You are invited','Accept your invitation to access DigiStamp.','Accept invitation'],
 ['magic_link','Your DigiStamp sign-in link','Sign in to DigiStamp','Use this secure link to sign in.','Sign in'],
 ['recovery','Reset your DigiStamp password','Reset your password','Open this secure, single-use link to choose a new password. If you did not request this, ignore this email.','Reset password'],
 ['email_change','Confirm your DigiStamp email change','Confirm email change','Confirm this change from both your current and new inboxes. Your sign-in email changes only after the required confirmations.','Confirm email change'],
 ['reauthentication','Your DigiStamp verification code','Verify your account','Use this one-time code to confirm your account action.',''],
 ['password_changed_notification','Your DigiStamp password changed','Password changed','Your account password was changed. If you did not make this change, secure your account and contact your DigiStamp administrator.',''],
 ['email_changed_notification','Your DigiStamp email changed','Email changed','Your account sign-in email was changed. If you did not make this change, secure your account and contact your DigiStamp administrator.',''],
]
await mkdir(new URL('../supabase/templates/',import.meta.url),{recursive:true})
await mkdir(new URL('../emails/',import.meta.url),{recursive:true})
const manifest={sender_name:process.env.EMAIL_SENDER_NAME||'DigiStamp',from_address:process.env.EMAIL_FROM_ADDRESS||null,reply_to:reply||null,templates:[]}
for(const [key,subject,title,copy,action] of templates) {
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(subject)}</title></head><body style="margin:0;background:#f4f2ec;color:#3e3026;font-family:Manrope,Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e5ddd1;border-radius:12px"><tr><td style="padding:32px"><p style="font-family:Fraunces,Georgia,serif;font-size:28px;color:#622B14;margin:0 0 28px">DigiStamp</p><h1 style="font-size:22px;line-height:1.4;color:#622B14">${escape(title)}</h1><p style="font-size:15px;line-height:1.8">${escape(copy)}</p>${action?`<p style="margin:28px 0"><a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#995F2F;color:#ffffff;padding:14px 22px;border-radius:8px;text-decoration:none;font-weight:bold">${escape(action)}</a></p><p style="font-size:13px;line-height:1.7">This link expires and can be used once. Request a new link if it no longer works.</p>`:key==='reauthentication'?'<p style="font-size:28px;color:#622B14;letter-spacing:4px">{{ .Token }}</p>':''}<hr style="border:0;border-top:1px solid #e5ddd1;margin:28px 0"><p style="font-size:12px;line-height:1.8;color:#6c6259">${reply?`Questions? <a style="color:#622B14" href="mailto:${escape(reply)}">Contact your DigiStamp team</a>.`:'For help, contact your DigiStamp administrator.'}</p></td></tr></table></td></tr></table></body></html>\n`
 await writeFile(new URL('../supabase/templates/'+key+'.html',import.meta.url),html)
 manifest.templates.push({key,subject,path:'supabase/templates/'+key+'.html'})
}
await writeFile(new URL('../emails/templates.json',import.meta.url),JSON.stringify(manifest,null,2)+'\n')
console.log('Built '+templates.length+' branded email templates. SMTP and Reply-To headers must be configured with your verified provider.')
