import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { formatDate, daysUntil, findCurrentMember, isMinor, resolveMemberPlan, getAgreedPrice, formatCurrency, getMemberPendingAmount } from '../../utils/helpers'
import { useSaveStatus } from '../../hooks/useSaveStatus'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, ProfileBanner, FormField, FormGrid, FormActions, Select } from '../../components/ui'
import { Save, Award, ShieldCheck, CheckCircle2 } from 'lucide-react'

const BADGE_INFO = {
    'first-flame': { emoji: '🔥', label: 'First Flame' },
    'iron-week': { emoji: '⚡', label: 'Iron Week' },
    'forge-master': { emoji: '💪', label: 'Forge Master' },
    'century': { emoji: '👑', label: 'Century Club' },
    'champion': { emoji: '🏆', label: 'Champion' },
}

export default function Profile() {
    const { state, dispatch, showSaveError } = useApp()
    const { user, updateUserProfile } = useAuth()
    const memberData = findCurrentMember(state.members, user)
    const myTrainer = memberData?.trainerId ? state.trainers.find(t => t.id === memberData.trainerId) : null

    const photosNeedParent = isMinor(memberData?.dob) && !state.parentalConsents.find(c => c.memberId === memberData.id)?.photosAllowed

    const [draft, setDraft] = useState(null)
    const { saving, saved, track } = useSaveStatus()

    const form = draft ?? {
        name: memberData?.name || '',
        phone: memberData?.phone || '',
        goal: memberData?.goal || 'General Fitness',
        weight: memberData?.weight || '',
        height: memberData?.height || '',
    }
    const setForm = (next) => setDraft(next)

    const handleSave = (e) => {
        e.preventDefault()
        if (!memberData || saving) return
        const nextName = form.name.trim() || memberData.name
        const savingMember = dispatch({
            type: 'UPDATE_MEMBER',
            payload: {
                id: memberData.id,
                name: nextName,
                phone: form.phone.trim(),
                goal: form.goal,
                weight: Number(form.weight) || memberData.weight,
                height: Number(form.height) || memberData.height,
            }
        })
        const savingName = updateUserProfile({ name: nextName }).then(ok => {
            if (!ok) showSaveError()
            return ok
        })
        // edits made while it was saving stay
        track(Promise.all([savingMember, savingName]).then(done => done.every(Boolean)),
            () => setDraft(current => (current === draft ? null : current)))
    }

    const daysLeft = memberData?.expiryDate ? daysUntil(memberData.expiryDate) : 0
    const myPlan = resolveMemberPlan(memberData, state.settings)
    const planPrice = getAgreedPrice(memberData, state.settings)
    const currency = state.settings?.currency
    const membershipRows = memberData ? [
        { label: 'Plan', value: myPlan?.name || memberData.plan || '—' },
        { label: 'Plan Price', value: planPrice != null ? formatCurrency(planPrice, currency) : '—' },
        ...(Number(memberData.discount) > 0 ? [{ label: 'Discount', value: formatCurrency(Number(memberData.discount), currency) }] : []),
        { label: 'Joined', value: memberData.joinDate ? formatDate(memberData.joinDate) : '—' },
        { label: 'Expires', value: memberData.expiryDate ? formatDate(memberData.expiryDate) : '—' },
        { label: 'Total Paid', value: formatCurrency(memberData.amountPaid || 0, currency) },
        { label: 'Pending', value: formatCurrency(getMemberPendingAmount(memberData, state.payments, state.settings), currency) },
    ] : []

    return (
        <PageContainer>
            <PageHeader
                title="My"
                accentTitle="Profile"
                subtitle="Manage your personal details, fitness goals, and membership status"
            />

            <ProfileBanner
                name={memberData?.name || user?.name || 'User'}
                email={memberData?.email || user?.email}
                badges={
                    <>
                        <span className="tag tag-info">{resolveMemberPlan(memberData, state.settings)?.name || memberData?.plan || 'Standard'}</span>
                        <span className={`tag ${memberData?.membershipType === 'pt' ? 'tag-warning' : 'tag-success'}`}>
                            {memberData?.membershipType === 'pt' ? 'PT Member' : 'Regular'}
                        </span>
                    </>
                }
                rightMeta={
                    <>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: !memberData?.expiryDate ? 'var(--text-muted)' : daysLeft >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                            <ShieldCheck size={16} />
                            {!memberData?.expiryDate ? '—' : daysLeft >= 0 ? `Active (${daysLeft}d left)` : 'Expired'}
                        </div>
                        <p className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 4 }}>
                            Valid until {memberData?.expiryDate ? formatDate(memberData.expiryDate) : '—'}
                        </p>
                        {myTrainer && (
                            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginTop: 4 }}>
                                Trainer: <strong>{myTrainer.name}</strong>
                            </p>
                        )}
                    </>
                }
            />

            {memberData && (
                <Card title={<span style={{ color: 'var(--accent)' }}>My Membership</span>}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 'var(--space-3)' }}>
                        {membershipRows.map(row => (
                            <div key={row.label} style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)' }}>
                                <div className="ui-form-label" style={{ marginBottom: 'var(--space-1)' }}>{row.label}</div>
                                <div className="font-mono" style={{ fontWeight: 700 }}>{row.value}</div>
                            </div>
                        ))}
                    </div>
                </Card>
            )}

            <Card
                as="form"
                onSubmit={handleSave}
                title={<span style={{ color: 'var(--accent)' }}>Personal & Fitness Details</span>}
                headerActions={
                    saved ? (
                        <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <CheckCircle2 size={13} /> Saved
                        </span>
                    ) : null
                }
            >
                <div className="ui-form">
                    <FormGrid cols={2}>
                        <FormField label="Full Name">
                            <input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
                        </FormField>
                        <FormField label="Phone">
                            <input className="input" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
                        </FormField>
                        <FormField label="Primary Goal">
                            <Select value={form.goal} onChange={e => setForm({ ...form, goal: e.target.value })}>
                                <option>Muscle Gain</option>
                                <option>Weight Loss</option>
                                <option>Strength & Power</option>
                                <option>General Fitness</option>
                                <option>Athletic Endurance</option>
                            </Select>
                        </FormField>
                        <FormGrid cols={2} style={{ gap: 'var(--space-3)' }}>
                            <FormField label="Weight (kg)">
                                <input className="input" type="number" step="0.1" value={form.weight} onChange={e => setForm({ ...form, weight: e.target.value })} />
                            </FormField>
                            <FormField label="Height (cm)">
                                <input className="input" type="number" value={form.height} onChange={e => setForm({ ...form, height: e.target.value })} />
                            </FormField>
                        </FormGrid>
                    </FormGrid>

                    <FormActions>
                        <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                            <Save size={15} /> {saving ? 'Saving…' : 'Update Profile'}
                        </button>
                    </FormActions>
                </div>
            </Card>

            {memberData && (
                <Card title={<span style={{ color: 'var(--accent)' }}>Progress Photos</span>}>
                    <label style={{ display: 'flex', gap: 'var(--space-2)', fontSize: 'var(--text-sm)' }}>
                        <input
                            type="checkbox"
                            checked={memberData.photosAllowed === true && !photosNeedParent}
                            disabled={photosNeedParent}
                            onChange={e => dispatch({ type: 'SET_PHOTOS_ALLOWED', payload: { memberId: memberData.id, allowed: e.target.checked } })}
                        />
                        My trainer may add progress photos of me
                    </label>
                    <p style={{ marginTop: 'var(--space-2)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                        {photosNeedParent
                            ? 'You are under 18, so your parent has to agree first. Ask your gym.'
                            : 'Turning this off stops new photos. Ask your gym to delete existing ones.'}
                    </p>
                </Card>
            )}

            <Card
                title={
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                        <Award size={18} color="var(--accent)" /> Unlocked Badges ({memberData?.badges?.length || 0})
                    </span>
                }
            >
                <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                    {(memberData?.badges || []).length === 0 ? (
                        <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>Complete workouts and challenges to earn badges.</p>
                    ) : (
                        memberData.badges.map(b => {
                            const info = BADGE_INFO[b] || { emoji: '🏅', label: b }
                            return (
                                <div key={b} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', background: 'var(--bg-input)', border: '1px solid var(--border)', borderRadius: 'var(--radius-full)', fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                                    <span>{info.emoji}</span>
                                    <span>{info.label}</span>
                                </div>
                            )
                        })
                    )}
                </div>
            </Card>
        </PageContainer>
    )
}
