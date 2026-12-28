import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, CalendarCheck } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable, Avatar, EmptyState } from '../../components/ui'
import StatCard from '../../components/StatCard'
import { generateUuid, findCurrentTrainer, computeMemberStatus, todayISO, sessionDisplay, timeToMinutes, formatTime12, rememberSelfCancelled } from '../../utils/helpers'
import { analyzeTrends, mapGoalToEnum } from '../../utils/trendEngine'
import { memberActivity, trainerReport, usesCheckIns } from '../../utils/reports'
import SessionBookingModal from './SessionBookingModal'
import AttendanceModal from './AttendanceModal'
import './TrainerDashboard.css'

function nowTime() {
    return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
}

// Local YYYY-MM-DD for n days before today
function isoDaysAgo(n) {
    const d = new Date()
    d.setDate(d.getDate() - n)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function TrainerDashboard() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const navigate = useNavigate()
    const cancelSession = (id) => {
        rememberSelfCancelled(user?.id || 'trainer', id)
        dispatch({ type: 'CANCEL_SESSION', payload: id })
    }

    const trainerData = findCurrentTrainer(state.trainers, user)
    const myClients = state.members.filter(m => m.trainerId === trainerData?.id)
    const ptClients = myClients.filter(m => m.membershipType === 'pt')
    const clientCount = myClients.length

    const today = todayISO()
    const byStart = (a, b) => a.date.localeCompare(b.date) || (timeToMinutes(a.timeFrom) ?? 0) - (timeToMinutes(b.timeFrom) ?? 0)
    const todaysSessions = (state.sessions || []).filter(
        s => s.trainerId === trainerData?.id && s.date === today && s.status !== 'Cancelled'
    ).sort(byStart)
    const upcomingSessions = (state.sessions || []).filter(
        s => s.trainerId === trainerData?.id && s.date > today && (s.status === 'Confirmed' || s.status === 'Pending')
    ).sort(byStart).slice(0, 4)

    const trainerRecord = (state.trainerAttendance || []).find(
        r => r.trainerId === trainerData?.id && r.date === today
    ) ?? null

    const thisMonthPrefix = today.slice(0, 7)
    const [calYear, calMonth] = today.split('-').map(Number)
    const calBlanks = (new Date(calYear, calMonth - 1, 1).getDay() + 6) % 7 // Monday-first, as in MiniCalendar
    const calDays = Array.from({ length: new Date(calYear, calMonth, 0).getDate() }, (_, i) => i + 1)
    const calToday = Number(today.split('-')[2])
    const attendedDays = (state.trainerAttendance || [])
        .filter(r => r.trainerId === trainerData?.id && r.date.startsWith(thisMonthPrefix))
        .map(r => parseInt(r.date.split('-')[2]))

    const clientsMarkedToday = (state.clientAttendance || []).filter(
        r => r.date === today && ptClients.some(c => c.id === r.memberId)
    )

    const [sessionModal, setSessionModal] = useState(false)
    const [attendanceModal, setAttendanceModal] = useState(false)

    // These resolve once the save has worked or failed, so the popups confirm only what was really saved
    async function handleBookSession(form) {
        if (!trainerData) return false
        return dispatch({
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

    async function handleClockIn() {
        if (!trainerData) return false
        return dispatch({
            type: 'ADD_TRAINER_ATTENDANCE',
            payload: { id: generateUuid(), trainerId: trainerData.id, date: today, clockIn: nowTime(), clockOut: null }
        })
    }

    async function handleClockOut() {
        if (!trainerData) return false
        return dispatch({
            type: 'ADD_TRAINER_ATTENDANCE',
            payload: { ...(trainerRecord || {}), trainerId: trainerData.id, date: today, clockOut: nowTime() }
        })
    }

    async function handleMarkClientAttendance(member) {
        if (!trainerData) return { blocked: 'error' }
        const existing = (state.clientAttendance || []).find(
            r => r.memberId === member.id && r.date === today
        )
        if (existing) return { blocked: 'already', time: existing.time }
        if (computeMemberStatus(member.expiryDate, member.status) === 'expired') return { blocked: 'expired' }
        const ok = await dispatch({
            type: 'ADD_CLIENT_ATTENDANCE',
            payload: {
                id: generateUuid(), memberId: member.id, memberName: member.name,
                date: today, time: nowTime(), markedBy: trainerData.id,
            }
        })
        return ok ? {} : { blocked: 'error' }
    }

    // One check-in for a PT session: marks the session Attended and records the client's gym attendance
    async function handleSessionCheckIn(sessionId) {
        const session = (state.sessions || []).find(s => s.id === sessionId)
        if (!session || session.trainerId !== trainerData?.id) return { blocked: 'notMine' }
        const name = session.clientName
        if (session.date !== today) return { blocked: 'notToday', name, date: session.date }
        if (session.checkIn) return { blocked: 'already', name, time: session.checkIn }
        if (session.status !== 'Confirmed') return { blocked: 'notConfirmed', name, status: session.status }
        const member = state.members.find(m => m.id === session.memberId)
        if (member) {
            const gym = await handleMarkClientAttendance(member)
            if (gym.blocked === 'expired') return { blocked: 'expired', name, expiryDate: member.expiryDate }
            if (gym.blocked === 'error') return { blocked: 'error', name }
        }
        const ok = await dispatch({ type: 'UPDATE_SESSION_ATTENDANCE', payload: { id: session.id, status: 'Completed', checkIn: nowTime() } })
        return ok ? { name } : { blocked: 'error', name }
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
        // Real gym check-ins: days visited in the last 30 days; no check-ins ever -> "—"
        const visitDates = new Set((state.clientAttendance || []).filter(r => r.memberId === m.id).map(r => r.date))
        const hasVisits = visitDates.size > 0
        const daysVisited = [...visitDates].filter(d => d >= isoDaysAgo(29) && d <= today).length
        const attendanceRate = hasVisits ? Math.round(daysVisited / 30 * 100) : null
        // At Risk = no visit for 10+ days, as in the owner's reports
        const status = !hasVisits ? '—' : [...visitDates].some(d => d >= isoDaysAgo(9) && d <= today) ? 'Active' : 'At Risk'
        const statusColor = status === 'At Risk' ? 'var(--danger)' : status === 'Active' ? 'var(--success)' : 'var(--text-muted)'
        const colors = ['#3B82F6', '#8B5CF6', '#EC4899', '#22C55E', '#EF4444', '#F59E0B']
        // Needs attention: missing a workout or diet plan, or no progress log in the last 14 days
        const noPlan = !state.workouts.some(x => x.memberId === m.id) || !state.diets.some(x => x.memberId === m.id)
        const noRecentLog = !logs.some(l => l.date && l.date >= isoDaysAgo(13))
        return {
            id: m.id || idx,
            name: m.name,
            isPt: m.membershipType === 'pt',
            sub: `${m.goal} · ${m.totalWorkouts} workouts`,
            goal: m.goal,
            attendance: attendanceRate,
            daysVisited,
            progress: progressValue,
            progressColor,
            status,
            statusColor,
            color: colors[idx % colors.length],
            hasTrend: hasWeight,
            onTrack: hasWeight && w.sentiment === 'POSITIVE',
            noPlan,
            noRecentLog,
        }
    })

    const atRiskCount = clientRoster.filter(c => c.status === 'At Risk').length
    const completedToday = todaysSessions.filter(s => s.status === 'Completed').length
    const trackable = clientRoster.filter(c => c.hasTrend).length
    const onTrackCount = clientRoster.filter(c => c.onTrack).length
    const noPlanCount = clientRoster.filter(c => c.noPlan).length
    const noLogCount = clientRoster.filter(c => c.noRecentLog).length
    const attentionCount = clientRoster.filter(c => c.noPlan || c.noRecentLog).length

    // Empty until check-ins are recorded: otherwise every client would look away
    const awayClients = memberActivity(usesCheckIns(state.clientAttendance || []) ? myClients : [], state.clientAttendance || []).filter(m => m.daysAway >= 8).sort((a, b) => b.daysAway - a.daysAway)
    const report = trainerReport(trainerData || {}, { members: state.members, sessions: state.sessions || [] })

    const rosterColumns = [
        {
            key: 'client',
            label: 'Member',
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
            render: c => c.attendance == null ? <span style={{ color: 'var(--text-muted)' }}>—</span> : (
                <div style={{ minWidth: 80 }}>
                    <div className="td-progress-bar">
                        <div style={{ width: `${c.attendance}%`, background: c.attendance > 60 ? 'var(--success)' : 'var(--danger)' }} />
                    </div>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{c.daysVisited}/30 days</span>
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
                c.status === '—' ? <span style={{ color: 'var(--text-muted)' }}>—</span> : <span className="tag" style={{ background: `${c.statusColor}22`, color: c.statusColor }}>{c.status}</span>
            ),
        },
        {
            key: 'action',
            label: '',
            align: 'right',
            render: c => (
                <button className="btn btn-secondary btn-sm" onClick={() => navigate('/trainer/members')}>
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

            <StatGrid cols={4}>
                <StatCard label="My Members" value={clientCount} sub={`${ptClients.length} PT members`} trend={atRiskCount ? `${atRiskCount} at risk (no visit in 10 days)` : 'No members at risk'} trendDirection="none" trendVariant={atRiskCount ? 'danger' : 'success'} />
                <StatCard label="Today's Sessions" value={todaysSessions.length} sub={todaysSessions[0] ? `Next: ${formatTime12(todaysSessions[0].timeFrom)}` : 'No sessions'} trend={`${completedToday} of ${todaysSessions.length} completed`} trendDirection="none" trendVariant="info" />
                <StatCard label="Members On Track" value={`${onTrackCount}/${trackable}`} trend={trackable ? `${Math.round(onTrackCount / trackable * 100)}% progressing` : 'No trends yet'} trendDirection="none" trendVariant={trackable ? 'success' : 'info'} sub={`${clientCount - trackable} without 2+ progress logs`} />
                <StatCard label="Needs Attention" value={attentionCount} trend={attentionCount ? `${attentionCount} member${attentionCount === 1 ? '' : 's'} to follow up` : 'All members covered'} trendDirection="none" trendVariant={attentionCount ? 'danger' : 'success'} sub={`${noPlanCount} no plan · ${noLogCount} no log in 14d`} />
            </StatGrid>

            <div className="dash-row">
                <Card
                    className="fill-height"
                    title="Today's Sessions"
                    headerActions={<button className="btn btn-ghost btn-sm" onClick={() => setSessionModal(true)}>+ Book</button>}
                >
                    <div className="scroll-area">
                        {todaysSessions.length > 0 ? (
                            <div className="td-session-list">
                                {todaysSessions.map(s => {
                                    const disp = sessionDisplay(s, today)
                                    return (
                                        <div key={s.id} className="td-session-row" style={{ borderLeftColor: s.status === 'Pending' ? 'var(--warning)' : s.status === 'No-show' ? 'var(--danger)' : 'var(--success)' }}>
                                            <div className="td-session-time">
                                                <span className="font-mono">{formatTime12(s.timeFrom)}</span>
                                                {s.timeTo && <span className="font-mono td-session-time-to">to {formatTime12(s.timeTo)}</span>}
                                            </div>
                                            <div className="td-session-who">
                                                <Avatar name={s.clientName} size="sm" />
                                                <div style={{ minWidth: 0 }}>
                                                    <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{s.clientName}</p>
                                                    <p className="td-session-meta">
                                                        {s.checkIn
                                                            ? <span className="font-mono">In {s.checkIn}{s.checkOut ? ` · Out ${s.checkOut}` : ''}</span>
                                                            : s.notes || 'PT session'}
                                                    </p>
                                                </div>
                                            </div>
                                            <span className={`tag ${disp.tag}`} style={{ fontSize: 9, flexShrink: 0 }}>{disp.label}</span>
                                            {(s.status === 'Confirmed' || s.status === 'Pending') && !s.checkIn && (
                                                <div className="td-session-actions">
                                                    {s.status === 'Confirmed' && <>
                                                        <button className="btn btn-primary btn-sm" onClick={() => setAttendanceModal('scan')}>Check in</button>
                                                        <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => dispatch({ type: 'UPDATE_SESSION_ATTENDANCE', payload: { id: s.id, status: 'No-show' } })}>No-show</button>
                                                    </>}
                                                    <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => cancelSession(s.id)}>Cancel</button>
                                                </div>
                                            )}
                                            {s.checkIn && !s.checkOut && (
                                                <div className="td-session-actions">
                                                    <button className="btn btn-secondary btn-sm" onClick={() => dispatch({ type: 'UPDATE_SESSION_ATTENDANCE', payload: { id: s.id, checkOut: nowTime() } })}>Check out</button>
                                                </div>
                                            )}
                                        </div>
                                    )
                                })}
                            </div>
                        ) : (
                            <EmptyState
                                variant="dashed"
                                compact
                                description="No sessions today."
                                action={<button className="btn btn-primary btn-sm" onClick={() => setSessionModal(true)}>Book Session</button>}
                            />
                        )}

                        <p className="td-section-label">Upcoming</p>
                        {upcomingSessions.length > 0 ? (
                            <div className="td-session-list">
                                {upcomingSessions.map(s => {
                                    const disp = sessionDisplay(s, today)
                                    return (
                                        <div key={s.id} className="td-upcoming-row">
                                            <span className="font-mono td-upcoming-date">
                                                {new Date(`${s.date}T00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                                            </span>
                                            <span className="font-mono td-upcoming-time">{formatTime12(s.timeFrom)}</span>
                                            <span style={{ flex: 1, minWidth: 0, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.clientName}</span>
                                            <span className={`tag ${disp.tag}`} style={{ fontSize: 9 }}>{disp.label}</span>
                                            <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => cancelSession(s.id)}>Cancel</button>
                                        </div>
                                    )
                                })}
                            </div>
                        ) : (
                            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>No upcoming sessions booked.</p>
                        )}
                    </div>
                </Card>

                <Card
                    title="My Attendance"
                    subtitle={new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
                    style={{ display: 'flex', flexDirection: 'column' }}
                    headerActions={<button className="btn btn-ghost btn-sm" onClick={() => setAttendanceModal(true)}>Mark</button>}
                >
                    <div className="td-cal-grid">
                        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="td-cal-label">{d}</span>)}
                        {Array.from({ length: calBlanks }, (_, i) => <span key={`b${i}`} />)}
                        {calDays.map(d => (
                            <div key={d} className={`td-cal-day ${attendedDays.includes(d) ? 'td-cal-attended' : ''} ${d === calToday ? 'td-cal-today' : ''}`}>{d}</div>
                        ))}
                    </div>
                    <div className="td-cal-stats">
                        <div>
                            <span>Present</span>
                            <strong className="font-mono">{new Set(attendedDays).size}<small> days</small></strong>
                        </div>
                        <div>
                            <span>Today</span>
                            <strong className="font-mono" style={{ color: trainerRecord?.clockIn ? 'var(--success)' : 'var(--text-muted)' }}>
                                {trainerRecord?.clockIn ? (trainerRecord.clockOut ? 'Out' : 'In') : 'Not in'}
                            </strong>
                        </div>
                        <div>
                            <span>Members</span>
                            <strong className="font-mono">{clientsMarkedToday.length}<small> / {ptClients.length}</small></strong>
                        </div>
                    </div>
                    {trainerRecord?.clockIn && (
                        <p className="font-mono" style={{ marginTop: 'var(--space-2)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                            In {trainerRecord.clockIn}{trainerRecord.clockOut ? ` · Out ${trainerRecord.clockOut}` : ''}
                        </p>
                    )}
                </Card>
            </div>

            {/* No money figures here: trainers see only their own retention and sessions */}
            <StatGrid cols={4}>
                <StatCard label="My Retention" value={report.retention == null ? '—' : `${report.retention}%`} sub="Clients with an active membership" />
                <StatCard label="Sessions Completed" value={report.completed} sub={`of ${report.booked} booked, last 30 days`} />
                <StatCard label="Sessions Cancelled" value={report.cancelled} sub="Last 30 days" />
                <StatCard label="No-Shows" value={report.noShow} sub="Last 30 days" />
            </StatGrid>

            {awayClients.length > 0 && (
                <Card title="Not Seen Lately" subtitle="Active clients with no visit for 8 days or more">
                    <DataTable
                        maxHeight={320}
                        data={awayClients}
                        columns={[
                            { key: 'name', label: 'Member' },
                            { key: 'daysAway', label: 'Last visit', render: m => (m.lastVisit ? `${m.daysAway} days ago` : `Never, added ${m.daysAway} days ago`) },
                            {
                                key: 'message', label: '', align: 'right',
                                render: m => (
                                    <button
                                        type="button"
                                        className="btn btn-primary btn-sm"
                                        onClick={() => navigate(`/trainer/messages?memberId=${m.id}`, { state: { draft: `Hi ${m.name.split(' ')[0]}, we've missed you at the gym! Is everything okay? Tell me a day that suits you and we'll plan an easy session to get you going again.` } })}
                                    >
                                        Message
                                    </button>
                                ),
                            },
                        ]}
                    />
                </Card>
            )}

            <Card
                title="My Member Roster"
                headerActions={
                    <>
                        <span className="tag tag-success">★ {clientCount} members</span>
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/trainer/members')}>View All →</button>
                    </>
                }
            >
                <DataTable
                    columns={rosterColumns}
                    data={clientRoster}
                    emptyText="No members assigned to you yet."
                />
            </Card>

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
