import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { findCurrentMember, generateUuid, todayISO, sessionDisplay, sortSessionsNewestFirst } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState, FormField, FormGrid, FormActions, Select } from '../../components/ui'
import Modal from '../../components/Modal'
import QRCode from '../../components/QRCode'
import { CalendarDays, Clock, XCircle, Plus, QrCode } from 'lucide-react'

const TIME_SLOTS = [
    { from: '07:00 AM', to: '08:00 AM' },
    { from: '08:30 AM', to: '09:30 AM' },
    { from: '10:00 AM', to: '11:00 AM' },
    { from: '05:00 PM', to: '06:00 PM' },
    { from: '06:30 PM', to: '07:30 PM' },
    { from: '08:00 PM', to: '09:00 PM' },
]

// "17:05" (time input) -> "05:05 PM", the format the fixed slots use
function to12(t) {
    const [h, m] = t.split(':').map(Number)
    return `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`
}

export default function BookSessions() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const memberData = findCurrentMember(state.members, user)
    const defaultTrainer = state.trainers.find(t => t.id === memberData?.trainerId) || state.trainers[0]

    const [isModalOpen, setIsModalOpen] = useState(false)
    const [selectedTrainerId, setTrainerId] = useState('')
    const trainerId = selectedTrainerId || defaultTrainer?.id || ''
    const [date, setDate] = useState(() => new Date(Date.now() + 86400000).toISOString().split('T')[0])
    const [slotIndex, setSlotIndex] = useState(0) // -1 = custom time
    const [customFrom, setCustomFrom] = useState('')
    const [customTo, setCustomTo] = useState('')
    const customInvalid = slotIndex === -1 && (!customFrom || !customTo || customTo <= customFrom)
    const [notes, setNotes] = useState('')

    const [tab, setTab] = useState('upcoming')
    const [qrSession, setQrSession] = useState(null)

    const myBookings = useMemo(() => {
        return (state.sessions || [])
            .filter(s => s.memberId === memberData?.id || s.clientName === memberData?.name)
    }, [state.sessions, memberData])

    const groups = useMemo(() => {
        const today = todayISO()
        const g = { upcoming: [], history: [], cancelled: [] }
        sortSessionsNewestFirst(myBookings).forEach(s => g[sessionDisplay(s, today).group].push(s))
        g.upcoming.reverse() // soonest first
        return g
    }, [myBookings])

    const handleBook = (e) => {
        e.preventDefault()
        if (!date || !trainerId || customInvalid) return
        const slot = slotIndex === -1
            ? { from: to12(customFrom), to: to12(customTo) }
            : TIME_SLOTS[slotIndex] || TIME_SLOTS[0]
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
        <PageContainer variant="fullHeight">
            <PageHeader
                title="PT"
                accentTitle="Sessions"
                subtitle="Book 1-on-1 personal training and see your session history."
                actions={
                    <button className="btn btn-primary btn-sm" onClick={() => setIsModalOpen(true)}>
                        <Plus size={15} /> Book Session
                    </button>
                }
            />

            {myBookings.length === 0 ? (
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
            ) : (
                <>
                    <div style={{ display: 'flex', gap: 'var(--space-2)', flexShrink: 0 }}>
                        {[['upcoming', 'Upcoming'], ['history', 'History'], ['cancelled', 'Cancelled']].map(([key, label]) => (
                            <button key={key} className={`btn btn-sm ${tab === key ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab(key)}>
                                {label} ({groups[key].length})
                            </button>
                        ))}
                    </div>

                    <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', paddingRight: 4 }}>
                        {groups[tab].length === 0 && (
                            <EmptyState variant="plain" compact description={{ upcoming: 'No upcoming sessions.', history: 'No past sessions yet.', cancelled: 'No cancelled sessions.' }[tab]} />
                        )}
                        {groups[tab].map((b) => {
                            const trainer = state.trainers.find(t => t.id === b.trainerId)
                            const display = sessionDisplay(b)
                            const showQr = tab === 'upcoming' && b.status === 'Confirmed' && !b.checkIn
                            return (
                                <Card
                                    key={b.id}
                                    padding="compact"
                                    accentPosition="left"
                                    accentColor={`var(--${{ 'tag-success': 'success', 'tag-warning': 'warning', 'tag-danger': 'danger' }[display.tag] || 'border'})`}
                                    onClick={showQr ? () => setQrSession(b) : undefined}
                                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-3)', flexShrink: 0, cursor: showQr ? 'pointer' : undefined }}
                                >
                                    <div>
                                        <h4 style={{ fontWeight: 700, fontSize: 'var(--text-base)', marginBottom: 6 }}>Session with {trainer?.name || 'Trainer'}</h4>
                                        <div style={{ display: 'flex', gap: 'var(--space-4)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><CalendarDays size={14} /> {b.date}</span>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Clock size={14} /> {b.timeFrom} - {b.timeTo}</span>
                                        </div>
                                        {b.notes && <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginTop: 6 }}>{b.notes}</p>}
                                        {b.checkIn && <p className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 6 }}>In {b.checkIn}{b.checkOut ? ` · Out ${b.checkOut}` : ''}</p>}
                                        {showQr && <p style={{ fontSize: 'var(--text-xs)', color: 'var(--accent)', marginTop: 6, display: 'flex', alignItems: 'center', gap: 4 }}><QrCode size={13} /> Tap to show check-in QR</p>}
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                                        <span className={`tag ${display.tag}`}>{display.label}</span>
                                        {tab === 'upcoming' && !b.checkIn && (
                                            <button className="btn btn-ghost btn-sm btn-danger-text" onClick={(e) => { e.stopPropagation(); handleCancel(b.id) }} title="Cancel session">
                                                <XCircle size={15} /> Cancel
                                            </button>
                                        )}
                                    </div>
                                </Card>
                            )
                        })}
                    </div>
                </>
            )}

            <Modal isOpen={!!qrSession} onClose={() => setQrSession(null)} title="Session Check-in">
                {qrSession && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-3)', textAlign: 'center' }}>
                        <QRCode value={`session:${qrSession.id}`} size={200} />
                        <p style={{ fontWeight: 700 }}>{qrSession.date} · {qrSession.timeFrom} - {qrSession.timeTo}</p>
                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', maxWidth: 280 }}>
                            Show this to your trainer at the start of the session. One scan checks you in for the session and the gym.
                        </p>
                    </div>
                )}
            </Modal>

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
                            <button
                                type="button"
                                className={`btn btn-sm ${slotIndex === -1 ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setSlotIndex(-1)}
                                style={{ justifyContent: 'center', gridColumn: '1 / -1' }}
                            >
                                Custom time
                            </button>
                        </FormGrid>
                        {slotIndex === -1 && (
                            <FormGrid cols={2} style={{ marginTop: 'var(--space-2)' }}>
                                <FormField label="From">
                                    <input className="input font-mono" type="time" value={customFrom} onChange={e => setCustomFrom(e.target.value)} required />
                                </FormField>
                                <FormField label="To">
                                    <input className="input font-mono" type="time" value={customTo} onChange={e => setCustomTo(e.target.value)} required />
                                </FormField>
                            </FormGrid>
                        )}
                        {slotIndex === -1 && customFrom && customTo && customTo <= customFrom && (
                            <span className="ui-form-error">End time must be after the start time.</span>
                        )}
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
                        <button type="submit" className="btn btn-primary btn-sm" disabled={customInvalid} style={{ opacity: customInvalid ? 0.4 : 1 }}>Confirm Request</button>
                    </FormActions>
                </form>
            </Modal>
        </PageContainer>
    )
}
