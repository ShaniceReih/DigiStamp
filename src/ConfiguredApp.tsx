import { lazy,Suspense } from 'react'
const App=lazy(()=>import('./App'))
export default function ConfiguredApp() {
  const configured=!!import.meta.env.VITE_SUPABASE_URL&&!!import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  return configured?<Suspense fallback={<main className="page"><p role="status">Loading DigiStamp…</p></main>}><App /></Suspense>:<main className="page"><section className="auth-card"><h1>DigiStamp is unavailable</h1><p>This site is awaiting service configuration. Please contact your DigiStamp administrator.</p></section></main>
}
