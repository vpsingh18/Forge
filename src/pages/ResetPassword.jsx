import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import './Login.css'

export default function ResetPassword() {
    const { user, isLoading, completePasswordReset, logout } = useAuth()
    const navigate = useNavigate()

    const [newPassword, setNewPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [passVisible, setPassVisible] = useState(false)
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)

    if (isLoading) return null
    if (!user) return <Navigate to="/login" replace />
    const canReset = user.mustResetPassword || user.isRecovery
    if (!canReset) return <Navigate to={`/${user.role}`} replace />

    const handleReset = async (e) => {
        e.preventDefault()
        setError('')

        if (newPassword.length < 8) {
            setError('Password must be at least 8 characters long.')
            return
        }
        if (newPassword !== confirmPassword) {
            setError('Passwords do not match.')
            return
        }

        setSaving(true)
        const { error: resetErr } = await completePasswordReset(newPassword)
        if (resetErr) {
            setSaving(false)
            setError(resetErr)
            return
        }

        navigate(`/${user.role}`, { replace: true })
    }

    const handleSignOut = async () => {
        await logout()
        navigate('/login', { replace: true })
    }

    return (
        <div className="login-page">
            <div className="login-wrap" style={{ gridTemplateColumns: '1fr', maxWidth: 480, minHeight: 'auto' }}>
                <div className="login-wrap-topline" />
                <div className="login-form-panel">
                    <div className="login-brand-logo" style={{ marginBottom: 12 }}>FORGE<span>.</span></div>
                    <h1 className="login-form-heading">SET NEW PASSWORD</h1>
                    <p className="login-form-sub">
                        Signed in as <strong>{user.email}</strong>.{' '}
                        {user.isRecovery
                            ? 'Enter a new password for your account below.'
                            : 'You must reset your temporary password before accessing your dashboard.'}
                    </p>

                    {error && (
                        <div className="login-error">
                            <span>⚠</span> {error}
                        </div>
                    )}

                    <form onSubmit={handleReset}>
                        <div className="login-fg">
                            <label className="login-label">New Password</label>
                            <div className="login-input-wrap">
                                <input
                                    className={`login-input ${error ? 'login-input-err' : ''}`}
                                    type={passVisible ? 'text' : 'password'}
                                    placeholder="Minimum 8 characters"
                                    value={newPassword}
                                    onChange={e => { setNewPassword(e.target.value); setError('') }}
                                    autoComplete="new-password"
                                    id="reset-new-password"
                                />
                                <span
                                    className="login-input-icon"
                                    onClick={() => setPassVisible(v => !v)}
                                    style={{ cursor: 'pointer' }}
                                >
                                    {passVisible ? '🙈' : '👁'}
                                </span>
                            </div>
                        </div>

                        <div className="login-fg">
                            <label className="login-label">Confirm New Password</label>
                            <div className="login-input-wrap">
                                <input
                                    className={`login-input ${error ? 'login-input-err' : ''}`}
                                    type={passVisible ? 'text' : 'password'}
                                    placeholder="Re-enter new password"
                                    value={confirmPassword}
                                    onChange={e => { setConfirmPassword(e.target.value); setError('') }}
                                    autoComplete="new-password"
                                    id="reset-confirm-password"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            className="login-submit-btn"
                            disabled={saving}
                            id="reset-submit"
                        >
                            {saving ? (
                                <><div className="login-spinner" /> UPDATING PASSWORD...</>
                            ) : (
                                'UPDATE PASSWORD & CONTINUE'
                            )}
                        </button>
                    </form>

                    <p className="login-signup-row" style={{ marginTop: 18 }}>
                        Wrong account?{' '}
                        <a href="#logout" onClick={e => { e.preventDefault(); handleSignOut() }}>
                            Sign out →
                        </a>
                    </p>
                </div>
            </div>
        </div>
    )
}
