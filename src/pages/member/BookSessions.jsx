import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { findCurrentMember, generateUuid } from '../../utils/helpers'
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
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)', maxWidth: 800 }}>
            <div className="od-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>BOOK</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>PT SESSION</span>
                    </h1>
                    <p className="od-sub">Reserve a 1-on-1 personal training session with your assigned trainer.</p>
                </div>
                <button className="btn btn-primary btn-sm" onClick={() => setIsModalOpen(true)}>
                    <Plus size={15} /> Book Session
                </button>
            </div>

            {/* Upcoming Bookings */}
            {myBookings.length > 0 && (
                <div>
                    <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 12, letterSpacing: '0.05em', color: 'var(--text-secondary)' }}>
                        Your Upcoming Sessions ({myBookings.length})
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {myBookings.map((b) => {
                            const trainer = state.trainers.find(t => t.id === b.trainerId)
                            return (
                                <div key={b.id} className="card-flat" style={{ padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, borderLeft: `4px solid ${b.status === 'Confirmed' ? 'var(--success)' : 'var(--warning)'}` }}>
                                    <div>
                                        <h4 style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>Session with {trainer?.name || 'Trainer'}</h4>
                                        <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><CalendarDays size={14} /> {b.date}</span>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Clock size={14} /> {b.timeFrom} - {b.timeTo}</span>
                                        </div>
                                        {b.notes && <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6 }}>{b.notes}</p>}
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                        <span className={`tag ${b.status === 'Confirmed' ? 'tag-success' : 'tag-warning'}`}>{b.status}</span>
                                        <button className="btn btn-ghost btn-sm" onClick={() => handleCancel(b.id)} title="Cancel session" style={{ color: 'var(--danger)' }}>
                                            <XCircle size={16} /> Cancel
                                        </button>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </div>
            )}

            {/* PT Booking Section */}
            <div className="card-flat" style={{ padding: 40, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--bg-input)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)', marginBottom: 20 }}>
                    <CalendarDays size={32} />
                </div>
                <h3 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Request a Session</h3>
                <p style={{ color: 'var(--text-muted)', fontSize: 14, maxWidth: 320, marginBottom: 24, lineHeight: 1.5 }}>
                    Select a date and time to work on your fitness goals with {defaultTrainer?.name || 'a dedicated trainer'}.
                </p>
                <button className="btn btn-primary" style={{ padding: '12px 32px' }} onClick={() => setIsModalOpen(true)}>
                    Pick Date & Time
                </button>
            </div>

            {isModalOpen && (
                <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Book PT Session">
                    <form onSubmit={handleBook} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                        <div className="rev-fg">
                            <label className="rev-fg-label">Trainer</label>
                            <select className="input" value={trainerId} onChange={e => setTrainerId(e.target.value)}>
                                {state.trainers.map(t => (
                                    <option key={t.id} value={t.id}>{t.name} · {t.specialization}</option>
                                ))}
                            </select>
                        </div>

                        <div className="rev-fg">
                            <label className="rev-fg-label">Date</label>
                            <input
                                className="input font-mono"
                                type="date"
                                value={date}
                                min={new Date().toISOString().split('T')[0]}
                                onChange={e => setDate(e.target.value)}
                                required
                            />
                        </div>

                        <div className="rev-fg">
                            <label className="rev-fg-label">Time Slot</label>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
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
                            </div>
                        </div>

                        <div className="rev-fg">
                            <label className="rev-fg-label">Session Focus / Notes</label>
                            <input
                                className="input"
                                placeholder="e.g. Upper body hypertrophy, form check..."
                                value={notes}
                                onChange={e => setNotes(e.target.value)}
                            />
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIsModalOpen(false)}>Cancel</button>
                            <button type="submit" className="btn btn-primary btn-sm">Confirm Request</button>
                        </div>
                    </form>
                </Modal>
            )}
        </div>
    )
}
