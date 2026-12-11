import { useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import QRCode from '../../components/QRCode'
import { findCurrentMember, computeMemberStatus } from '../../utils/helpers'

export default function Attendance() {
    const { state } = useApp()
    const { user } = useAuth()
    const memberData = findCurrentMember(state.members, user)
    const memberId = memberData?.id || user?.id || 'member-1'
    const memberStatus = computeMemberStatus(memberData?.expiryDate, memberData?.status)

    const myRecords = useMemo(() => {
        return (state.clientAttendance || [])
            .filter(r => r.memberId === memberId)
            .sort((a, b) => new Date(b.date) - new Date(a.date))
    }, [state.clientAttendance, memberId])

    return (
        <div className="animate-fade-in-up">
            <div className="page-header">
                <h1>Attendance</h1>
                <p>Your gym check-in QR pass and attendance history</p>
            </div>

            <div className="grid-2" style={{ alignItems: 'start' }}>
                {/* QR Code */}
                <div className="card-flat" style={{ textAlign: 'center', padding: 'var(--space-8)' }}>
                    <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-6)' }}>Your Check-in QR</h3>

                    <div style={{ width: 192, height: 192, margin: '0 auto var(--space-6)', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <QRCode value={memberId} size={176} />
                        <div style={{ position: 'absolute', inset: 0, borderRadius: 16, boxShadow: '0 0 30px rgba(245,158,11,0.25)', pointerEvents: 'none' }} />
                    </div>

                    <p style={{ fontWeight: 700, marginBottom: 'var(--space-2)' }}>{memberData?.name || user?.name}</p>
                    <p className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginBottom: 'var(--space-4)' }}>
                        ID: {memberId}
                    </p>
                    <span className={`tag ${memberStatus === 'active' ? 'tag-success' : memberStatus === 'expiring' ? 'tag-warning' : 'tag-danger'}`}>
                        {memberStatus === 'active' ? '✓ Active Member' : memberStatus === 'expiring' ? '⚠ Expiring Soon' : '✕ Membership Expired'}
                    </span>
                </div>

                {/* Attendance History */}
                <div className="card-flat">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-5)' }}>
                        <h3 style={{ fontWeight: 700 }}>Recent Check-ins</h3>
                        <span className="tag tag-info">{myRecords.length} logged</span>
                    </div>

                    {myRecords.length === 0 ? (
                        <div style={{ padding: 'var(--space-10)', textAlign: 'center', color: 'var(--text-muted)' }}>
                            No check-ins recorded yet. Show your QR code to a trainer at the desk.
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                            {myRecords.map((entry, i) => {
                                const d = entry.date.split('-')[2]
                                const dateObj = new Date(entry.date)
                                const dayName = dateObj.toLocaleDateString('en-IN', { weekday: 'short' })
                                const trainer = state.trainers.find(t => t.id === entry.markedBy)
                                return (
                                    <div key={entry.id || i} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)', padding: 'var(--space-3) var(--space-4)', background: i === 0 ? 'var(--success-bg)' : 'var(--bg-input)', border: `1px solid ${i === 0 ? 'var(--success)' : 'var(--border)'}`, borderRadius: 'var(--radius-lg)' }}>
                                        <div style={{ textAlign: 'center', minWidth: 44 }}>
                                            <div style={{ fontSize: 'var(--text-xl)', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{d}</div>
                                            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{dayName}</div>
                                        </div>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>Checked in at {entry.time}</div>
                                            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                                                Verified by {trainer?.name || 'Gym Staff'}
                                            </div>
                                        </div>
                                        {i === 0 && <span className="tag tag-success">Latest</span>}
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
