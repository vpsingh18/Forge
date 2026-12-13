import { useState } from 'react'
import { KeyRound, CheckCircle2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Card, FormField, FormGrid, FormActions } from './ui'

export default function ChangePasswordCard() {
    const { completePasswordReset, isSupabaseConfigured } = useAuth()
    const [newPassword, setNewPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)
    const [saved, setSaved] = useState(false)

    const handleSubmit = async (e) => {
        e.preventDefault()
        setError('')
        // same rules as the forced reset on ResetPassword
        if (newPassword.length < 8) return setError('Password must be at least 8 characters long.')
        if (newPassword !== confirmPassword) return setError('Passwords do not match.')

        setSaving(true)
        const { error: err } = await completePasswordReset(newPassword)
        setSaving(false)
        if (err) return setError(err)

        setNewPassword('')
        setConfirmPassword('')
        setSaved(true)
        setTimeout(() => setSaved(false), 2500)
    }

    return (
        <Card
            as="form"
            onSubmit={handleSubmit}
            title={
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)', color: 'var(--accent)' }}>
                    <KeyRound size={18} /> Change Password
                </span>
            }
            headerActions={saved ? (
                <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <CheckCircle2 size={13} /> Password updated
                </span>
            ) : null}
        >
            {!isSupabaseConfigured ? (
                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                    Password changes are unavailable in demo mode.
                </p>
            ) : (
                <div className="ui-form">
                    <FormGrid cols={2}>
                        <FormField label="New Password" htmlFor="change-new-password">
                            <input id="change-new-password" className="input" type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="At least 8 characters" />
                        </FormField>
                        <FormField label="Confirm Password" htmlFor="change-confirm-password" error={error}>
                            <input id="change-confirm-password" className="input" type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Re-enter new password" />
                        </FormField>
                    </FormGrid>
                    <FormActions>
                        <button type="submit" className="btn btn-primary btn-sm" disabled={saving || !newPassword || !confirmPassword}>
                            {saving ? 'Updating...' : 'Update Password'}
                        </button>
                    </FormActions>
                </div>
            )}
        </Card>
    )
}
