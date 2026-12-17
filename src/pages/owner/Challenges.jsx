import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { Plus, Pencil, Trash2, Trophy, Users, CheckCircle2 } from 'lucide-react'
import { formatDate, generateUuid, CHALLENGE_METRICS } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState, FormField, FormGrid, FormActions, Select } from '../../components/ui'
import Modal from '../../components/Modal'

const EMPTY_CHALLENGE = {
    title: '',
    description: '',
    metric: 'checkins',
    target: '',
    rewardPoints: '',
    badge: '',
    startDate: '',
    endDate: '',
}

export default function Challenges() {
    const { state, dispatch } = useApp()
    const [modalOpen, setModalOpen] = useState(false)
    const [editing, setEditing] = useState(null)
    const [form, setForm] = useState(EMPTY_CHALLENGE)
    const [deleteConfirm, setDeleteConfirm] = useState(null)
    const today = new Date().toLocaleDateString('en-CA') // local YYYY-MM-DD

    const openAdd = () => {
        setEditing(null)
        setForm(EMPTY_CHALLENGE)
        setModalOpen(true)
    }

    const openEdit = (ch) => {
        setEditing(ch)
        setForm({ ...ch, target: String(ch.target), rewardPoints: String(ch.rewardPoints) })
        setModalOpen(true)
    }

    const handleField = (key, value) => setForm(prev => ({ ...prev, [key]: value }))

    const target = Number(form.target)
    const reward = Number(form.rewardPoints || 0)
    const targetError = form.target !== '' && !(Number.isInteger(target) && target > 0) ? 'Target must be a whole number above 0' : ''
    const rewardError = !(Number.isInteger(reward) && reward >= 0) ? 'Reward must be a whole number, 0 or more' : ''
    const dateError = form.startDate && form.endDate && form.endDate < form.startDate ? 'End date must be on or after the start date' : ''
    const canSave = form.title.trim() && form.target !== '' && !targetError && !rewardError && form.startDate && form.endDate && !dateError

    const handleSave = () => {
        if (!canSave) return
        dispatch({
            type: 'SAVE_CHALLENGE',
            payload: {
                id: editing?.id || generateUuid(),
                title: form.title.trim(),
                description: form.description.trim(),
                metric: form.metric,
                target,
                rewardPoints: reward,
                badge: form.badge.trim(),
                startDate: form.startDate,
                endDate: form.endDate,
            },
        })
        setModalOpen(false)
    }

    const handleDelete = (id) => {
        dispatch({ type: 'DELETE_CHALLENGE', payload: id })
        setDeleteConfirm(null)
    }

    const statusTag = (ch) => {
        if (today < ch.startDate) return <span className="tag tag-info">Upcoming</span>
        if (today > ch.endDate) return <span className="tag tag-neutral">Ended</span>
        return <span className="tag tag-success">Active</span>
    }

    return (
        <PageContainer>
            <PageHeader
                title="Gym"
                accentTitle="Challenges"
                subtitle="Create challenges for members to join, track, and earn reward points"
                actions={
                    <button className="btn btn-primary btn-sm" onClick={openAdd}>
                        <Plus size={14} /> New Challenge
                    </button>
                }
            />

            {state.challenges.length === 0 ? (
                <EmptyState title="No challenges yet. Create one to get members competing." />
            ) : (
                <div className="card-grid">
                    {state.challenges.map(ch => {
                        const participants = state.challengeParticipants.filter(p => p.challengeId === ch.id)
                        const completedCount = participants.filter(p => p.completedAt).length
                        return (
                            <Card key={ch.id} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                                <div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-2)', marginBottom: 'var(--space-3)' }}>
                                        {ch.badge ? <span className="tag tag-info">{ch.badge}</span> : <span />}
                                        {statusTag(ch)}
                                    </div>
                                    <h3 style={{ fontWeight: 700, fontSize: 'var(--text-lg)', marginBottom: 'var(--space-2)' }}>{ch.title}</h3>
                                    {ch.description && <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{ch.description}</p>}
                                    <p className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 'var(--space-2)' }}>
                                        {formatDate(ch.startDate)} → {formatDate(ch.endDate)}
                                    </p>
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
                                    {[
                                        { icon: Trophy, label: 'Goal', value: `${ch.target.toLocaleString()} ${CHALLENGE_METRICS[ch.metric]?.unit || ''}` },
                                        { icon: Trophy, label: 'Reward', value: `+${ch.rewardPoints} pts` },
                                        { icon: Users, label: 'Participants', value: participants.length },
                                        { icon: CheckCircle2, label: 'Completed', value: completedCount },
                                    ].map(stat => {
                                        const StatIcon = stat.icon
                                        return (
                                            <div key={stat.label} style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', marginBottom: 'var(--space-1)', color: 'var(--accent)' }}>
                                                    <StatIcon size={14} />
                                                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{stat.label}</span>
                                                </div>
                                                <span className="font-mono" style={{ fontWeight: 700 }}>{stat.value}</span>
                                            </div>
                                        )
                                    })}
                                </div>

                                <FormActions style={{ marginTop: 'auto', paddingTop: 'var(--space-3)' }}>
                                    <button className="btn btn-ghost btn-sm" onClick={() => openEdit(ch)} title="Edit">
                                        <Pencil size={14} /> Edit
                                    </button>
                                    <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => setDeleteConfirm(ch)} title="Delete">
                                        <Trash2 size={14} /> Delete
                                    </button>
                                </FormActions>
                            </Card>
                        )
                    })}
                </div>
            )}

            {/* Add / Edit Modal */}
            <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Challenge' : 'New Challenge'}>
                <div className="ui-form">
                    <FormField label="Title" required>
                        <input className="input" value={form.title} onChange={e => handleField('title', e.target.value)} placeholder="30-Day Consistency" />
                    </FormField>
                    <FormField label="Description">
                        <textarea className="input" rows={3} value={form.description} onChange={e => handleField('description', e.target.value)} placeholder="Check in at the gym 20 times this month." />
                    </FormField>
                    <FormGrid cols={2}>
                        <FormField label="Measure">
                            <Select value={form.metric} onChange={e => handleField('metric', e.target.value)}>
                                {Object.entries(CHALLENGE_METRICS).map(([value, m]) => <option key={value} value={value}>{m.label}</option>)}
                            </Select>
                        </FormField>
                        <FormField label={`Target (${CHALLENGE_METRICS[form.metric].unit})`} required error={targetError}>
                            <input className="input" type="number" min="1" step="1" value={form.target} onChange={e => handleField('target', e.target.value)} placeholder="20" />
                        </FormField>
                    </FormGrid>
                    <FormGrid cols={2}>
                        <FormField label="Start Date" required>
                            <input className="input" type="date" value={form.startDate} onChange={e => handleField('startDate', e.target.value)} />
                        </FormField>
                        <FormField label="End Date" required error={dateError}>
                            <input className="input" type="date" value={form.endDate} onChange={e => handleField('endDate', e.target.value)} />
                        </FormField>
                    </FormGrid>
                    <FormGrid cols={2}>
                        <FormField label="Reward Points" error={rewardError} hint="Added once when a member completes it">
                            <input className="input" type="number" min="0" step="1" value={form.rewardPoints} onChange={e => handleField('rewardPoints', e.target.value)} placeholder="500" />
                        </FormField>
                        <FormField label="Badge">
                            <input className="input" value={form.badge} onChange={e => handleField('badge', e.target.value)} placeholder="💪 Forge Master" />
                        </FormField>
                    </FormGrid>

                    <FormActions>
                        <button className="btn btn-secondary btn-sm" onClick={() => setModalOpen(false)}>Cancel</button>
                        <button className="btn btn-primary btn-sm" onClick={handleSave} disabled={!canSave}>
                            {editing ? 'Save Changes' : 'Create Challenge'}
                        </button>
                    </FormActions>
                </div>
            </Modal>

            <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="Delete Challenge">
                <div className="ui-form">
                    <p style={{ color: 'var(--text-secondary)' }}>
                        Delete <strong style={{ color: 'var(--text-primary)' }}>{deleteConfirm?.title}</strong>? Members' participation in it is removed too. Points already claimed are kept.
                    </p>
                    <FormActions>
                        <button className="btn btn-secondary btn-sm" onClick={() => setDeleteConfirm(null)}>Cancel</button>
                        <button className="btn btn-danger btn-sm" onClick={() => handleDelete(deleteConfirm.id)}>Delete Challenge</button>
                    </FormActions>
                </div>
            </Modal>
        </PageContainer>
    )
}
