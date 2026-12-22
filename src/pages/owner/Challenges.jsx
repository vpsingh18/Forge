import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { Plus, Pencil, Trash2, Trophy, Users, CheckCircle2 } from 'lucide-react'
import { formatDate, generateUuid, CHALLENGE_METRICS } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState, FormField, FormGrid, FormActions, Select, DateInput } from '../../components/ui'
import Modal from '../../components/Modal'
import { addDaysISO } from '../../utils/reports'

const EMPTY_CHALLENGE = {
    title: '',
    description: '',
    metric: 'checkins',
    target: '',
    targetSilver: '',
    targetGold: '',
    personalIncrease: null,
    rewardPoints: '',
    silverPoints: '',
    goldPoints: '',
    badge: '',
    startDate: '',
    endDate: '',
}

// days: how long the challenge runs, counting its first day
const TEMPLATES = [
    { title: '7-Day Kickstart', description: 'Check in at the gym on 4 days this week.', metric: 'checkins', target: 4, rewardPoints: 100, badge: '⚡ Kickstart', days: 7 },
    { title: 'Welcome Back', description: 'Been away for a while? Check in 3 times in 10 days.', metric: 'checkins', target: 3, rewardPoints: 100, badge: '🔁 Comeback', days: 10 },
    { title: '30-Day Consistency', description: 'Check in at the gym as often as you can in 30 days.', metric: 'checkins', target: 8, targetSilver: 12, targetGold: 16, rewardPoints: 100, silverPoints: 100, goldPoints: 150, badge: '💪 Consistent', days: 30 },
    { title: 'Workout Builder', description: 'Complete 12 workouts in 30 days.', metric: 'workouts', target: 12, rewardPoints: 300, badge: '🏋️ Builder', days: 30 },
    { title: 'Calorie Crusher', description: 'Burn 5,000 kcal in logged workouts in 30 days.', metric: 'kcal', target: 5000, rewardPoints: 300, badge: '🔥 Crusher', days: 30 },
]

