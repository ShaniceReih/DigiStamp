
import { lazy, Suspense, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import './App.css'
import './features.css'
import DigiStampHome from './DigiStampHome'
const ShopVisit=lazy(()=>import('./ShopVisit'))
import WelcomeScreen from './WelcomeScreen'
import UsernameField from './UsernameField'
import ProfileAvatar from './ProfileAvatar'
import { profilePhotoUrl } from './lib/profilePhoto'
import { useProfileRevision } from './lib/profileUpdates'
import { normalizeUsername, usernameError } from './lib/usernames'
import PasswordRecovery from './PasswordRecovery'
import { passwordError } from './lib/accountSecurity'
import { recoverySessionMetadata } from './lib/recovery'



type Mode = 'login' | 'signup'
const AdminPanel = lazy(() => import('./AdminPanel'))
const AccountSettings = lazy(() => import('./AccountSettings'))

function App() {
  const [recovery,setRecovery]=useState<'request'|'link'|'ready'|'invalid'|null>(()=>{
    const params=new URLSearchParams(location.search)
    const hash=new URLSearchParams(location.hash.slice(1))
    return params.has('recovery')||hash.get('type')==='recovery'||hash.has('error') ? (params.has('error')||hash.has('error')?'invalid':'link') : null
  })
  const [mode, setMode] = useState<Mode>('signup')
  const [showWelcome, setShowWelcome] = useState(true)
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(true)
  const [loading, setLoading] = useState(false)

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const [username, setUsername] = useState('')
  const [screen, setScreen] = useState<'app' | 'settings' | 'admin'>('app')
  const [profileName, setProfileName] = useState('')
  const profileRevision = useProfileRevision()
  const [avatarPath, setAvatarPath] = useState<string | null>(null)
  const [avatarImage, setAvatarImage] = useState<{owner:string | undefined;path:string | null;url:string | null} | null>(null)
  const avatarUrl = avatarImage?.owner === user?.id && avatarImage?.path === avatarPath ? avatarImage?.url ?? null : null
  const [photoVersion, setPhotoVersion] = useState(0)
  useEffect(() => {
    let active = true
    const refresh = () => { void profilePhotoUrl(avatarPath).then(url=>{if(active)setAvatarImage({owner:user?.id,path:avatarPath,url})}).catch(()=>{if(active)setAvatarImage(null)}) }
    refresh()
    const timer = setInterval(refresh,50*60*1000)
    return ()=>{active=false;clearInterval(timer)}
  },[avatarPath,photoVersion,user?.id])
  useEffect(() => { window.scrollTo({ top:0, behavior:'instant' }) }, [screen])

  
const shopSlug = new URLSearchParams(
  window.location.search
).get('shop')

  useEffect(() => {
    let active = true

    supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return
      if (!error) setUser(data.user)
      setChecking(false)
    }).catch(() => {
      if (active) setChecking(false)
    })

    const { data: { subscription } } =
      supabase.auth.onAuthStateChange((_event, session) => {
        if (active) {
          if(session) {
            const metadata=recoverySessionMetadata(session.access_token)
            const query=new URLSearchParams(location.search),hash=new URLSearchParams(location.hash.slice(1))
            const requested=query.has('recovery')||hash.get('type')==='recovery'
            const invalid=query.has('error')||hash.has('error')
            const restored=!!metadata.id&&sessionStorage.getItem('digistamp-recovery-session')===metadata.id
            // Auth may consume the URL before React mounts. INITIAL_SESSION then
            // carries the same fresh email proof even if PASSWORD_RECOVERY was missed.
            if(!invalid&&metadata.freshEmailAuth&&(_event==='PASSWORD_RECOVERY'||(_event==='INITIAL_SESSION'&&(requested||restored)))) {
              sessionStorage.setItem('digistamp-recovery-session',metadata.id)
              setRecovery('ready')
              const clean=new URL(location.href);clean.hash='';clean.searchParams.delete('code');history.replaceState(null,'',clean)
            }
          }
          setUser(session?.user ?? null)
          if (!session) { setScreen('app'); setProfileName('') }
          setChecking(false)
        }
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(()=>{
    if(recovery!=='link')return
    const timer=setTimeout(()=>setRecovery(current=>current==='link'?'invalid':current),8000)
    return ()=>clearTimeout(timer)
  },[recovery])

  useEffect(() => {
    let active = true
    if (user?.id) void Promise.resolve(supabase.rpc('get_my_account')).then(({ data }) => { if (active) {setProfileName(data?.full_name ?? '');setAvatarPath(data?.avatar_path ?? null)} }).catch(() => {})
    return () => { active = false }
  }, [user?.id,profileRevision])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return

    setMessage('')
    setIsError(false)

    if (mode === 'signup') {
      if (usernameError(username)) { setMessage(usernameError(username)); setIsError(true); return }
      if (!fullName.trim()) {
        setMessage('Please enter your full name.')
        setIsError(true)
        return
      }

      if (passwordError(password)) {
        setMessage(passwordError(password))
        setIsError(true)
        return
      }

      if (password !== confirmPassword) {
        setMessage('Your passwords do not match.')
        setIsError(true)
        return
      }
    }

    setLoading(true)

    try {
      if (mode === 'signup') {
        const availability = await supabase.rpc('username_available', { p_username: normalizeUsername(username) })
        if (availability.error) throw availability.error
        if (availability.data !== true) throw new Error('This username is already taken or reserved. Please choose another.')
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim(), username: normalizeUsername(username) },
            emailRedirectTo: window.location.href,
          },
        })

        if (error) {
          const check = await supabase.rpc('username_available', { p_username: normalizeUsername(username) })
          if (!check.error && check.data === false) throw new Error('This username is already taken. Please choose another.')
          throw error
        }

        if (data.session) {
          setMessage('Your account has been created!')
        } else {
          setMessage(
            'Registration submitted. Check your email for a confirmation link before logging in.'
          )
          setMode('login')
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })

        if (error) throw error
        setMessage('')
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Something went wrong.'
      )
      setIsError(true)
    } finally {
      setLoading(false)
    }
  }

  async function handleLogout() {
    setLoading(true)
    const { error } = await supabase.auth.signOut()
    setLoading(false)

    if (error) {
      setIsError(true)
      setMessage(error.message)
    }
  }

  function switchMode(nextMode: Mode) {
    setMode(nextMode)
    setMessage('')
    setIsError(false)
    setPassword('')
    setConfirmPassword('')
  }

  if(recovery)return <PasswordRecovery state={recovery} onBack={()=>{
    sessionStorage.removeItem('digistamp-recovery-session')
    const clean=new URL(location.href);clean.hash='';clean.searchParams.delete('recovery');clean.searchParams.delete('error');clean.searchParams.delete('error_code');clean.searchParams.delete('error_description');history.replaceState(null,'',clean)
    void supabase.auth.signOut({scope:'local'});setRecovery(null);switchMode('login');setShowWelcome(false)
  }} />

  if (checking) {
    return <div className="page"><p className="loading-state" role="status">Loading DigiStamp...</p></div>
  }

  if (user) {
    return (
      <main className="page">
        <section className="auth-card dashboard">
          <header className="dashboard-header">
            <div className="app-brand"><div><p className="wordmark"><img className="brand-wordmark" src="/brand/digistamp-wordmark.svg" alt="DigiStamp" width="577" height="129" /></p><p className="tagline">Scan. Play. Earn. Return.</p></div></div>
            <button type="button" className="profile-control" aria-label="Open account settings" onClick={() => setScreen('settings')}><ProfileAvatar iconFallback name={String(profileName || user.user_metadata?.full_name || user.email || 'D')} src={avatarUrl} /></button>
          </header>
          <div className="welcome-box">
            {screen === 'settings' ? <Suspense fallback={<p role="status">Loading account settings…</p>}><AccountSettings key={user.id} userId={user.id} photoUrl={avatarUrl} onPhotoSaved={path=>{setAvatarPath(path);setPhotoVersion(value=>value+1)}} email={user.email ?? ''} onBack={() => setScreen('app')} onAdmin={() => setScreen('admin')} onSaved={setProfileName} onDeleted={() => { setUser(null); setScreen('app'); setProfileName(''); setAvatarPath(null); setShowWelcome(true) }} /></Suspense> : screen === 'admin' ? <Suspense fallback={<p role="status">Loading admin panel…</p>}><AdminPanel currentUserId={user.id} onBack={() => setScreen('settings')} /></Suspense> : shopSlug ? (
              <Suspense fallback={<p role="status">Loading café…</p>}><ShopVisit userId={user.id} shopSlug={shopSlug} /></Suspense>
            ) : (
              <DigiStampHome key={user.id} photoUrl={avatarUrl} userId={user.id} userName={profileName || String(user.user_metadata?.full_name || '')} email={user.email ?? ''} onSignOut={handleLogout} signingOut={loading} onSettings={() => setScreen('settings')} />
            )}
            <div className="account-details app-account-footer">
              <p>Signed in as</p>
              <strong>
                {profileName || user.user_metadata?.full_name || user.email}
              </strong>
              <small>{user.email}</small>
            </div>
          </div>
          {message && (
            <p role="status" className={isError ? 'error' : 'success'}>
              {message}
            </p>
          )}
          <button
            className="text-button sign-out app-account-footer"
            onClick={handleLogout}
            disabled={loading}
          >
            {loading ? 'Signing out...' : 'Sign Out'}
          </button>
        </section>
      </main>
    )
  }

  if (showWelcome) {
    return (
      <WelcomeScreen
        onSignIn={() => { switchMode('login'); setShowWelcome(false) }}
        onSignUp={() => { switchMode('signup'); setShowWelcome(false) }}
      />
    )
  }

  return (
    <main className="page">
      <section className="auth-card">
        <button type="button" className="text-button welcome-back" onClick={() => setShowWelcome(true)}>
          &larr; Back to welcome
        </button>
        <header className="auth-header">
          <p className="wordmark"><img className="brand-wordmark" src="/brand/digistamp-wordmark.svg" alt="DigiStamp" width="577" height="129" /></p>
          <p className="tagline">Scan. Play. Earn. Return.</p>
        </header>

        <h1 className="auth-title">{mode === 'signup' ? 'Create your account' : 'Welcome back!'}</h1>
        <p className="subtitle">
          {mode === 'signup'
            ? 'Join DigiStamp and start collecting rewards.'
            : 'Sign in to continue your loyalty journey.'}
        </p>

        <form onSubmit={handleSubmit}>
          {mode === 'signup' && <UsernameField value={username} onChange={setUsername} />}
          {mode === 'signup' && (
            <label>
              Full Name
              <input
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={event => setFullName(event.target.value)}
                placeholder="Enter your full name"
                required
              />
            </label>
          )}

          <label>
            Email Address
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={event => setEmail(event.target.value)}
              placeholder="Enter your email"
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={event => setPassword(event.target.value)}
              placeholder="Enter your password"
              required
            />
          </label>

          {mode==='login'&&<button className="text-button" type="button" onClick={()=>setRecovery('request')}>Forgot password?</button>}

          {mode === 'signup' && (
            <label>
              Confirm Password
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={event => setConfirmPassword(event.target.value)}
                placeholder="Confirm your password"
                required
              />
            </label>
          )}

          {message && (
            <p role="status" className={isError ? 'error' : 'success'}>
              {message}
            </p>
          )}

          <button
            type="submit"
            className="primary-button"
            disabled={loading}
          >
            {loading
              ? 'Please wait...'
              : mode === 'signup' ? 'Create Account' : 'Sign In'}
          </button>
        </form>

        <p className="switch-text">
          {mode === 'signup'
            ? 'Already have an account? '
            : "Don't have an account? "}
          <button
            type="button"
            className="text-button"
            onClick={() => switchMode(mode === 'signup' ? 'login' : 'signup')}
          >
            {mode === 'signup' ? 'Sign In' : 'Sign Up'}
          </button>
        </p>
      </section>
    </main>
  )
}

export default App
