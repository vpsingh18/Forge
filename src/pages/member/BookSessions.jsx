import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { findCurrentMember, todayISO, sessionDisplay, sortSessionsNewestFirst, memberCanCancelSession, rememberSelfCancelled, MEMBER_CANCEL_NOTICE_HOURS, formatDate, formatTime12 } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState, FormActions } from '../../components/ui'
import Modal from '../../components/Modal'
import QRCode from '../../components/QRCode'
import { CalendarDays, Clock, XCircle, QrCode } from 'lucide-react'

// Members only view their sessions here; trainers book them (Trainer dashboard → Book Session)
export default function BookSessions() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const memberData = findCurrentMember(state.members, user)
    const myTrainer = state.trainers.find(t => t.id === memberData?.trainerId)

    const [tab, setTab] = useState('upcoming')
    const [qrSession, setQrSession] = useState(null)
    const [cancelTarget, setCancelTarget] = useState(null)

    const myBookings = useMemo(() => {
        return (state.sessions || [])
            .filter(s => s.memberId === memberData?.id)
    }, [state.sessions, memberData])

    const groups = useMemo(() => {
        const today = todayISO()
        const g = { upcoming: [], history: [], cancelled: [] }
        sortSessionsNewestFirst(myBookings).forEach(s => g[sessionDisplay(s, today).group].push(s))
        g.upcoming.reverse() // soonest first
        return g
    }, [myBookings])

    const handleCancel = (id) => {
        rememberSelfCancelled(user?.id || 'member', id)
        dispatch({ type: 'CANCEL_SESSION', payload: id })
        setCancelTarget(null)
    }

    return (
        <PageContainer variant="fullHeight">
            <PageHeader
                title="PT"
                accentTitle="Sessions"
                subtitle="Your 1-on-1 personal training sessions, booked by your trainer."
            />

            {myBookings.length === 0 ? (
                <EmptyState
                    icon={<CalendarDays size={32} />}
                    title="No PT sessions yet"
                    description={memberData && memberData.membershipType !== 'pt' ? 'PT sessions are included with a PT membership. Contact your trainer or the gym to upgrade.' : myTrainer ? `${myTrainer.name} will book your sessions. They'll show up here.` : 'Once a trainer is assigned to you, the sessions they book will show up here.'}
                />
            ) : (
                <>
                    <div className="tab-row" style={{ display: 'flex', gap: 'var(--space-2)', flexShrink: 0, flexWrap: 'wrap' }}>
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
                                        {tab === 'upcoming' && !b.checkIn && (memberCanCancelSession(b) ? (
                                            <button className="btn btn-ghost btn-sm btn-danger-text" onClick={(e) => { e.stopPropagation(); setCancelTarget(b) }} title="Cancel session">
                                                <XCircle size={15} /> Cancel
                                            </button>
                                        ) : (
                                            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>Within {MEMBER_CANCEL_NOTICE_HOURS}h, contact your trainer to cancel</span>
                                        ))}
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

            <Modal isOpen={!!cancelTarget} onClose={() => setCancelTarget(null)} title="Cancel Session">
                {cancelTarget && (
                    <>
                        <p>
                            Cancel your session with {state.trainers.find(t => t.id === cancelTarget.trainerId)?.name || 'your trainer'} on {formatDate(cancelTarget.date)} · {formatTime12(cancelTarget.timeFrom)}?
                        </p>
                        <FormActions>
                            <button className="btn btn-secondary btn-sm" onClick={() => setCancelTarget(null)}>Keep session</button>
                            <button className="btn btn-danger-outline btn-sm" onClick={() => handleCancel(cancelTarget.id)}>
                                <XCircle size={14} /> Cancel session
                            </button>
                        </FormActions>
                    </>
                )}
            </Modal>

        </PageContainer>
    )
}
