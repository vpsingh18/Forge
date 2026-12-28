import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { useEmailInUse } from '../../hooks/useEmailInUse'
import { Star, Users, Dumbbell, Award, Plus, Pencil, Trash2, UserPlus, UserMinus } from 'lucide-react'
import { generateUuid, formatDate, todayISO, rankBySearch } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, Avatar, EmptyState, ActionToolbar, FormField, FormGrid, FormActions, Select, DateInput } from '../../components/ui'
import Modal from '../../components/Modal'
import { changeAccountEmail } from '../../services/supabaseService'

const EMPTY_TRAINER = {
    name: '', email: '', phone: '', specialization: 'Strength & Conditioning',
    experience: '', rating: 0, clientCount: 0, activeClients: [],
    certifications: [], status: 'active',
    joinDate: todayISO(),
    avatar: null
}

const SPECIALIZATIONS = [
    'Strength & Conditioning', 'Weight Loss & HIIT', 'Yoga & Mobility',
    'CrossFit', 'Bodybuilding', 'Functional Training', 'Sports Performance',
    'Rehabilitation', 'Nutrition & Wellness'
]

export default function Trainers() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const [searchParams, setSearchParams] = useSearchParams()
    const search = searchParams.get('q') || ''
    const setSearch = (val) => setSearchParams(val ? { q: val } : {}, { replace: true })
    const [statusFilter, setStatusFilter] = useState('all')
    const [modalOpen, setModalOpen] = useState(false)
    const [deleteConfirm, setDeleteConfirm] = useState(null)
    const [ratingsTrainer, setRatingsTrainer] = useState(null)
    const trainerRatingsList = ratingsTrainer ? (state.trainerRatings || []).filter(r => r.trainerId === ratingsTrainer.id) : []
    const thisMonth = todayISO().slice(0, 7)
    const sessionsThisMonth = id => state.sessions.filter(s => s.trainerId === id && s.status === 'Completed' && s.date.startsWith(thisMonth)).length
    const [editing, setEditing] = useState(null)
    const [form, setForm] = useState(EMPTY_TRAINER)
    const [certInput, setCertInput] = useState('')
    const [manageClientsTrainerId, setManageClientsTrainerId] = useState(null)
    const [clientSearch, setClientSearch] = useState('')
    const [emailSaving, setEmailSaving] = useState(false)
    const [emailSaveError, setEmailSaveError] = useState('')
    const [emailNotice, setEmailNotice] = useState(null)

    const openAdd = () => {
        setEditing(null)
        setForm(EMPTY_TRAINER)
        setCertInput('')
        setModalOpen(true)
    }

    const openEdit = (trainer) => {
        setEmailSaveError('')
        setEditing(trainer)
        setForm({ ...trainer, experience: String(trainer.experience) })
        setCertInput('')
        setModalOpen(true)
    }

    const handleField = (key, value) => {
        if (key === 'email') setEmailSaveError('')
        setForm(prev => ({ ...prev, [key]: value }))
    }

    const addCert = () => {
        if (!certInput.trim()) return
        setForm(prev => ({ ...prev, certifications: [...prev.certifications, certInput.trim()] }))
        setCertInput('')
    }

    const removeCert = (index) => {
        setForm(prev => ({
            ...prev,
            certifications: prev.certifications.filter((_, i) => i !== index)
        }))
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    const phoneRegex = /^\+?[\d\s-]{10,}$/

    const sameEmail = (e) => (e || '').trim().toLowerCase() === form.email.trim().toLowerCase()
    // Check only a new address: a trainer keeps their own email while editing
    const emailChanged = modalOpen && form.email.trim() !== '' && !(editing && sameEmail(editing.email))
    const isDuplicateEmail = emailChanged && state.trainers.some(t => t.id !== editing?.id && sameEmail(t.email))
    const usedByOtherRole = emailChanged && (sameEmail(user?.email) || state.members.some(m => sameEmail(m.email)))
    const emailInUse = useEmailInUse(form.email, emailChanged)
    const isEmailTaken = !isDuplicateEmail && (usedByOtherRole || emailInUse.taken)
    const isEmailOk = form.email.trim() !== '' && emailRegex.test(form.email) && !isDuplicateEmail && !isEmailTaken && !emailInUse.pending
    const isPhoneOk = form.phone.trim() === '' || phoneRegex.test(form.phone)

    const isExperienceOk = String(form.experience ?? '') === '' || Number(form.experience) >= 0

    const emailError = form.email && !emailRegex.test(form.email) ? 'Invalid email format'
        : isDuplicateEmail ? 'A trainer with this email already exists'
        : isEmailTaken ? 'This email is already used by another Forge account' : emailSaveError
    const phoneError = form.phone && !phoneRegex.test(form.phone) ? 'Invalid phone format' : ''
    const experienceError = isExperienceOk ? '' : 'Experience cannot be negative'

    // What the owner should know after an email change (login updated? were both addresses notified?)
    const describeEmailChange = (newEmail, result) => !result.loginChanged
        ? `Email changed to ${newEmail}.`
        : `Login email changed to ${newEmail}. The password stays the same. ` + (result.emailsSent === 2
            ? 'Both the old and the new address were sent a notice.'
            : `The notice emails could not all be sent${result.emailError ? ` (${result.emailError})` : ''}, so please let the trainer know.`)

    const handleSave = async () => {
        if (!form.name.trim() || !isEmailOk || !isPhoneOk || !isExperienceOk) return

        if (editing) {
            // The email is their login: change it on the server everywhere first, so login and record never disagree
            let emailResult = null
            if (emailChanged) {
                setEmailSaving(true)
                emailResult = await changeAccountEmail({
                    kind: 'trainer', id: editing.id, oldEmail: editing.email, newEmail: form.email,
                    gymName: state.settings?.gymName || user?.gymName,
                })
                setEmailSaving(false)
                if (!emailResult.ok) { setEmailSaveError(emailResult.error); return }
            }
            dispatch({
                type: 'UPDATE_TRAINER',
                payload: { ...form, email: emailChanged ? form.email.trim().toLowerCase() : form.email, experience: Number(form.experience) }
            })
            if (emailResult) setEmailNotice(describeEmailChange(form.email.trim().toLowerCase(), emailResult))
        } else {
            dispatch({
                type: 'ADD_TRAINER',
                payload: { ...form, id: generateUuid(), experience: Number(form.experience) }
            })
        }
        setModalOpen(false)
    }

    const handleDelete = (id) => {
        dispatch({ type: 'DELETE_TRAINER', payload: id })
        setDeleteConfirm(null)
    }

    const manageTrainer = manageClientsTrainerId
        ? state.trainers.find(t => t.id === manageClientsTrainerId)
        : null

    const handleAssignMemberToTrainer = (memberId, trainerId) => {
        dispatch({
            type: 'UPDATE_MEMBER',
            payload: { id: memberId, trainerId }
        })
    }

    // Name matches first, then email, specialization, certifications
    const filteredTrainers = rankBySearch(
        state.trainers.filter(t => statusFilter === 'all' || t.status === statusFilter),
        t => [t.name, t.email, t.specialization, (t.certifications || []).join(' ')],
        search,
    )

    return (
        <PageContainer>
            <PageHeader
                title="Trainers"
                accentTitle="Roster"
                subtitle="Manage trainers and team members"
                actions={
                    <>
                        <input
                            className="input input-sm"
                            style={{ width: 200 }}
                            placeholder="Search trainer, specialization..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />
                        <Select size="sm" style={{ width: 150 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                            {['all', 'active', 'inactive'].map(f => <option key={f} value={f}>{f.charAt(0).toUpperCase() + f.slice(1)}</option>)}
                        </Select>
                        <button className="btn btn-primary btn-sm" onClick={openAdd} id="add-trainer-btn">
                            <Plus size={16} /> Add Trainer
                        </button>
                    </>
                }
            />

            {filteredTrainers.length > 0 ? (
                <div className="card-grid">
                    {filteredTrainers.map(trainer => (
                        <Card variant="interactive" key={trainer.id} style={{ display: 'flex', flexDirection: 'column' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)', marginBottom: 'var(--space-5)' }}>
                                <Avatar name={trainer.name} size="md" />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <h3 style={{ fontWeight: 700, marginBottom: 2 }}>{trainer.name}</h3>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>{trainer.specialization}</p>
                                </div>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)', marginBottom: 'var(--space-4)' }}>
                                {[
                                    { icon: Star, label: 'Rating', value: trainer.rating != null ? `${trainer.rating} (${trainer.ratingCount})` : '—', mono: true },
                                    { icon: Users, label: 'Members', value: trainer.clientCount, mono: true },
                                    { icon: Dumbbell, label: 'Sessions This Month', value: sessionsThisMonth(trainer.id), mono: true },
                                    { icon: Award, label: 'Experience', value: `${trainer.experience} yrs`, mono: false }
                                ].map((stat) => {
                                    const StatIcon = stat.icon
                                    return (
                                        <div key={stat.label} style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', marginBottom: 'var(--space-1)', color: 'var(--accent)' }}>
                                                <StatIcon size={14} />
                                                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{stat.label}</span>
                                            </div>
                                            <span style={{ fontWeight: 700, fontFamily: stat.mono ? 'var(--font-mono)' : undefined }}>{stat.value}</span>
                                        </div>
                                    )
                                })}
                            </div>

                            {trainer.ratingCount > 0 && (
                                <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start', marginTop: 'calc(-1 * var(--space-2))', marginBottom: 'var(--space-3)' }} onClick={() => setRatingsTrainer(trainer)}>
                                    <Star size={14} /> View ratings ({trainer.ratingCount})
                                </button>
                            )}

                            <div style={{ marginBottom: 'var(--space-4)' }}>
                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginBottom: 'var(--space-2)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Certifications</p>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                                    {trainer.certifications.map(cert => (
                                        <span key={cert} className="tag tag-info">{cert}</span>
                                    ))}
                                    {trainer.certifications.length === 0 && (
                                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>No certifications listed</span>
                                    )}
                                </div>
                            </div>

                            <FormActions style={{ marginTop: 'auto', paddingTop: 'var(--space-3)' }}>
                                <button
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => {
                                        setClientSearch('')
                                        setManageClientsTrainerId(trainer.id)
                                    }}
                                    title="Assign or modify members"
                                >
                                    <Users size={14} /> Members ({trainer.clientCount || 0})
                                </button>
                                <button className="btn btn-ghost btn-sm" onClick={() => openEdit(trainer)} title="Edit">
                                    <Pencil size={14} /> Edit
                                </button>
                                <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => setDeleteConfirm(trainer)} title="Delete">
                                    <Trash2 size={14} /> Delete
                                </button>
                            </FormActions>
                        </Card>
                    ))}
                </div>
            ) : (
                <EmptyState title={state.trainers.length === 0 ? 'No trainers yet. Add your first trainer to get started.' : 'No trainers match your search.'} />
            )}

            {/* Member ratings for one trainer (owner only; RLS limits rows) */}
            <Modal isOpen={!!ratingsTrainer} onClose={() => setRatingsTrainer(null)} title={`Ratings — ${ratingsTrainer?.name || ''}`}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', maxHeight: 420, overflowY: 'auto' }}>
                    {ratingsTrainer && (
                        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                            Average <strong style={{ color: 'var(--accent)' }}>★ {ratingsTrainer.rating ?? '—'}</strong> from {ratingsTrainer.ratingCount || 0} rating{ratingsTrainer.ratingCount === 1 ? '' : 's'}
                        </p>
                    )}
                    {trainerRatingsList.map(r => (
                        <div key={r.id || r.memberId} style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--space-2)' }}>
                                <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{state.members.find(m => m.id === r.memberId)?.name || 'Former member'}</span>
                                <span style={{ color: 'var(--accent)', fontSize: 'var(--text-sm)' }} aria-label={`${r.rating} of 5`}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>
                            </div>
                            {r.comment && <p style={{ fontSize: 'var(--text-sm)', marginTop: 'var(--space-1)' }}>{r.comment}</p>}
                            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 'var(--space-1)' }}>{r.updatedAt ? formatDate(r.updatedAt) : ''}</p>
                        </div>
                    ))}
                </div>
            </Modal>

            {/* Add / Edit Modal */}
            <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Trainer' : 'Add New Trainer'}>
                <div className="ui-form">
                    <FormField label="Full Name" required>
                        <input className="input" value={form.name} onChange={e => handleField('name', e.target.value)} placeholder="Priya Sharma" />
                    </FormField>
                    <FormGrid cols={2}>
                        <FormField label="Email" required error={emailError}>
                            <input className="input" type="email" value={form.email} onChange={e => handleField('email', e.target.value)} placeholder="priya@forgegym.com" style={emailError ? { borderColor: 'var(--danger)' } : undefined} />
                        </FormField>
                        <FormField label="Phone" error={phoneError}>
                            <input className="input" value={form.phone} onChange={e => handleField('phone', e.target.value)} placeholder="+91 99887 76655" style={phoneError ? { borderColor: 'var(--danger)' } : undefined} />
                        </FormField>
                    </FormGrid>
                    <FormGrid cols={2}>
                        <FormField label="Specialization">
                            <Select value={form.specialization} onChange={e => handleField('specialization', e.target.value)}>
                                {SPECIALIZATIONS.map(s => <option key={s} value={s}>{s}</option>)}
                            </Select>
                        </FormField>
                        <FormField label="Experience (years)" error={experienceError}>
                            <input className="input" type="number" min="0" value={form.experience} onChange={e => handleField('experience', e.target.value)} placeholder="6" style={experienceError ? { borderColor: 'var(--danger)' } : undefined} />
                        </FormField>
                    </FormGrid>
                    <FormGrid cols={2}>
                        <FormField label="Status">
                            <Select value={form.status} onChange={e => handleField('status', e.target.value)}>
                                <option value="active">Active</option>
                                <option value="inactive">Inactive</option>
                            </Select>
                        </FormField>
                        <FormField label="Join Date">
                            <DateInput value={form.joinDate} onChange={e => handleField('joinDate', e.target.value)} />
                        </FormField>
                    </FormGrid>

                    <FormField label="Certifications">
                        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                            <input
                                className="input"
                                value={certInput}
                                onChange={e => setCertInput(e.target.value)}
                                placeholder="e.g. ACE CPT"
                                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addCert())}
                            />
                            <button className="btn btn-secondary btn-sm" type="button" onClick={addCert}>Add</button>
                        </div>
                        {form.certifications.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', marginTop: 'var(--space-2)' }}>
                                {form.certifications.map((c, i) => (
                                    <span key={i} className="tag tag-info" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }} onClick={() => removeCert(i)}>
                                        {c} <span style={{ fontSize: 10, opacity: 0.7 }}>✕</span>
                                    </span>
                                ))}
                            </div>
                        )}
                    </FormField>

                    <FormActions>
                        <button className="btn btn-secondary btn-sm" onClick={() => setModalOpen(false)}>Cancel</button>
                        <button className="btn btn-primary btn-sm" onClick={handleSave} disabled={!form.name.trim() || !isEmailOk || !isExperienceOk || emailSaving}>
                            {emailSaving ? 'Changing email...' : editing ? 'Save Changes' : 'Add Trainer'}
                        </button>
                    </FormActions>
                </div>
            </Modal>

            {/* Manage Trainer Clients Modal */}
            <Modal
                isOpen={!!manageTrainer}
                onClose={() => setManageClientsTrainerId(null)}
                title={manageTrainer ? `Manage Members — ${manageTrainer.name}` : 'Manage Members'}
            >
                {manageTrainer && (() => {
                    const q = clientSearch.trim().toLowerCase()
                    const visibleMembers = state.members.filter(m =>
                        !q || m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q)
                    )
                    const assignedMembers = visibleMembers.filter(m => m.trainerId === manageTrainer.id)
                    const otherMembers = visibleMembers.filter(m => m.trainerId !== manageTrainer.id)

                    return (
                        <div className="ui-form">
                            <ActionToolbar
                                searchValue={clientSearch}
                                onSearchChange={setClientSearch}
                                searchPlaceholder="Search members by name or email..."
                            />

                            <div style={{ maxHeight: 340, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                                <div>
                                    <p className="ui-form-label" style={{ marginBottom: 'var(--space-2)' }}>
                                        Assigned to {manageTrainer.name} ({assignedMembers.length})
                                    </p>
                                    {assignedMembers.length === 0 ? (
                                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>No members assigned yet.</p>
                                    ) : (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                                            {assignedMembers.map(m => (
                                                <div key={m.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px', background: 'var(--bg-input)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                                                        <Avatar name={m.name} size="sm" />
                                                        <div style={{ minWidth: 0 }}>
                                                            <div style={{ fontSize: 'var(--text-sm)', fontWeight: 700 }}>{m.name}</div>
                                                            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{m.goal} · {m.membershipType === 'pt' ? 'PT' : 'Regular'}</div>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="btn btn-danger-outline btn-sm"
                                                        onClick={() => handleAssignMemberToTrainer(m.id, null)}
                                                    >
                                                        <UserMinus size={13} /> Unassign
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div>
                                    <p className="ui-form-label" style={{ marginBottom: 'var(--space-2)' }}>
                                        Other Members ({otherMembers.length})
                                    </p>
                                    {otherMembers.length === 0 ? (
                                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>All matching members are assigned to this trainer.</p>
                                    ) : (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                                            {otherMembers.map(m => {
                                                const currentTrainer = m.trainerId ? state.trainers.find(t => t.id === m.trainerId) : null
                                                return (
                                                    <div key={m.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px', background: 'var(--bg-input)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                                                            <Avatar name={m.name} size="sm" />
                                                            <div style={{ minWidth: 0 }}>
                                                                <div style={{ fontSize: 'var(--text-sm)', fontWeight: 700 }}>{m.name}</div>
                                                                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                                                                    {currentTrainer ? `Currently: ${currentTrainer.name}` : 'Unassigned'} · {m.membershipType === 'pt' ? 'PT' : 'Regular'}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            className="btn btn-primary btn-sm"
                                                            onClick={() => handleAssignMemberToTrainer(m.id, manageTrainer.id)}
                                                        >
                                                            <UserPlus size={13} /> {currentTrainer ? 'Reassign' : 'Assign'}
                                                        </button>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>

                            <FormActions>
                                <button type="button" className="btn btn-primary btn-sm" onClick={() => setManageClientsTrainerId(null)}>Done</button>
                            </FormActions>
                        </div>
                    )
                })()}
            </Modal>

            {/* Delete Confirmation Modal */}
            <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="Delete Trainer">
                <div className="ui-form">
                    <p style={{ color: 'var(--text-secondary)' }}>
                        Are you sure you want to remove <strong style={{ color: 'var(--text-primary)' }}>{deleteConfirm?.name}</strong> from the trainers list? Any assigned members will become unassigned.
                    </p>
                    <FormActions>
                        <button className="btn btn-secondary btn-sm" onClick={() => setDeleteConfirm(null)}>Cancel</button>
                        <button className="btn btn-danger btn-sm" onClick={() => handleDelete(deleteConfirm.id)}>Delete Trainer</button>
                    </FormActions>
                </div>
            </Modal>
            {emailNotice && (
                <Modal isOpen onClose={() => setEmailNotice(null)} title="Email Changed">
                    <div className="ui-form">
                        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{emailNotice}</p>
                        <FormActions>
                            <button className="btn btn-primary btn-sm" onClick={() => setEmailNotice(null)}>OK</button>
                        </FormActions>
                    </div>
                </Modal>
            )}
        </PageContainer>
    )
}
