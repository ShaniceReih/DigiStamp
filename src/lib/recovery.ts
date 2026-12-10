// Routing metadata only. The Edge endpoint independently verifies the JWT with
// Auth, its backing session and recent email authentication before any update.
export function recoverySessionMetadata(token:string,now=Date.now()) {
  try {
    const claims=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))
    const id=typeof claims.session_id==='string'&&/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(claims.session_id)?claims.session_id:''
    const freshEmailAuth=!!id&&Array.isArray(claims.amr)&&claims.amr.some((entry:unknown)=>{
      if(!entry||typeof entry!=='object'||!('method' in entry)||!('timestamp' in entry))return false
      return ['otp','recovery'].includes(String(entry.method))&&typeof entry.timestamp==='number'&&Number.isFinite(entry.timestamp)&&entry.timestamp>=now/1000-900&&entry.timestamp<=now/1000+30
    })
    return {id,freshEmailAuth}
  } catch {return {id:'',freshEmailAuth:false}}
}
