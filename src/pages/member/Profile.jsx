import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { getInitials, formatDate, daysUntil, findCurrentMember, resolveMemberPlan } from '../../utils/helpers'
import { Save, Award, ShieldCheck, CheckCircle2 } from 'lucide-react'

const BADGE_INFO = {
    'first-flame': { emoji: '🔥', label: 'First Flame' },
    'iron-week': { emoji: '⚡', label: 'Iron Week' },
    'forge-master': { emoji: '💪', label: 'Forge Master' },
    'century': { emoji: '👑', label: 'Century Club' },
    'champion': { emoji: '🏆', label: 'Champion' },
}

export default function Profile() {
    const { state, dispatch } = useApp()
    const { user, updateUserProfile } = useAuth()
    const memberData = findCurrentMember(state.members, user)
    const myTrainer = memberData?.trainerId ? state.trainers.find(t => t.id === memberData.trainerId) : null

    const [draft, setDraft] = useState(null)
    const [saved, setSaved] = useState(false)

    const form = draft ?? {
        name: memberData?.name || '',
        phone: memberData?.phone || '',
        goal: memberData?.goal || 'Muscle Gain',
        weight: memberData?.weight || '',
        height: memberData?.height || '',
    }
    const setForm = (next) => setDraft(next)

    const handleSave = (e) => {
        e.preventDefault()
        if (!memberData) return
        const nextName = form.name.trim() || memberData.name
        dispatch({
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
        updateUserProfile({ name: nextName })
        setDraft(null)
        setSaved(true)
        setTimeout(() => setSaved(false), 2500)
    }

    const daysLeft = memberData?.expiryDate ? daysUntil(memberData.expiryDate) : 0

    return (
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)', maxWidth: 880 }}>
            <div className="page-header">
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>MY</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>PROFILE</span>
                    </h1>
                    <p className="od-sub">Manage your personal details, fitness goals, and membership status</p>
                </div>
            </div>

            {/* Identity & Membership Banner */}
            <div className="card-flat" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ width: 64, height: 64, borderRadius: 'var(--radius-lg)', background: 'var(--gradient-accent)', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 'var(--text-xl)' }}>
                        {getInitials(memberData?.name || 'User')}
                    </div>
                    <div>
                        <h2 style={{ fontWeight: 800, fontSize: 'var(--text-xl)' }}>{memberData?.name}</h2>
                        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{memberData?.email}</p>
                        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                            <span className="tag tag-info">{resolveMemberPlan(memberData, state.settings)?.name || memberData?.plan || 'Standard'}</span>
                            <span className={`tag ${memberData?.membershipType === 'pt' ? 'tag-warning' : 'tag-success'}`}>
                                {memberData?.membershipType === 'pt' ? 'PT Member' : 'Regular'}
                            </span>
                        </div>
                    </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: daysLeft >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                        <ShieldCheck size={16} />
                        {daysLeft >= 0 ? `Active (${daysLeft}d left)` : 'Expired'}
                    </div>
                    <p className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 4 }}>
                        Valid until {memberData?.expiryDate ? formatDate(memberData.expiryDate) : '—'}
                    </p>
                    {myTrainer && (
                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginTop: 4 }}>
                            Trainer: <strong>{myTrainer.name}</strong>
                        </p>
                    )}
                </div>
            </div>

            {/* Editable Form */}
            <form className="card-flat" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 style={{ fontWeight: 700, color: 'var(--accent)' }}>Personal & Fitness Details</h3>
                    {saved && (
                        <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <CheckCircle2 size={13} /> Saved
                        </span>
                    )}
                </div>

                <div className="grid-2">
                    <div className="rev-fg">
                        <label className="rev-fg-label">Full Name</label>
                        <input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
                    </div>
                    <div className="rev-fg">
                        <label className="rev-fg-label">Phone</label>
                        <input className="input" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
                    </div>
                    <div className="rev-fg">
                        <label className="rev-fg-label">Primary Goal</label>
                        <select className="input" value={form.goal} onChange={e => setForm({ ...form, goal: e.target.value })}>
                            <option>Muscle Gain</option>
                            <option>Weight Loss</option>
                            <option>Strength & Power</option>
                            <option>General Fitness</option>
                            <option>Athletic Endurance</option>
                        </select>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div className="rev-fg">
                            <label className="rev-fg-label">Weight (kg)</label>
                            <input className="input" type="number" step="0.1" value={form.weight} onChange={e => setForm({ ...form, weight: e.target.value })} />
                        </div>
                        <div className="rev-fg">
                            <label className="rev-fg-label">Height (cm)</label>
                            <input className="input" type="number" value={form.height} onChange={e => setForm({ ...form, height: e.target.value })} />
                        </div>
                    </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="submit" className="btn btn-primary btn-sm">
                        <Save size={15} /> Update Profile
                    </button>
                </div>
            </form>

            {/* Badges */}
            <div className="card-flat">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 'var(--space-4)' }}>
                    <Award size={18} color="var(--accent)" />
                    <h3 style={{ fontWeight: 700 }}>Unlocked Badges ({memberData?.badges?.length || 0})</h3>
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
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
            </div>
        </div>
    )
}
