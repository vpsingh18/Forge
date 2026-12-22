import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { db } from '../services/supabaseService'
import { ageFromDob, todayISO } from '../utils/helpers'
import { DateInput, FormField } from '../components/ui'
import './Login.css'

// Shown instead of the dashboard while user.blockedBy is set: a member without a date of birth is asked for it,
// and one under 18 waits until the gym has recorded a parent's consent
export default function AgeGate() {
    const { user, refreshUser, logout } = useAuth()
    const [dob, setDob] = useState('')
    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState('')
    const asksDob = user.blockedBy === 'dob'
    const dobOk = dob >= '1900-01-01' && dob <= todayISO()

    const handleSubmit = async (e) => {
        e.preventDefault()
        setBusy(true)
        setMessage('')
        try {
            if (asksDob) await db.updateMember({ id: user.memberId, dob, age: ageFromDob(dob) })
            // Once nothing blocks the member any more, this screen is replaced
            const updated = await refreshUser()
            if (updated?.blockedBy === user.blockedBy) {
                setMessage(asksDob ? 'Could not save your date of birth. Try again.' : 'Not recorded yet. Ask your gym to add your parent’s consent, then check again.')
            }
        } catch {
            setMessage('Something went wrong. Check your connection and try again.')
        }
        setBusy(false)
    }

    return (
        <div className="login-page">
            <div className="login-wrap" style={{ gridTemplateColumns: '1fr', maxWidth: 480, minHeight: 'auto' }}>
                <div className="login-wrap-topline" />
                <div className="login-form-panel">
                    <div className="login-brand-logo" style={{ marginBottom: 12 }}>FORGE<span>.</span></div>
                    <h1 className="login-form-heading">{asksDob ? 'YOUR DATE OF BIRTH' : 'A PARENT NEEDS TO AGREE'}</h1>
                    <p className="login-form-sub">
                        {asksDob
                            ? 'We need this because members under 18 can use Forge only with a parent’s consent. Only your gym can change it later.'
                            : 'You are under 18, so a parent or guardian has to sign a consent form at your gym before you can use Forge. Your gym membership isn’t affected.'}
                    </p>

                    {message && <div className="login-error" role="alert"><span>⚠</span> {message}</div>}

                    <form onSubmit={handleSubmit}>
                        {asksDob && (
                            <FormField label="Date of birth" hint="Tap the month at the top of the calendar to choose the year" style={{ marginBottom: 18 }}>
                                <DateInput max={todayISO()} value={dob} onChange={e => setDob(e.target.value)} />
                            </FormField>
                        )}
                        <button type="submit" className="login-submit-btn" disabled={busy || (asksDob && !dobOk)}>
                            {busy ? 'PLEASE WAIT...' : asksDob ? 'CONTINUE' : 'CHECK AGAIN'}
                        </button>
                    </form>

                    <p className="login-signup-row" style={{ marginTop: 18 }}>
                        Signed in as {user.email}. <a href="#logout" onClick={e => { e.preventDefault(); logout() }}>Sign out →</a>
                    </p>
                </div>
            </div>
        </div>
    )
}
