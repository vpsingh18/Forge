import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { findCurrentTrainer, DEFAULT_GYM_SETTINGS } from '../utils/helpers'
import PageContainer from '../layouts/PageContainer'
import { PageHeader, Card, ProfileBanner, FormField, FormGrid, FormActions } from '../components/ui'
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
    } : {
        name: user?.name || '',
        gymName: currentGymSettings.gymName || user?.gymName || DEFAULT_GYM_SETTINGS.gymName,
    })

    const handleSave = async (e) => {
        e.preventDefault()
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
            await updateUserProfile({ name: nextName, gymName: nextGymName })
        }

        setDraft(null)
        setSaved(true)
        setTimeout(() => setSaved(false), 2500)
    }

    const displayName = (isTrainer ? trainerData?.name : null) || user?.name || 'User'

    return (
        <PageContainer>
            <PageHeader
                title="My"
                accentTitle="Profile"
                subtitle={
                    isTrainer
                        ? 'Manage your coach profile, specialization, and account details'
                        : 'Manage your owner account details and gym identity'
                }
                actions={
                    isOwner ? (
                        <button className="btn btn-secondary btn-sm" onClick={() => navigate('/owner/settings')}>
                            <Settings size={15} /> System Settings
                        </button>
                    ) : null
                }
            />

            <ProfileBanner
                name={displayName}
                email={user?.email}
                badges={
                    <>
                        <span className="tag tag-info" style={{ textTransform: 'capitalize' }}>{user?.role}</span>
                        {isTrainer && trainerData?.specialization && (
                            <span className="tag tag-success">{trainerData.specialization}</span>
                        )}
                        {isOwner && (
                            <>
                                <span className="tag tag-warning">{currentGymSettings.gymName || user?.gymName}</span>
                                {user?.gymCode && (
                                    <span className="tag tag-info font-mono">Code: {user.gymCode}</span>
                                )}
                            </>
                        )}
                    </>
                }
                rightMeta={
                    isTrainer ? (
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
                    )
                }
            />

            <Card
                as="form"
                onSubmit={handleSave}
                title={<span style={{ color: 'var(--accent)' }}>Account Details</span>}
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
                            <input
                                className="input"
                                value={form.name}
                                onChange={e => setDraft({ ...form, name: e.target.value })}
                            />
                        </FormField>
                        <FormField label="Email">
                            <input className="input" value={user?.email || ''} disabled style={{ opacity: 0.65 }} />
                        </FormField>

                        {isTrainer ? (
                            <>
                                <FormField label="Phone">
                                    <input
                                        className="input"
                                        value={form.phone}
                                        onChange={e => setDraft({ ...form, phone: e.target.value })}
                                    />
                                </FormField>
                                <FormField label="Specialization">
                                    <input
                                        className="input"
                                        value={form.specialization}
                                        onChange={e => setDraft({ ...form, specialization: e.target.value })}
                                    />
                                </FormField>
                                <FormField label="Experience (Years)">
                                    <input
                                        className="input"
                                        type="number"
                                        min="0"
                                        value={form.experience}
                                        onChange={e => setDraft({ ...form, experience: e.target.value })}
                                    />
                                </FormField>
                            </>
                        ) : (
                            <FormField label="Gym Name">
                                <input
                                    className="input"
                                    value={form.gymName}
                                    onChange={e => setDraft({ ...form, gymName: e.target.value })}
                                />
                            </FormField>
                        )}
                    </FormGrid>

                    <FormActions>
                        <button type="submit" className="btn btn-primary btn-sm">
                            <Save size={15} /> Update Profile
                        </button>
                    </FormActions>
                </div>
            </Card>
        </PageContainer>
    )
}
