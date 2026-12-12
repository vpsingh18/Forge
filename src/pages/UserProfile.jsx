import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { getInitials, findCurrentTrainer, DEFAULT_GYM_SETTINGS } from '../utils/helpers'
import { Save, CheckCircle2, Settings, Star, Users, ShieldCheck } from 'lucide-react'

export default function UserProfile() {
    const { state, dispatch } = useApp()
    const { user, updateUserProfile } = useAuth()
    const navigate = useNavigate()

    const isTrainer = user?.role === 'trainer'
    const isOwner = user?.role === 'owner'
    const trainerData = isTrainer ? findCurrentTrainer(state.trainers, user) : null
    const currentGymSettings = state.settings || DEFAULT_GYM_SETTINGS

    const [draft, setDraft] = useState(null)
    const [saved, setSaved] = useState(false)

    const form = draft ?? (isTrainer ? {
        name: trainerData?.name || user?.name || '',
        phone: trainerData?.phone || '',
        specialization: trainerData?.specialization || 'General Conditioning',
        experience: trainerData?.experience ?? 0,
        certifications: trainerData?.certifications || [],
    } : {
        name: user?.name || '',
        phone: user?.phone || '',
        gymName: currentGymSettings.gymName || user?.gymName || DEFAULT_GYM_SETTINGS.gymName,
    })

    const [certInput, setCertInput] = useState('')
    const addCert = () => {
        const cert = certInput.trim()
        if (!cert || form.certifications.includes(cert)) return setCertInput('')
        setDraft({ ...form, certifications: [...form.certifications, cert] })
        setCertInput('')
    }
    const removeCert = (cert) => setDraft({ ...form, certifications: form.certifications.filter(c => c !== cert) })

    // same rules as the owner's Trainers / Members forms
    const phoneError = form.phone && !/^\+?[\d\s-]{10,}$/.test(form.phone) ? 'Invalid phone format' : ''
    const experienceError = isTrainer && String(form.experience ?? '') !== '' && !(Number(form.experience) >= 0) ? 'Experience cannot be negative' : ''

    const handleSave = async (e) => {
        e.preventDefault()
        if (phoneError || experienceError) return
        const nextName = form.name.trim() || user?.name || 'User'

        if (isTrainer) {
            if (trainerData) {
                dispatch({
                    type: 'UPDATE_TRAINER',
                    payload: {
                        id: trainerData.id,
                        name: nextName,
                        phone: form.phone.trim(),
                        specialization: form.specialization.trim() || 'General Conditioning',
                        experience: Number(form.experience) || 0,
                        certifications: form.certifications,
                    },
                })
            }
            await updateUserProfile({ name: nextName })
        } else if (isOwner) {
            const nextGymName = form.gymName.trim() || DEFAULT_GYM_SETTINGS.gymName
            dispatch({
                type: 'SAVE_SETTINGS',
                payload: {
                    ...currentGymSettings,
                    gymName: nextGymName,
                },
            })
            await updateUserProfile({ name: nextName, gymName: nextGymName, phone: form.phone.trim() })
        }

        setDraft(null)
        setSaved(true)
        setTimeout(() => setSaved(false), 2500)
    }

    const displayName = (isTrainer ? trainerData?.name : null) || user?.name || 'User'

    return (
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            {/* parent flex gap already adds --space-6; keep total equal to other pages' header spacing */}
            <div className="page-header" style={{ marginBottom: 'calc(var(--space-8) - var(--space-6))' }}>
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>MY</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>PROFILE</span>
                    </h1>
                    <p className="od-sub">
                        {isTrainer
                            ? 'Manage your coach profile, specialization, and account details'
                            : 'Manage your owner account details and gym identity'}
                    </p>
                </div>
                {isOwner && (
                    <div className="page-header-actions">
                        <button className="btn btn-secondary btn-sm" onClick={() => navigate('/owner/settings')}>
                            <Settings size={15} /> System Settings
                        </button>
                    </div>
                )}
            </div>

            {/* Identity Banner */}
            <div className="card-flat" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{
                        width: 64,
                        height: 64,
                        borderRadius: 'var(--radius-lg)',
                        background: 'var(--gradient-accent)',
                        color: 'var(--text-inverse)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: 'var(--text-xl)',
                    }}>
                        {getInitials(displayName)}
                    </div>
                    <div>
                        <h2 style={{ fontWeight: 800, fontSize: 'var(--text-xl)', margin: 0, lineHeight: 1.2 }}>{displayName}</h2>
                        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', margin: '2px 0 0' }}>{user?.email}</p>
                        <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                            <span className="tag tag-info" style={{ textTransform: 'capitalize' }}>{user?.role}</span>
                            {isTrainer && trainerData?.specialization && (
                                <span className="tag tag-success">{trainerData.specialization}</span>
                            )}
                            {isOwner && (
                                <span className="tag tag-warning">{currentGymSettings.gymName || user?.gymName}</span>
                            )}
                        </div>
                    </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                    {isTrainer ? (
                        <>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--accent)', fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                                <Star size={16} /> Rating {trainerData?.rating || '4.8'}
                            </div>
                            <p className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 4 }}>
                                {trainerData?.clientCount || 0} active clients · {trainerData?.experience || 0} yrs exp
                            </p>
                        </>
                    ) : (
                        <>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--success)', fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                                <ShieldCheck size={16} /> Active Admin
                            </div>
                            <p className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 4 }}>
                                <Users size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />
                                {state.members.length} members · {state.trainers.length} trainers
                            </p>
                        </>
                    )}
                </div>
            </div>

            {/* Editable Profile Form */}
            <form className="card-flat" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 style={{ fontWeight: 700, color: 'var(--accent)' }}>Account Details</h3>
                    {saved && (
                        <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <CheckCircle2 size={13} /> Saved
                        </span>
                    )}
                </div>

                <div className="grid-2">
                    <div className="rev-fg">
                        <label className="rev-fg-label">Full Name</label>
                        <input
                            className="input"
                            value={form.name}
                            onChange={e => setDraft({ ...form, name: e.target.value })}
                        />
                    </div>
                    <div className="rev-fg">
                        <label className="rev-fg-label">Email</label>
                        <input className="input" value={user?.email || ''} disabled style={{ opacity: 0.65 }} />
                    </div>

                    {isTrainer ? (
                        <>
                            <div className="rev-fg">
                                <label className="rev-fg-label">Phone</label>
                                <input
                                    className="input"
                                    value={form.phone}
                                    onChange={e => setDraft({ ...form, phone: e.target.value })}
                                    style={phoneError ? { borderColor: 'var(--danger)' } : undefined}
                                />
                                {phoneError && <span className="ui-form-error">{phoneError}</span>}
                            </div>
                            <div className="rev-fg">
                                <label className="rev-fg-label">Specialization</label>
                                <input
                                    className="input"
                                    value={form.specialization}
                                    onChange={e => setDraft({ ...form, specialization: e.target.value })}
                                />
                            </div>
                            <div className="rev-fg">
                                <label className="rev-fg-label">Experience (Years)</label>
                                <input
                                    className="input"
                                    type="number"
                                    min="0"
                                    value={form.experience}
                                    onChange={e => setDraft({ ...form, experience: e.target.value })}
                                    style={experienceError ? { borderColor: 'var(--danger)' } : undefined}
                                />
                                {experienceError && <span className="ui-form-error">{experienceError}</span>}
                            </div>
                            <div className="rev-fg">
                                <label className="rev-fg-label">Certifications</label>
                                <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                                    <input
                                        className="input"
                                        value={certInput}
                                        onChange={e => setCertInput(e.target.value)}
                                        onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addCert())}
                                        placeholder="e.g. ACE CPT"
                                    />
                                    <button type="button" className="btn btn-secondary btn-sm" onClick={addCert}>Add</button>
                                </div>
                                {form.certifications.length > 0 && (
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', marginTop: 'var(--space-2)' }}>
                                        {form.certifications.map(c => (
                                            <button type="button" key={c} className="tag tag-info" onClick={() => removeCert(c)} title="Remove" style={{ border: 'none', cursor: 'pointer' }}>
                                                {c} ✕
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="rev-fg">
                                <label className="rev-fg-label">Phone</label>
                                <input
                                    className="input"
                                    value={form.phone}
                                    onChange={e => setDraft({ ...form, phone: e.target.value })}
                                    placeholder="+91 98765 43210"
                                    style={phoneError ? { borderColor: 'var(--danger)' } : undefined}
                                />
                                {phoneError && <span className="ui-form-error">{phoneError}</span>}
                            </div>
                            <div className="rev-fg">
                                <label className="rev-fg-label">Gym Name</label>
                                <input
                                    className="input"
                                    value={form.gymName}
                                    onChange={e => setDraft({ ...form, gymName: e.target.value })}
                                />
                            </div>
                        </>
                    )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={!!phoneError || !!experienceError}>
                        <Save size={15} /> Update Profile
                    </button>
                </div>
            </form>
        </div>
    )
}
