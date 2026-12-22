import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { LEGAL_DOCS } from '../data/legal'
import { LegalText } from './Legal'
import './Login.css'
import './Legal.css'

// Shown instead of the dashboard until the signed-in person has accepted every document in user.pendingConsents
export default function ConsentGate() {
    const { user, acceptConsents, logout } = useAuth()
    const [agreed, setAgreed] = useState(false)
    const [photosAllowed, setPhotosAllowed] = useState(false)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const isMember = user.role === 'member'

    const handleAccept = async (e) => {
        e.preventDefault()
        setSaving(true)
        setError('')
        const { error: saveErr } = await acceptConsents({ photosAllowed })
        // On success the gate is replaced by the dashboard
        if (saveErr) {
            setSaving(false)
            setError('Could not save your answer. Check your connection and try again.')
        }
    }

    return (
        <div className="login-page">
            <div className="login-wrap" style={{ gridTemplateColumns: '1fr', maxWidth: 560, minHeight: 'auto' }}>
                <div className="login-wrap-topline" />
                <div className="login-form-panel">
                    <div className="login-brand-logo" style={{ marginBottom: 12 }}>FORGE<span>.</span></div>
                    <h1 className="login-form-heading">{isMember ? 'YOUR CONSENT' : 'TERMS & PRIVACY'}</h1>
                    <p className="login-form-sub">Signed in as <strong>{user.email}</strong>. Please read this before you continue.</p>

                    {error && <div className="login-error" role="alert"><span>⚠</span> {error}</div>}

                    <form onSubmit={handleAccept}>
                        <div className="legal-scroll" tabIndex={0} role="region" aria-label="Text to accept">
                            {user.pendingConsents.map(doc => (
                                <div key={doc}>
                                    <h2>{LEGAL_DOCS[doc].title}</h2>
                                    <LegalText doc={doc} />
                                </div>
                            ))}
                        </div>
                        <label className="legal-check">
                            <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
                            {isMember
                                ? 'I agree to my gym recording my health data in Forge, as described above.'
                                : `I have read and accept the ${user.pendingConsents.map(doc => LEGAL_DOCS[doc].title).join(' and ')}${user.role === 'owner' ? ' for my gym' : ''}.`}
                        </label>
                        {isMember && (user.photosNeedParent
                            ? <p className="login-form-sub">Progress photos are off: you are under 18 and your parent hasn’t agreed to them.</p>
                            : (
                                <label className="legal-check">
                                    <input type="checkbox" checked={photosAllowed} onChange={e => setPhotosAllowed(e.target.checked)} />
                                    Optional: my trainer may also add progress photos of me. I can change this in my profile at any time.
                                </label>
                            ))}
                        <button type="submit" className="login-submit-btn" disabled={!agreed || saving}>
                            {saving ? 'SAVING...' : 'AGREE & CONTINUE'}
                        </button>
                    </form>

                    <p className="login-signup-row" style={{ marginTop: 18 }}>
                        Don&apos;t agree? <a href="#logout" onClick={e => { e.preventDefault(); logout() }}>Sign out →</a>
                    </p>
                </div>
            </div>
        </div>
    )
}
