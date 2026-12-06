import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { findCurrentMember, generateUuid } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, FormField, FormGrid, FormActions, Select } from '../../components/ui'
import Modal from '../../components/Modal'
import { CalendarDays, Clock, XCircle, Plus } from 'lucide-react'

const TIME_SLOTS = [
    { from: '07:00 AM', to: '08:00 AM' },
    { from: '08:30 AM', to: '09:30 AM' },
    { from: '10:00 AM', to: '11:00 AM' },
    { from: '05:00 PM', to: '06:00 PM' },
    { from: '06:30 PM', to: '07:30 PM' },
    { from: '08:00 PM', to: '09:00 PM' },
]

export default function BookSessions() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const memberData = findCurrentMember(state.members, user)
    const defaultTrainer = state.trainers.find(t => t.id === memberData?.trainerId) || state.trainers[0]

    const [isModalOpen, setIsModalOpen] = useState(false)
    const [selectedTrainerId, setTrainerId] = useState('')
    const trainerId = selectedTrainerId || defaultTrainer?.id || ''
    const [date, setDate] = useState(() => new Date(Date.now() + 86400000).toISOString().split('T')[0])
    const [slotIndex, setSlotIndex] = useState(0)
    const [notes, setNotes] = useState('')

    const myBookings = useMemo(() => {
        return (state.sessions || [])
            .filter(s => s.status !== 'Cancelled' && (s.memberId === memberData?.id || s.clientName === memberData?.name))
            .sort((a, b) => new Date(a.date) - new Date(b.date))
    }, [state.sessions, memberData])

    const handleBook = (e) => {
        e.preventDefault()
        if (!date || !trainerId) return
        const slot = TIME_SLOTS[slotIndex] || TIME_SLOTS[0]
        dispatch({
            type: 'ADD_SESSION',
            payload: {
                id: generateUuid(),
                trainerId,
                memberId: memberData?.id,
                clientName: memberData?.name || user?.name || 'Member',
                date,
                timeFrom: slot.from,
                timeTo: slot.to,
                notes: notes.trim() || '1-on-1 PT Session',
                status: 'Pending',
            }
        })
        setNotes('')
        setIsModalOpen(false)
    }

    const handleCancel = (id) => {
        dispatch({ type: 'CANCEL_SESSION', payload: id })
    }

    return (
        <PageContainer>
            <PageHeader
                title="Book"
                accentTitle="PT Session"
                subtitle="Reserve a 1-on-1 personal training session with your assigned trainer."
                actions={
                    <button className="btn btn-primary btn-sm" onClick={() => setIsModalOpen(true)}>
                        <Plus size={15} /> Book Session
                    </button>
                }
            />

            {myBookings.length > 0 && (
                <div>
                    <h3 style={{ fontSize: 'var(--text-sm)', fontWeight: 700, marginBottom: 'var(--space-3)', letterSpacing: '0.05em', color: 'var(--text-secondary)' }}>
                        Your Upcoming Sessions ({myBookings.length})
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                        {myBookings.map((b) => {
                            const trainer = state.trainers.find(t => t.id === b.trainerId)
                            return (
                                <Card
                                    key={b.id}
                                    padding="compact"
                                    accentPosition="left"
                                    accentColor={b.status === 'Confirmed' ? 'var(--success)' : 'var(--warning)'}
                                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-3)' }}
                                >
                                    <div>
                                        <h4 style={{ fontWeight: 700, fontSize: 'var(--text-base)', marginBottom: 6 }}>Session with {trainer?.name || 'Trainer'}</h4>
                                        <div style={{ display: 'flex', gap: 'var(--space-4)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><CalendarDays size={14} /> {b.date}</span>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Clock size={14} /> {b.timeFrom} - {b.timeTo}</span>
                                        </div>
                                        {b.notes && <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginTop: 6 }}>{b.notes}</p>}
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                                        <span className={`tag ${b.status === 'Confirmed' ? 'tag-success' : 'tag-warning'}`}>{b.status}</span>
                                        <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => handleCancel(b.id)} title="Cancel session">
                                            <XCircle size={15} /> Cancel
                                        </button>
                                    </div>
                                </Card>
                            )
                        })}
                    </div>
                </div>
            )}

            <Card style={{ padding: 'var(--space-10)', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--bg-input)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)', marginBottom: 'var(--space-5)' }}>
                    <CalendarDays size={32} />
                </div>
                <h3 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, marginBottom: 'var(--space-2)' }}>Request a Session</h3>
                <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)', maxWidth: 320, marginBottom: 'var(--space-6)', lineHeight: 1.5 }}>
                    Select a date and time to work on your fitness goals with {defaultTrainer?.name || 'a dedicated trainer'}.
                </p>
                <button className="btn btn-primary" onClick={() => setIsModalOpen(true)}>
                    Pick Date & Time
                </button>
            </Card>

            <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Book PT Session">
                <form className="ui-form" onSubmit={handleBook}>
                    <FormField label="Trainer">
                        <Select value={trainerId} onChange={e => setTrainerId(e.target.value)}>
                            {state.trainers.map(t => (
                                <option key={t.id} value={t.id}>{t.name} · {t.specialization}</option>
                            ))}
                        </Select>
                    </FormField>

                    <FormField label="Date">
                        <input
                            className="input font-mono"
                            type="date"
                            value={date}
                            min={new Date().toISOString().split('T')[0]}
                            onChange={e => setDate(e.target.value)}
                            required
                        />
                    </FormField>

                    <FormField label="Time Slot">
                        <FormGrid cols={2} style={{ gap: 'var(--space-2)' }}>
                            {TIME_SLOTS.map((slot, idx) => (
                                <button
                                    key={slot.from}
                                    type="button"
                                    className={`btn btn-sm ${slotIndex === idx ? 'btn-primary' : 'btn-secondary'}`}
                                    onClick={() => setSlotIndex(idx)}
                                    style={{ justifyContent: 'center' }}
                                >
                                    {slot.from} - {slot.to}
                                </button>
                            ))}
                        </FormGrid>
                    </FormField>

                    <FormField label="Session Focus / Notes">
                        <input
                            className="input"
                            placeholder="e.g. Upper body hypertrophy, form check..."
                            value={notes}
                            onChange={e => setNotes(e.target.value)}
                        />
                    </FormField>

                    <FormActions>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIsModalOpen(false)}>Cancel</button>
                        <button type="submit" className="btn btn-primary btn-sm">Confirm Request</button>
                    </FormActions>
                </form>
            </Modal>
        </PageContainer>
    )
}
