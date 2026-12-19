import { useState, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable, FormActions, Avatar, Select } from '../../components/ui'
import StatCard from '../../components/StatCard'
import Modal from '../../components/Modal'
import { CalendarDays, Clock, CheckCircle2, XCircle } from 'lucide-react'
import { todayISO, sessionDisplay } from '../../utils/helpers'

// Past dates are closed: same rule as the member's PT Sessions page (sessionDisplay)
const isOpen = (s, status, today) => s.status === status && sessionDisplay(s, today).group === 'upcoming'

export default function Schedule() {
    const { state, dispatch } = useApp()
    const [searchParams, setSearchParams] = useSearchParams()
    const search = searchParams.get('q') || ''
    const setSearch = (val) => setSearchParams(val ? { q: val } : {}, { replace: true })
    const [dateFilter, setDateFilter] = useState('All')
    const [selectedSession, setSelectedSession] = useState(null)

    const todayDate = todayISO()
    const allSessions = useMemo(() => state.sessions || [], [state.sessions])

    const todaySessions = allSessions.filter(s => s.date === todayDate)
    const upcomingSessions = allSessions.filter(s => isOpen(s, 'Confirmed', todayDate))
    const pendingSessions = allSessions.filter(s => isOpen(s, 'Pending', todayDate))

    const filteredSessions = useMemo(() => {
        const q = search.trim().toLowerCase()
        return allSessions.filter(s => {
            if (dateFilter === 'Today' && s.date !== todayDate) return false
            if (dateFilter === 'Upcoming' && !isOpen(s, 'Confirmed', todayDate)) return false
            if (dateFilter === 'Pending' && !isOpen(s, 'Pending', todayDate)) return false
            if (q) {
                const trainer = state.trainers.find(t => t.id === s.trainerId)
                const match =
                    s.clientName?.toLowerCase().includes(q) ||
                    trainer?.name?.toLowerCase().includes(q) ||
                    s.notes?.toLowerCase().includes(q) ||
                    s.date?.toLowerCase().includes(q)
                if (!match) return false
            }
            return true
        }).sort((a, b) => new Date(a.date) - new Date(b.date))
    }, [allSessions, dateFilter, todayDate, search, state.trainers])

    const handleConfirm = (id) => {
        dispatch({ type: 'CONFIRM_SESSION', payload: id })
        setSelectedSession(prev => prev && prev.id === id ? { ...prev, status: 'Confirmed' } : prev)
    }

    const handleCancel = (id) => {
        dispatch({ type: 'CANCEL_SESSION', payload: id })
        setSelectedSession(prev => prev && prev.id === id ? { ...prev, status: 'Cancelled' } : prev)
    }

    const selectedTrainer = selectedSession
        ? state.trainers.find(t => t.id === selectedSession.trainerId)
        : null

    const columns = [
        {
            key: 'clientName',
            label: 'Client',
            render: s => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', fontWeight: 600 }}>
                    <Avatar name={s.clientName} size="sm" shape="rounded" />
                    {s.clientName}
                </div>
            ),
        },
        {
            key: 'trainer',
            label: 'Trainer',
            render: s => {
                const trainer = state.trainers.find(t => t.id === s.trainerId)
                return <span style={{ color: 'var(--text-muted)' }}>{trainer?.name || 'Assigned Trainer'}</span>
            },
        },
        {
            key: 'date',
            label: 'Date & Time',
            render: s => (
                <span className="font-mono">
                    {s.date} <span style={{ color: 'var(--text-muted)' }}>{s.timeFrom}</span>
                </span>
            ),
        },
        {
            key: 'notes',
            label: 'Notes',
            render: s => <span style={{ color: 'var(--text-muted)' }}>{s.notes || '-'}</span>,
        },
        {
            key: 'status',
            label: 'Status',
            render: s => {
                const d = sessionDisplay(s, todayDate)
                return <span className={`tag ${d.tag}`}>{d.label}</span>
            },
        },
        {
            key: 'action',
            label: 'Action',
            align: 'right',
            render: s => (
                <button className="btn btn-secondary btn-sm" onClick={() => setSelectedSession(s)}>
                    Details
                </button>
            ),
        },
    ]

    return (
        <PageContainer>
            <PageHeader
                title="PT"
                accentTitle="Schedule"
                subtitle="Track Personal Training sessions and trainer utilization"
                actions={
                    <>
                        <input
                            className="input input-sm"
                            style={{ width: 200 }}
                            placeholder="Search client or trainer..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />
                        <Select size="sm" style={{ width: 150 }} value={dateFilter} onChange={e => setDateFilter(e.target.value)}>
                            <option>All</option>
                            <option>Today</option>
                            <option>Upcoming</option>
                            <option>Pending</option>
                        </Select>
                    </>
                }
            />

            <StatGrid cols={3}>
                <StatCard
                    label="Today's Sessions"
                    value={todaySessions.length}
                    trend="Scheduled today"
                    trendDirection="none"
                    trendVariant="info"
                />
                <StatCard
                    label="Upcoming (Confirmed)"
                    value={upcomingSessions.length}
                    trend="Active bookings"
                    trendDirection="none"
                    trendVariant="success"
                />
                <StatCard
                    label="Pending Requests"
                    value={pendingSessions.length}
                    trend="Requires action"
                    trendDirection="none"
                    trendVariant="warning"
                />
            </StatGrid>

            <Card title="Session Roster">
                <DataTable
                    className="ui-table--stack"
                    columns={columns}
                    data={filteredSessions}
                    emptyText="No sessions found for this filter."
                />
            </Card>

            {selectedSession && (
                <Modal isOpen={!!selectedSession} onClose={() => setSelectedSession(null)} title="Session Details">
                    <div className="ui-form">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div>
                                <h3 style={{ fontWeight: 700, fontSize: 'var(--text-lg)', marginBottom: 2 }}>{selectedSession.clientName}</h3>
                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                                    Trainer: {selectedTrainer?.name || 'Assigned Trainer'}
                                </p>
                            </div>
                            <span className={`tag ${sessionDisplay(selectedSession, todayDate).tag}`}>
                                {sessionDisplay(selectedSession, todayDate).label}
                            </span>
                        </div>

                        <div style={{ display: 'flex', gap: 'var(--space-4)', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)', background: 'var(--bg-input)', padding: 'var(--space-3)', borderRadius: 'var(--radius-md)' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><CalendarDays size={14} color="var(--accent)" /> {selectedSession.date}</span>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Clock size={14} color="var(--accent)" /> {selectedSession.timeFrom} - {selectedSession.timeTo || ''}</span>
                        </div>

                        <div>
                            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>Notes</p>
                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{selectedSession.notes || 'No notes provided.'}</p>
                        </div>

                        <FormActions>
                            {selectedSession.status !== 'Cancelled' && (
                                <button className="btn btn-danger-outline btn-sm" onClick={() => handleCancel(selectedSession.id)}>
                                    <XCircle size={14} /> Cancel Session
                                </button>
                            )}
                            {isOpen(selectedSession, 'Pending', todayDate) && (
                                <button className="btn btn-primary btn-sm" onClick={() => handleConfirm(selectedSession.id)}>
                                    <CheckCircle2 size={14} /> Confirm Session
                                </button>
                            )}
                            <button className="btn btn-ghost btn-sm" onClick={() => setSelectedSession(null)}>Close</button>
                        </FormActions>
                    </div>
                </Modal>
            )}
        </PageContainer>
    )
}
