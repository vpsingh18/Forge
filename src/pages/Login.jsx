import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getLocalMemberAccounts, saveLocalMemberAccount, isAccountDeletedLocally } from '../utils/localAccounts'
import { isSupabaseConfigured } from '../lib/supabase'
import './Login.css'

const DEMO_ACCOUNTS = {
    'member@forge.io': { pass: 'member123', role: 'member', name: 'Arjun Mehta' },
    'trainer@forge.io': { pass: 'trainer123', role: 'trainer', name: 'Priya Sharma' },
    'owner@forge.io': { pass: 'owner123', role: 'owner', name: 'Rajesh Kumar' },
}

const ROLE_META = {
    member: { pillClass: 'login-pill-member', label: 'MEMBER MODULE', barColor: 'var(--accent)' },
    trainer: { pillClass: 'login-pill-trainer', label: 'TRAINER MODULE', barColor: '#8B5CF6' },
    owner: { pillClass: 'login-pill-owner', label: 'OWNER MODULE', barColor: '#F59E0B' },
}

export default function Login() {
    const [mode, setMode] = useState('signin') // 'signin' | 'signup' | 'forgot'
    const [name, setName] = useState('')
    const [role, setRole] = useState('member')
    const [gymName, setGymName] = useState('')
    const [gymCode, setGymCode] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [resetNewPassword, setResetNewPassword] = useState('')
    const [passVisible, setPassVisible] = useState(false)
    const [remember, setRemember] = useState(true)
    const [error, setError] = useState('')
    const [info, setInfo] = useState('')
    const [loading, setLoading] = useState(false)
    const [redirect, setRedirect] = useState(null) // { role, name }

    const { login, signIn, signUp, sendPasswordReset } = useAuth()
    const navigate = useNavigate()

    const fill = (e, p) => {
        setEmail(e)
        setPassword(p)
        setError('')
        setInfo('')
    }

    const switchMode = (nextMode) => {
        setMode(nextMode)
        setError('')
        setInfo('')
        setResetNewPassword('')
    }

    const handleForgotSubmit = async () => {
        setError('')
        setInfo('')
        const targetEmail = email.trim()
        if (!targetEmail) {
            setError('Please enter your email address.')
            return
        }

        if (isSupabaseConfigured) {
            setLoading(true)
            const { error: resetErr } = await sendPasswordReset(targetEmail)
            setLoading(false)
            if (resetErr) {
                setError(resetErr)
            } else {
                setInfo(`Password reset link sent to ${targetEmail}. Check your inbox and spam folder.`)
            }
            return
        }

        // Demo mode password reset support for locally created member accounts
        const emailKey = targetEmail.toLowerCase()
        if (isAccountDeletedLocally(emailKey)) {
            setError('This account has been removed by the gym owner.')
            return
        }
        const localAccounts = getLocalMemberAccounts()
        if (localAccounts[emailKey]) {
            if (!resetNewPassword || resetNewPassword.length < 8) {
                setError('Enter a new password (at least 8 characters) to reset this demo member account.')
                return
            }
            saveLocalMemberAccount(emailKey, {
                ...localAccounts[emailKey],
                pass: resetNewPassword,
                mustResetPassword: false,
            })
            setInfo(`Password updated for ${targetEmail}. You can now sign in with your new password.`)
            setResetNewPassword('')
            setMode('signin')
        } else if (DEMO_ACCOUNTS[emailKey]) {
            setInfo(`Demo account password for ${emailKey} is "${DEMO_ACCOUNTS[emailKey].pass}".`)
        } else {
            setError('No local account found for that email.')
        }
    }

    const handleSubmit = async () => {
        if (mode === 'forgot') {
            await handleForgotSubmit()
            return
        }

        setError('')
        setInfo('')

        if (!email.trim() || !password) {
            setError('Please enter your email and password.')
            return
        }

        if (mode === 'signup') {
            if (!name.trim()) {
                setError('Please enter your full name.')
                return
            }
            if (role === 'owner' && !gymName.trim()) {
                setError('Please enter your gym name to create a new gym workspace.')
                return
            }
        }

        setLoading(true)

        if (isSupabaseConfigured) {
            if (mode === 'signin') {
                const { user: loggedInUser, error: authErr } = await signIn(email, password)
                if (authErr || !loggedInUser) {
                    setLoading(false)
                    setError(authErr || 'Incorrect email or password.')
                    return
                }
                if (loggedInUser.mustResetPassword) {
                    navigate('/reset-password', { replace: true })
                    return
                }
                setRedirect({ role: loggedInUser.role, name: loggedInUser.name })
                setTimeout(() => navigate(`/${loggedInUser.role}`), 1100)
            } else {
                const { user: newUser, needsEmailConfirmation, error: signUpErr } = await signUp({
                    email,
                    password,
                    name,
                    role,
                    gymName: gymName.trim() || 'Forge Fitness Hub',
                    gymCode,
                })
                if (signUpErr) {
                    setLoading(false)
                    setError(signUpErr)
                    return
                }
                if (needsEmailConfirmation) {
                    setLoading(false)
                    setInfo('Account created! Check your email to confirm your address, then sign in.')
                    setMode('signin')
                    return
                }
                if (newUser.mustResetPassword) {
                    navigate('/reset-password', { replace: true })
                    return
                }
                setRedirect({ role: newUser.role, name: newUser.name })
                setTimeout(() => navigate(`/${newUser.role}`), 1100)
            }
            return
        }

        // Local fallback when Supabase .env is not configured
        setTimeout(() => {
            const emailKey = email.trim().toLowerCase()
            if (isAccountDeletedLocally(emailKey)) {
                setLoading(false)
                setError('This account has been removed by the gym owner.')
                return
            }

            if (mode === 'signup') {
                if (DEMO_ACCOUNTS[emailKey]) {
                    setLoading(false)
                    setError('An account with this email already exists.')
                    return
                }
                const newAccount = {
                    id: `${role}-${emailKey}`,
                    pass: password,
                    role: role === 'owner' ? 'owner' : 'member',
                    name: name.trim(),
                    gymName: role === 'owner' ? (gymName.trim() || 'My Gym') : 'Forge Fitness Hub',
                    mustResetPassword: false,
                }
                saveLocalMemberAccount(emailKey, newAccount)
                setRedirect({ role: newAccount.role, name: newAccount.name })
                login(newAccount.role, {
                    id: newAccount.id,
                    gymId: role === 'owner' ? `demo-gym-${Date.now()}` : 'demo-gym-1',
                    name: newAccount.name,
                    email: emailKey,
                    role: newAccount.role,
                    gymName: newAccount.gymName,
                    avatar: null,
                    mustResetPassword: false,
                })
                setTimeout(() => navigate(`/${newAccount.role}`), 1100)
                return
            }

            const localAccounts = getLocalMemberAccounts()
            const account = localAccounts[emailKey] || DEMO_ACCOUNTS[emailKey]
            if (!account || account.pass !== password) {
                setLoading(false)
                setError('Incorrect email or password. Please try again.')
                return
            }
            if (account.mustResetPassword) {
                login(account.role, {
                    id: account.id || `member-${emailKey}`,
                    name: account.name,
                    email: emailKey,
                    role: account.role,
                    avatar: null,
                    mustResetPassword: true,
                })
                navigate('/reset-password', { replace: true })
                return
            }
            setRedirect({ role: account.role, name: account.name })
            if (localAccounts[emailKey]) {
                login(account.role, {
                    id: account.id || `member-${emailKey}`,
                    gymId: account.role === 'owner' ? `demo-gym-${emailKey}` : 'demo-gym-1',
                    name: account.name,
                    email: emailKey,
                    role: account.role,
                    gymName: account.gymName || 'Forge Fitness Hub',
                    avatar: null,
                    mustResetPassword: false,
                })
            } else {
                login(account.role)
            }
            setTimeout(() => navigate(`/${account.role}`), 1700)
        }, 600)
    }

    const handleKeyDown = (e) => {
        if (e.key === 'Enter') handleSubmit()
    }

    const meta = redirect ? ROLE_META[redirect.role] : null

    return (
        <div className="login-page" onKeyDown={handleKeyDown}>

            {/* Redirect overlay */}
            {redirect && (
                <div className="login-redirect-overlay">
                    <div className="login-redirect-logo">FORGE<span>.</span></div>
                    <div className={`login-redirect-pill ${meta.pillClass}`}>{meta.label}</div>
                    <div className="login-redirect-msg">
                        Welcome, {redirect.name.split(' ')[0]}. Loading your dashboard...
                    </div>
                    <div className="login-redirect-bar-wrap">
                        <div
                            className="login-redirect-bar"
                            style={{ background: meta.barColor, width: '100%' }}
                        />
                    </div>
                </div>
            )}

            {/* Main login card */}
            <div className="login-wrap">
                <div className="login-wrap-topline" />

                {/* LEFT: Brand Panel */}
                <div className="login-brand">
                    <div>
                        <div className="login-brand-logo">FORGE<span>.</span></div>
                        <div className="login-brand-tagline">Athletic Performance Platform</div>
                    </div>

                    <div className="login-brand-hero">
                        <div className="login-brand-headline">
                            TRAIN<br />
                            <span className="login-hl">SMARTER.</span><br />
                            GROW FASTER.
                        </div>
                        <p className="login-brand-desc">
                            The all-in-one platform for gym owners, trainers, and athletes to manage workouts, nutrition, and performance.
                        </p>
                        <div className="login-brand-stats">
                            <div className="login-bstat">
                                <div className="login-bstat-val">12K+</div>
                                <div className="login-bstat-lbl">Athletes</div>
                            </div>
                            <div className="login-bstat">
                                <div className="login-bstat-val">340+</div>
                                <div className="login-bstat-lbl">Gyms</div>
                            </div>
                            <div className="login-bstat">
                                <div className="login-bstat-val">98%</div>
                                <div className="login-bstat-lbl">Retention</div>
                            </div>
                        </div>
                    </div>

                    <div className="login-brand-footer">© 2026 Forge Inc. — v2.4.1</div>
                </div>

                {/* RIGHT: Form Panel */}
                <div className="login-form-panel">
                    <h1 className="login-form-heading">
                        {mode === 'signin'
                            ? 'WELCOME BACK'
                            : mode === 'forgot'
                                ? 'RESET PASSWORD'
                                : 'CREATE ACCOUNT'}
                    </h1>
                    <p className="login-form-sub">
                        {mode === 'signin'
                            ? 'Sign in — your gym & role are detected automatically'
                            : mode === 'forgot'
                                ? 'Enter your email address to receive a password reset link'
                                : 'Join your gym as a Member or create a new isolated Gym workspace'}
                    </p>

                    {/* Demo hint only when Supabase is not configured */}
                    {!isSupabaseConfigured && mode === 'signin' && (
                        <div className="login-hint">
                            <span>💡</span>
                            <div className="login-hint-text">
                                <strong>DEMO ACCOUNTS — click to fill</strong>
                                <div className="login-hint-creds">
                                    <span className="login-hint-cred">
                                        Member: <b onClick={() => fill('member@forge.io', 'member123')}>member@forge.io</b>
                                    </span>
                                    <span className="login-hint-cred">
                                        Trainer: <b onClick={() => fill('trainer@forge.io', 'trainer123')}>trainer@forge.io</b>
                                    </span>
                                    <span className="login-hint-cred">
                                        Owner: <b onClick={() => fill('owner@forge.io', 'owner123')}>owner@forge.io</b>
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Error / Info */}
                    {error && (
                        <div className="login-error">
                            <span>⚠</span> {error}
                        </div>
                    )}
                    {info && (
                        <div className="login-hint" style={{ borderColor: 'var(--success)', color: 'var(--success)' }}>
                            <span>✓</span> <div className="login-hint-text">{info}</div>
                        </div>
                    )}

                    {/* Sign Up extra fields */}
                    {mode === 'signup' && (
                        <>
                            <div className="login-fg">
                                <label className="login-label">Full Name</label>
                                <div className="login-input-wrap">
                                    <input
                                        className="login-input"
                                        type="text"
                                        placeholder="Arjun Mehta"
                                        value={name}
                                        onChange={e => { setName(e.target.value); setError('') }}
                                    />
                                </div>
                            </div>

                            <div className="login-fg">
                                <label className="login-label">Account Type</label>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                    <button
                                        type="button"
                                        className={`btn btn-sm ${role === 'member' ? 'btn-primary' : 'btn-secondary'}`}
                                        style={{ justifyContent: 'center' }}
                                        onClick={() => setRole('member')}
                                    >
                                        Join as Member
                                    </button>
                                    <button
                                        type="button"
                                        className={`btn btn-sm ${role === 'owner' ? 'btn-primary' : 'btn-secondary'}`}
                                        style={{ justifyContent: 'center' }}
                                        onClick={() => setRole('owner')}
                                    >
                                        Create New Gym
                                    </button>
                                </div>
                                <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                                    {role === 'member'
                                        ? 'Members join using a Gym Invite Code or an email pre-added by their gym owner. Trainers are added by their gym owner.'
                                        : 'Creates a brand-new isolated gym workspace (no access to other gyms).'}
                                </p>
                            </div>

                            {role === 'member' ? (
                                <div className="login-fg">
                                    <label className="login-label">Gym Invite Code (optional if pre-added by email)</label>
                                    <div className="login-input-wrap">
                                        <input
                                            className="login-input font-mono"
                                            type="text"
                                            placeholder="FORGE-XXXXXX"
                                            value={gymCode}
                                            onChange={e => setGymCode(e.target.value.toUpperCase())}
                                        />
                                    </div>
                                </div>
                            ) : (
                                <div className="login-fg">
                                    <label className="login-label">Your Gym Name</label>
                                    <div className="login-input-wrap">
                                        <input
                                            className="login-input"
                                            type="text"
                                            placeholder="Iron Peak Gym"
                                            value={gymName}
                                            onChange={e => setGymName(e.target.value)}
                                        />
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    {/* Email */}
                    <div className="login-fg">
                        <label className="login-label">Email Address</label>
                        <div className="login-input-wrap">
                            <input
                                className={`login-input ${error ? 'login-input-err' : ''}`}
                                type="email"
                                placeholder="you@forge.io"
                                value={email}
                                onChange={e => { setEmail(e.target.value); setError('') }}
                                autoComplete="email"
                                id="login-email"
                            />
                            <span className="login-input-icon">✉</span>
                        </div>
                    </div>

                    {/* Password (Sign In / Sign Up) */}
                    {mode !== 'forgot' && (
                        <div className="login-fg">
                            <label className="login-label">Password</label>
                            <div className="login-input-wrap">
                                <input
                                    className={`login-input ${error ? 'login-input-err' : ''}`}
                                    type={passVisible ? 'text' : 'password'}
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={e => { setPassword(e.target.value); setError('') }}
                                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                                    id="login-password"
                                />
                                <span
                                    className="login-input-icon"
                                    onClick={() => setPassVisible(!passVisible)}
                                    style={{ cursor: 'pointer' }}
                                >
                                    {passVisible ? '🙈' : '👁'}
                                </span>
                            </div>
                        </div>
                    )}

                    {/* Demo Mode local reset password field */}
                    {mode === 'forgot' && !isSupabaseConfigured && (
                        <div className="login-fg">
                            <label className="login-label">New Password (for provisioned local accounts)</label>
                            <div className="login-input-wrap">
                                <input
                                    className="login-input"
                                    type={passVisible ? 'text' : 'password'}
                                    placeholder="Minimum 8 characters"
                                    value={resetNewPassword}
                                    onChange={e => { setResetNewPassword(e.target.value); setError('') }}
                                    autoComplete="new-password"
                                />
                                <span
                                    className="login-input-icon"
                                    onClick={() => setPassVisible(!passVisible)}
                                    style={{ cursor: 'pointer' }}
                                >
                                    {passVisible ? '🙈' : '👁'}
                                </span>
                            </div>
                        </div>
                    )}

                    {mode === 'signin' && (
                        <div className="login-meta-row">
                            <div className="login-remember" onClick={() => setRemember(!remember)}>
                                <div className={`login-checkbox ${remember ? 'login-checkbox-on' : ''}`}>
                                    {remember && '✓'}
                                </div>
                                <span>Remember me</span>
                            </div>
                            <a
                                className="login-forgot"
                                href="#forgot"
                                onClick={e => {
                                    e.preventDefault()
                                    switchMode('forgot')
                                }}
                            >
                                Forgot password?
                            </a>
                        </div>
                    )}

                    {/* Submit */}
                    <button
                        className="login-submit-btn"
                        onClick={handleSubmit}
                        disabled={loading}
                        id="login-submit"
                    >
                        {loading ? (
                            <><div className="login-spinner" /> {mode === 'signin' ? 'SIGNING IN...' : mode === 'forgot' ? 'PROCESSING...' : 'CREATING ACCOUNT...'}</>
                        ) : (
                            mode === 'signin' ? 'SIGN IN' : mode === 'forgot' ? 'SEND RESET LINK' : 'CREATE ACCOUNT'
                        )}
                    </button>

                    <p className="login-signup-row" style={{ marginTop: 18 }}>
                        {mode === 'signin' ? (
                            <>Don't have an account? <a href="#signup" onClick={e => { e.preventDefault(); switchMode('signup') }}>Create account →</a></>
                        ) : (
                            <>Already have an account? <a href="#signin" onClick={e => { e.preventDefault(); switchMode('signin') }}>← Back to Sign in</a></>
                        )}
                    </p>
                </div>
            </div>
        </div>
    )
}
