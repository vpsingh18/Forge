import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, CalendarCheck } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable, Avatar, EmptyState } from '../../components/ui'
import StatCard from '../../components/StatCard'
import { generateUuid, findCurrentTrainer, computeMemberStatus, todayISO, findSessionClashes, sessionDisplay, timeToMinutes } from '../../utils/helpers'
import { analyzeTrends, mapGoalToEnum } from '../../utils/trendEngine'
import SessionBookingModal from './SessionBookingModal'
import AttendanceModal from './AttendanceModal'
import './TrainerDashboard.css'

function nowTime() {
    return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
}
// "07:00" (trainer bookings) or "07:00 AM" (member requests) -> "7:00 AM"; unreadable times shown as saved
function fmt12(t) {
    const mins = timeToMinutes(t)
    if (mins == null) return t
    const h = Math.floor(mins / 60)
    return `${h % 12 || 12}:${String(mins % 60).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`
}

export default function TrainerDashboard() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const navigate = useNavigate()

    const trainerData = findCurrentTrainer(state.trainers, user)
    const myClients = state.members.filter(m => m.trainerId === trainerData?.id)
    const ptClients = myClients.filter(m => m.membershipType === 'pt')
    const clientCount = myClients.length

    const today = todayISO()
    const todaysSessions = (state.sessions || []).filter(
        s => s.trainerId === trainerData?.id && s.date === today && s.status !== 'Cancelled'
    )
    const pendingSessions = (state.sessions || []).filter(
        s => s.trainerId === trainerData?.id && s.status === 'Pending'
    )

    const trainerRecord = (state.trainerAttendance || []).find(
        r => r.trainerId === trainerData?.id && r.date === today
    ) ?? null

    const thisMonthPrefix = today.slice(0, 7)
    const [calYear, calMonth] = today.split('-').map(Number)
    const calBlanks = (new Date(calYear, calMonth - 1, 1).getDay() + 6) % 7 // Monday-first, as in MiniCalendar
    const calDays = Array.from({ length: new Date(calYear, calMonth, 0).getDate() }, (_, i) => i + 1)
    const attendedDays = (state.trainerAttendance || [])
        .filter(r => r.trainerId === trainerData?.id && r.date.startsWith(thisMonthPrefix))
        .map(r => parseInt(r.date.split('-')[2]))

    const clientsMarkedToday = (state.clientAttendance || []).filter(
        r => r.date === today && ptClients.some(c => c.id === r.memberId)
    )

    const [sessionModal, setSessionModal] = useState(false)
    const [attendanceModal, setAttendanceModal] = useState(false)

    function handleBookSession(form) {
        if (!trainerData) return
        dispatch({
            type: 'ADD_SESSION',
            payload: {
                id: generateUuid(),
                trainerId: trainerData.id,
                memberId: form.clientId || form.memberId || null,
                ...form,
                status: 'Confirmed',
            }
        })
    }

    function handleClockIn() {
        if (!trainerData) return
        dispatch({
            type: 'ADD_TRAINER_ATTENDANCE',
            payload: { id: generateUuid(), trainerId: trainerData.id, date: today, clockIn: nowTime(), clockOut: null }
        })
    }

    function handleClockOut() {
        if (!trainerData) return
        dispatch({
            type: 'ADD_TRAINER_ATTENDANCE',
            payload: { ...(trainerRecord || {}), trainerId: trainerData.id, date: today, clockOut: nowTime() }
        })
    }

    function handleMarkClientAttendance(member) {
        if (!trainerData) return { blocked: 'error' }
        const existing = (state.clientAttendance || []).find(
            r => r.memberId === member.id && r.date === today
        )
        if (existing) return { blocked: 'already', time: existing.time }
        if (computeMemberStatus(member.expiryDate, member.status) === 'expired') return { blocked: 'expired' }
        dispatch({
            type: 'ADD_CLIENT_ATTENDANCE',
            payload: {
                id: generateUuid(), memberId: member.id, memberName: member.name,
                date: today, time: nowTime(), markedBy: trainerData.id,
            }
        })
    }

    // One check-in for a PT session: marks the session Attended and records the client's gym attendance
    function handleSessionCheckIn(sessionId) {
        const session = (state.sessions || []).find(s => s.id === sessionId)
        if (!session || session.trainerId !== trainerData?.id) return { blocked: 'notMine' }
        const name = session.clientName
        if (session.date !== today) return { blocked: 'notToday', name, date: session.date }
        if (session.checkIn) return { blocked: 'already', name, time: session.checkIn }
        if (session.status !== 'Confirmed') return { blocked: 'notConfirmed', name, status: session.status }
        const member = state.members.find(m => m.id === session.memberId)
        if (member) {
            const gym = handleMarkClientAttendance(member)
            if (gym?.blocked === 'expired') return { blocked: 'expired', name, expiryDate: member.expiryDate }
        }
        dispatch({ type: 'UPDATE_SESSION_ATTENDANCE', payload: { id: session.id, status: 'Completed', checkIn: nowTime() } })
        return { name }
    }

    // PT clients first; sort is stable so existing order holds within each group
    const clientRoster = [...myClients].sort((a, b) => (b.membershipType === 'pt') - (a.membershipType === 'pt')).map((m, idx) => {
        // Weight change between the last two check-ins, as on the Progress Tracker
        const logs = state.progressLogs.find(e => e.memberId === m.id)?.logs ?? []
        const trend = analyzeTrends(logs[logs.length - 1], logs[logs.length - 2] ?? null, mapGoalToEnum(m.goal))
        const w = trend.metrics?.weight
        const hasWeight = logs.length >= 2 && logs[logs.length - 1].weight != null && logs[logs.length - 2].weight != null
        const progressValue = !hasWeight ? '—'
            : w.direction === 'STABLE' ? 'Stable'
                : `${w.direction === 'UP' ? '+' : '−'}${w.delta.toFixed(1)}kg ${w.direction === 'UP' ? '↑' : '↓'}`
        const progressColor = hasWeight && w.direction !== 'STABLE'
            ? { POSITIVE: 'var(--success)', NEGATIVE: 'var(--danger)' }[w.sentiment] ?? 'var(--text-muted)'
            : 'var(--text-muted)'
        const attendanceRate = m.totalWorkouts > 0 ? Math.min(100, Math.round(m.totalWorkouts / 2.5)) : 0
        const status = m.streak > 7 ? 'On Fire' : m.streak === 0 ? 'At Risk' : 'Active'
        const statusColor = status === 'On Fire' ? 'var(--accent)' : status === 'At Risk' ? 'var(--danger)' : 'var(--success)'
        const colors = ['#3B82F6', '#8B5CF6', '#EC4899', '#22C55E', '#EF4444', '#F59E0B']
        return {
            id: m.id || idx,
            name: m.name,
            isPt: m.membershipType === 'pt',
            sub: `${m.goal} · ${m.totalWorkouts} workouts`,
            goal: m.goal,
            attendance: attendanceRate,
            progress: progressValue,
            progressColor,
            status,
            statusColor,
            color: colors[idx % colors.length],
        }
    })

    const rosterColumns = [
        {
            key: 'client',
            label: 'Client',
            render: c => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                    <Avatar name={c.name} size="sm" shape="rounded" style={{ background: c.color, color: '#fff' }} />
                    <div>
                        <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)', display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                            {c.name}
                            <span className={`tag ${c.isPt ? 'tag-info' : ''}`} style={c.isPt ? undefined : { background: 'var(--bg-input)', color: 'var(--text-muted)' }}>
                                {c.isPt ? 'PT' : 'Regular'}
                            </span>
                        </p>
                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{c.sub}</p>
                    </div>
                </div>
            ),
        },
        { key: 'goal', label: 'Goal', render: c => c.goal },
        {
            key: 'attendance',
            label: 'Attendance',
            render: c => (
                <div style={{ minWidth: 80 }}>
                    <div className="td-progress-bar">
                        <div style={{ width: `${c.attendance}%`, background: c.attendance > 60 ? 'var(--success)' : 'var(--danger)' }} />
                    </div>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{c.attendance}%</span>
                </div>
            ),
        },
        {
            key: 'progress',
            label: 'Progress',
            render: c => (
                <span style={{ color: c.progressColor }}>
                    {c.progress}
                </span>
            ),
        },
        {
            key: 'status',
            label: 'Status',
            render: c => (
                <span className="tag" style={{ background: `${c.statusColor}22`, color: c.statusColor }}>{c.status}</span>
            ),
        },
        {
            key: 'action',
            label: '',
            align: 'right',
            render: c => (
                <button className="btn btn-secondary btn-sm" onClick={() => navigate('/trainer/clients')}>
                    {c.status === 'At Risk' ? 'Follow Up' : 'Edit Plan'}
                </button>
            ),
        },
    ]

    return (
        <PageContainer>
            <PageHeader
                title="Trainer"
                accentTitle="Hub"
                subtitle={`${trainerData?.name || 'Trainer'} · ${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })} · ${todaysSessions.length} session${todaysSessions.length !== 1 ? 's' : ''} today`}
                actions={
                    <>
                        <button className="btn btn-secondary btn-sm" onClick={() => setAttendanceModal(true)}>
                            <CalendarCheck size={14} /> Mark Attendance
                        </button>
                        <button className="btn btn-primary btn-sm" onClick={() => setSessionModal(true)}>
                            <CalendarDays size={14} /> Book Session
                        </button>
                    </>
                }
            />

            <div className="td-layout">
                <div className="td-main">
                    <StatGrid cols={4}>
                        <StatCard label="My Clients" value={clientCount} sub={`${ptClients.length} PT members`} />
                        <StatCard label="Today's Sessions" value={todaysSessions.length} trend="On track" trendVariant="success" trendDirection="none" sub={todaysSessions[0] ? `Next: ${fmt12(todaysSessions[0].timeFrom)}` : 'No sessions'} />
                        <StatCard label="Avg Client Rating" value={trainerData?.rating || '—'} trend="Top trainer" trendVariant="success" trendDirection="none" sub={`From ${clientCount} clients`} />
                        <StatCard label="Client Retention" value={`${clientCount > 0 ? Math.round(myClients.filter(m => computeMemberStatus(m.expiryDate, m.status) !== 'expired').length / clientCount * 100) : 0}%`} trend={`${clientCount} total`} trendDirection="none" sub="Gym avg: 80%" />
                    </StatGrid>

                    <Card
                        title="My Client Roster"
                        headerActions={
                            <>
                                <span className="tag tag-success">★ {clientCount} clients</span>
                                <button className="btn btn-ghost btn-sm" onClick={() => navigate('/trainer/clients')}>View All →</button>
                            </>
                        }
                    >
                        <DataTable
                            columns={rosterColumns}
                            data={clientRoster}
                            emptyText="No clients assigned to you yet."
                        />
                    </Card>

                    <div className="grid-2">
                        <Card
                            title="Today's Assignments"
                            headerActions={<span className="tag tag-success">★ AI Suggested</span>}
                        >
                            {myClients.length > 0 ? (
                                <div style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)' }}>
                                    <div>
                                        <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{myClients[0].name} — {myClients[0].goal}</p>
                                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>Assigned by you · {myClients[0].totalWorkouts} workouts done</p>
                                    </div>
                                    <button className="btn btn-primary btn-sm" onClick={() => navigate('/trainer/workout-builder')}>Edit</button>
                                </div>
                            ) : (
                                <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>No assignments today.</p>
                            )}
                        </Card>
                        <Card
                            title="Diet Chart Builder"
                            headerActions={<span className="tag tag-success">★ AI Generated</span>}
                        >
                            {ptClients.length > 0 ? (
                                <div style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)' }}>
                                    <div>
                                        <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{ptClients[0].name} — {ptClients[0].goal} Plan</p>
                                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>2,500 kcal · High Protein</p>
                                    </div>
                                    <button className="btn btn-primary btn-sm" onClick={() => navigate('/trainer/diet-builder')}>Edit</button>
                                </div>
                            ) : (
                                <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>No PT clients for diet charts.</p>
                            )}
                        </Card>
                    </div>
                </div>

                {/* Right Sidebar */}
                <div className="td-right">
                    <Card
                        title="Today's Sessions"
                        headerActions={<button className="btn btn-ghost btn-sm" onClick={() => setSessionModal(true)}>+ Book</button>}
                    >
                        {todaysSessions.length > 0 ? todaysSessions.map(s => (
                            <div key={s.id} className="td-session-card" style={{ borderLeft: `3px solid ${s.status === 'Pending' ? 'var(--warning)' : s.status === 'No-show' ? 'var(--danger)' : 'var(--success)'}` }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--accent)' }}>TODAY · {fmt12(s.timeFrom)} – {fmt12(s.timeTo)}</span>
                                    <span className={`tag ${sessionDisplay(s, today).tag}`} style={{ fontSize: 9 }}>■ {sessionDisplay(s, today).label}</span>
                                </div>
                                <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)', marginTop: 4 }}>{s.clientName}</p>
                                {s.notes && <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{s.notes}</p>}
                                {s.checkIn && (
                                    <p className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 4 }}>
                                        In {s.checkIn}{s.checkOut ? ` · Out ${s.checkOut}` : ''}
                                    </p>
                                )}
                                {s.status === 'Confirmed' && !s.checkIn && (
                                    <div className="td-session-actions">
                                        <button className="btn btn-primary btn-sm" onClick={() => setAttendanceModal('scan')}>Check in</button>
                                        <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => dispatch({ type: 'UPDATE_SESSION_ATTENDANCE', payload: { id: s.id, status: 'No-show' } })}>No-show</button>
                                    </div>
                                )}
                                {s.checkIn && !s.checkOut && (
                                    <div className="td-session-actions">
                                        <button className="btn btn-secondary btn-sm" onClick={() => dispatch({ type: 'UPDATE_SESSION_ATTENDANCE', payload: { id: s.id, checkOut: nowTime() } })}>Check out</button>
                                    </div>
                                )}
                            </div>
                        )) : (
                            <EmptyState
                                variant="plain"
                                compact
                                description="No sessions today."
                                action={<button className="btn btn-primary btn-sm" onClick={() => setSessionModal(true)}>Book Session</button>}
                            />
                        )}
                    </Card>

                    <Card
                        title="My Attendance"
                        headerActions={<button className="btn btn-ghost btn-sm" onClick={() => setAttendanceModal(true)}>Mark</button>}
                    >
                        <div className="td-cal-grid">
                            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="td-cal-label">{d}</span>)}
                            {Array.from({ length: calBlanks }, (_, i) => <span key={`b${i}`} />)}
                            {calDays.map(d => (
                                <div key={d} className={`td-cal-day ${attendedDays.includes(d) ? 'td-cal-attended' : ''}`}>{d}</div>
                            ))}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'var(--space-3)', fontSize: 'var(--text-xs)' }}>
                            {trainerRecord?.clockIn
                                ? <span style={{ color: 'var(--success)' }}>● In: {trainerRecord.clockIn}{trainerRecord.clockOut ? ` · Out: ${trainerRecord.clockOut}` : ''}</span>
                                : <span style={{ color: 'var(--text-muted)' }}>Not clocked in today</span>}
                        </div>
                        <div style={{ marginTop: 6, fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                            Clients today: <span style={{ color: 'var(--success)', fontWeight: 700 }}>{clientsMarkedToday.length}</span> / {ptClients.length}
                        </div>
                    </Card>

                    {pendingSessions.length > 0 && (
                        <Card title={`Session Requests (${pendingSessions.length})`}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                                {pendingSessions.slice(0, 4).map(s => {
                                    // Confirming must not double-book against an already confirmed session
                                    const clash = findSessionClashes(state.sessions, { ...s, excludeId: s.id }, ['Confirmed', 'Completed'])[0]
                                    return (
                                    <div key={s.id} style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--text-xs)' }}>
                                            <strong>{s.clientName}</strong>
                                            <span style={{ color: 'var(--text-muted)' }}>{s.date} · {s.timeFrom}</span>
                                        </div>
                                        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                                            <button className="btn btn-primary btn-sm" disabled={!!clash} style={{ opacity: clash ? 0.4 : 1 }} onClick={() => dispatch({ type: 'CONFIRM_SESSION', payload: s.id })}>Confirm</button>
                                            <button className="btn btn-secondary btn-sm" onClick={() => dispatch({ type: 'CANCEL_SESSION', payload: s.id })}>Decline</button>
                                        </div>
                                        {clash && <span className="ui-form-error">Clashes with {clash.clientName} ({clash.timeFrom}–{clash.timeTo}). Decline it or cancel the other session first.</span>}
                                    </div>
                                    )
                                })}
                            </div>
                        </Card>
                    )}

                    <Card
                        title="Messages"
                        headerActions={<button className="btn btn-ghost btn-sm" onClick={() => navigate('/trainer/messages')}>Open Chat →</button>}
                    >
                        {(() => {
                            const trainerProfileId = trainerData?.profileId || user?.id
                            const recentMsgs = state.messages
                                .filter(m => m.receiverId === trainerProfileId || m.senderId === trainerProfileId || m.receiverId === trainerData?.id || m.senderId === trainerData?.id)
                            const latest = recentMsgs[recentMsgs.length - 1]
                            const senderMember = latest && state.members.find(m => m.profileId === latest.senderId || m.id === latest.senderId)
                            return latest ? (
                                <div style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)', cursor: 'pointer' }} onClick={() => navigate('/trainer/messages')}>
                                    <p style={{ fontSize: 'var(--text-xs)', fontWeight: 700, marginBottom: 2 }}>{senderMember?.name || 'Client'}</p>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>"{latest.content}"</p>
                                </div>
                            ) : (
                                <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>No messages yet.</p>
                            )
                        })()}
                    </Card>
                </div>
            </div>

            <SessionBookingModal
                isOpen={sessionModal}
                onClose={() => setSessionModal(false)}
                ptClients={ptClients}
                onConfirm={handleBookSession}
                sessions={state.sessions}
                trainerId={trainerData?.id}
            />

            <AttendanceModal
                key={attendanceModal === 'scan' ? 'scan' : 'normal'} // fresh scanner per session Check in
                autoScan={attendanceModal === 'scan'}
                isOpen={!!attendanceModal}
                onClose={() => setAttendanceModal(false)}
                trainerRecord={trainerRecord}
                ptClients={ptClients}
                allMembers={state.members}
                onClockIn={handleClockIn}
                onClockOut={handleClockOut}
                onMarkClientAttendance={handleMarkClientAttendance}
                onSessionCheckIn={handleSessionCheckIn}
                clientAttendance={state.clientAttendance || []}
            />
        </PageContainer>
    )
}
