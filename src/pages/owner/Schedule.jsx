import { useState, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import StatCard from '../../components/StatCard'
import Modal from '../../components/Modal'
import { CalendarDays, Clock, CheckCircle2, XCircle, Search } from 'lucide-react'
import { getInitials } from '../../utils/helpers'

export default function Schedule() {
    const { state, dispatch } = useApp()
    const [searchParams, setSearchParams] = useSearchParams()
    const search = searchParams.get('q') || ''
    const setSearch = (val) => setSearchParams(val ? { q: val } : {}, { replace: true })
    const [dateFilter, setDateFilter] = useState('All')
    const [selectedSession, setSelectedSession] = useState(null)

    const todayISO = new Date().toISOString().split('T')[0]
    const allSessions = useMemo(() => state.sessions || [], [state.sessions])

    const todaySessions = allSessions.filter(s => s.date === todayISO)
    const upcomingSessions = allSessions.filter(s => s.status === 'Confirmed')
    const pendingSessions = allSessions.filter(s => s.status === 'Pending')

    const filteredSessions = useMemo(() => {
        const q = search.trim().toLowerCase()
        return allSessions.filter(s => {
            if (dateFilter === 'Today' && s.date !== todayISO) return false
            if (dateFilter === 'Upcoming' && s.status !== 'Confirmed') return false
            if (dateFilter === 'Pending' && s.status !== 'Pending') return false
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
    }, [allSessions, dateFilter, todayISO, search, state.trainers])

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

    return (
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            <div className="page-header">
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>PT</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>SCHEDULE</span>
                    </h1>
                    <p className="od-sub">Track Personal Training sessions and trainer utilization</p>
                </div>
                <div className="page-header-actions" style={{ flexWrap: 'wrap' }}>
                    <div style={{ position: 'relative' }}>
                        <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                        <input
                            className="input input-sm"
                            style={{ paddingLeft: 30, width: 200 }}
                            placeholder="Search client or trainer..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />
                    </div>
                    <select className="input input-sm" value={dateFilter} onChange={e => setDateFilter(e.target.value)}>
                        <option>All</option>
                        <option>Today</option>
                        <option>Upcoming</option>
                        <option>Pending</option>
                    </select>
                </div>
            </div>

            <div className="grid-stats">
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
            </div>

            <div className="card-flat">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
                    <h3 style={{ fontWeight: 700 }}>Session Roster</h3>
                </div>

                <div style={{ overflowX: 'auto' }}>
                    <table className="rev-table" style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 12 }}>
                                <th style={{ padding: '12px 0' }}>Client</th>
                                <th>Trainer</th>
                                <th>Date & Time</th>
                                <th>Notes</th>
                                <th>Status</th>
                                <th>Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredSessions.map(s => {
                                const trainer = state.trainers.find(t => t.id === s.trainerId)
                                return (
                                    <tr key={s.id} style={{ borderBottom: '1px solid var(--border)', fontSize: 14 }}>
                                        <td style={{ padding: '16px 0', fontWeight: 600 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                <div style={{ width: 28, height: 28, borderRadius: 6, background: 'var(--bg-input)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800 }}>
                                                    {getInitials(s.clientName)}
                                                </div>
                                                {s.clientName}
                                            </div>
                                        </td>
                                        <td style={{ color: 'var(--text-muted)' }}>{trainer?.name || 'Assigned Trainer'}</td>
                                        <td style={{ fontFamily: 'var(--font-mono)' }}>{s.date} <span style={{ color: 'var(--text-muted)' }}>{s.timeFrom}</span></td>
                                        <td style={{ color: 'var(--text-muted)' }}>{s.notes || '-'}</td>
                                        <td>
                                            <span className={`tag tag-${s.status === 'Confirmed' ? 'success' : s.status === 'Pending' ? 'warning' : 'danger'}`}>
                                                {s.status}
                                            </span>
                                        </td>
                                        <td>
                                            <button className="btn btn-secondary btn-sm" style={{ fontSize: 11 }} onClick={() => setSelectedSession(s)}>
                                                Details
                                            </button>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                    {filteredSessions.length === 0 && (
                        <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>No sessions found for this filter.</div>
                    )}
                </div>
            </div>

            {selectedSession && (
                <Modal isOpen={!!selectedSession} onClose={() => setSelectedSession(null)} title="Session Details">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div>
                                <h3 style={{ fontWeight: 700, fontSize: 'var(--text-lg)' }}>{selectedSession.clientName}</h3>
                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                                    Trainer: {selectedTrainer?.name || 'Assigned Trainer'}
                                </p>
                            </div>
                            <span className={`tag tag-${selectedSession.status === 'Confirmed' ? 'success' : selectedSession.status === 'Pending' ? 'warning' : 'danger'}`}>
                                {selectedSession.status}
                            </span>
                        </div>

                        <div style={{ display: 'flex', gap: 16, fontSize: 13, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)', background: 'var(--bg-input)', padding: 12, borderRadius: 'var(--radius-md)' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><CalendarDays size={14} color="var(--accent)" /> {selectedSession.date}</span>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Clock size={14} color="var(--accent)" /> {selectedSession.timeFrom} - {selectedSession.timeTo || ''}</span>
                        </div>

                        <div>
                            <p style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>Notes</p>
                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{selectedSession.notes || 'No notes provided.'}</p>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                            {selectedSession.status !== 'Cancelled' && (
                                <button className="btn btn-secondary btn-sm" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={() => handleCancel(selectedSession.id)}>
                                    <XCircle size={14} /> Cancel Session
                                </button>
                            )}
                            {selectedSession.status === 'Pending' && (
                                <button className="btn btn-primary btn-sm" onClick={() => handleConfirm(selectedSession.id)}>
                                    <CheckCircle2 size={14} /> Confirm Session
                                </button>
                            )}
                            <button className="btn btn-ghost btn-sm" onClick={() => setSelectedSession(null)}>Close</button>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    )
}