const NUMBER_FIELDS = ['target', 'targetSilver', 'targetGold', 'rewardPoints', 'silverPoints', 'goldPoints']
// Inputs hold text; an unused tier (or its 0 reward) shows as empty
const toForm = ch => ({ ...EMPTY_CHALLENGE, ...ch, ...Object.fromEntries(NUMBER_FIELDS.map(k => [k, ch[k] ? String(ch[k]) : ''])) })
const PERSONAL_INCREASE = 20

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
        setForm(toForm(ch))
        setModalOpen(true)
    }

    const applyTemplate = (title) => {
        const { days, ...template } = TEMPLATES.find(t => t.title === title)
        setForm({ ...toForm(template), startDate: today, endDate: addDaysISO(today, days - 1) })
    }

    const handleField = (key, value) => setForm(prev => ({ ...prev, [key]: value }))

    const target = Number(form.target)
    const personal = form.personalIncrease !== null
    const increase = Number(form.personalIncrease)
    const personalError = personal && !(Number.isInteger(increase) && increase >= 1 && increase <= 100) ? 'Enter a whole number from 1 to 100' : ''
    const silver = personal ? 0 : Number(form.targetSilver || 0)
    const gold = personal ? 0 : Number(form.targetGold || 0)
    const rewards = [form.rewardPoints, form.silverPoints, form.goldPoints].map(v => Number(v || 0))
    const tierError = [silver, gold].some(n => !Number.isInteger(n) || n < 0) ? 'Targets must be whole numbers'
        : gold && !silver ? 'Set a Silver target before Gold'
            : silver && silver <= target ? 'Silver must be above Bronze'
                : gold && gold <= silver ? 'Gold must be above Silver' : ''
    const targetError = form.target !== '' && !(Number.isInteger(target) && target > 0) ? 'Target must be a whole number above 0' : ''
    const rewardError = rewards.some(n => !(Number.isInteger(n) && n >= 0)) ? 'Rewards must be whole numbers, 0 or more' : ''
    const dateError = form.startDate && form.endDate && form.endDate < form.startDate ? 'End date must be on or after the start date' : ''
    const canSave = form.title.trim() && form.target !== '' && !targetError && !tierError && !personalError && !rewardError && form.startDate && form.endDate && !dateError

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
                targetSilver: silver || null,
                targetGold: gold || null,
                personalIncrease: personal ? increase : null,
                rewardPoints: rewards[0],
                silverPoints: silver ? rewards[1] : 0,
                goldPoints: gold ? rewards[2] : 0,
                badge: form.badge.trim(),
                startDate: form.startDate,
                endDate: form.endDate,
            },
        })
        setModalOpen(false)
    }

    // Once someone has completed it, a challenge is archived instead, so they keep their points
    const isEarned = id => state.challengeParticipants.some(p => p.challengeId === id && (p.completedAt || p.silverAt || p.goldAt))
    const challenges = state.challenges.filter(ch => !ch.archivedAt)

    const handleDelete = (id) => {
        dispatch(isEarned(id)
            ? { type: 'ARCHIVE_CHALLENGE', payload: { id, archivedAt: new Date().toISOString() } }
            : { type: 'DELETE_CHALLENGE', payload: id })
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

            {challenges.length === 0 ? (
                <EmptyState title="No challenges yet. Create one to get members competing." />
            ) : (
                <div className="card-grid">
                    {challenges.map(ch => {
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
                                        { icon: Trophy, label: 'Goal', value: `${[ch.target, ch.targetSilver, ch.targetGold].filter(Boolean).map(n => n.toLocaleString()).join(' / ')}${ch.personalIncrease ? '+' : ''} ${CHALLENGE_METRICS[ch.metric]?.unit || ''}` },
                                        { icon: Trophy, label: 'Reward', value: `+${[ch.rewardPoints, ch.targetSilver && ch.silverPoints, ch.targetGold && ch.goldPoints].filter(n => n != null && n !== false).join(' / ')} pts` },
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
                    {!editing && (
                        <FormField label="Start From">
                            <Select value={TEMPLATES.some(t => t.title === form.title) ? form.title : ''} onChange={e => (e.target.value ? applyTemplate(e.target.value) : setForm(EMPTY_CHALLENGE))}>
                                <option value="">Blank challenge</option>
                                {TEMPLATES.map(t => <option key={t.title} value={t.title}>{t.title}</option>)}
                            </Select>
                        </FormField>
                    )}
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
                        <FormField label={`${personal ? 'Lowest target' : 'Target'} (${CHALLENGE_METRICS[form.metric].unit})`} required error={targetError}>
                            <input className="input" type="number" min="1" step="1" value={form.target} onChange={e => handleField('target', e.target.value)} placeholder="20" />
                        </FormField>
                    </FormGrid>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', fontSize: 'var(--text-sm)' }}>
                        <input type="checkbox" checked={personal} onChange={e => handleField('personalIncrease', e.target.checked ? PERSONAL_INCREASE : null)} />
                        Personal target, based on each member’s last 4 weeks
                    </label>
                    {personal && (
                        <FormField label="Percent Above Their Last 4 Weeks" required error={personalError}>
                            <input className="input" type="number" min="1" max="100" step="1" value={form.personalIncrease} onChange={e => handleField('personalIncrease', e.target.value)} />
                        </FormField>
                    )}
                    {!personal && (
                        <FormGrid cols={2}>
                            <FormField label="Silver Target" error={tierError} hint="Optional harder targets; the target above becomes Bronze">
                                <input className="input" type="number" min="1" step="1" value={form.targetSilver} onChange={e => handleField('targetSilver', e.target.value)} />
                            </FormField>
                            <FormField label="Gold Target">
                                <input className="input" type="number" min="1" step="1" value={form.targetGold} onChange={e => handleField('targetGold', e.target.value)} />
                            </FormField>
                        </FormGrid>
                    )}
                    <FormGrid cols={2}>
                        <FormField label="Start Date" required>
                            <DateInput value={form.startDate} onChange={e => handleField('startDate', e.target.value)} />
                        </FormField>
                        <FormField label="End Date" required error={dateError}>
                            <DateInput value={form.endDate} onChange={e => handleField('endDate', e.target.value)} />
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

                    {silver > 0 && (
                        <FormGrid cols={2}>
                            <FormField label="Extra Points for Silver">
                                <input className="input" type="number" min="0" step="1" value={form.silverPoints} onChange={e => handleField('silverPoints', e.target.value)} placeholder="100" />
                            </FormField>
                            {gold > 0 && (
                                <FormField label="Extra Points for Gold">
                                    <input className="input" type="number" min="0" step="1" value={form.goldPoints} onChange={e => handleField('goldPoints', e.target.value)} placeholder="150" />
                                </FormField>
                            )}
                        </FormGrid>
                    )}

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
                        Delete <strong style={{ color: 'var(--text-primary)' }}>{deleteConfirm?.title}</strong>? {deleteConfirm && isEarned(deleteConfirm.id)
                            ? 'It disappears for everyone. Members who completed it keep their points; anyone still working on it can no longer finish.'
                            : 'It disappears for everyone, including members who joined it. Nobody has earned points from it yet.'}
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
