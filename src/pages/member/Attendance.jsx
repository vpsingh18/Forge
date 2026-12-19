import { useMemo, useState, useEffect } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import QRCode from '../../components/QRCode'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState } from '../../components/ui'
import { findCurrentMember, computeMemberStatus, checkInWindow, checkInKey, checkInCode } from '../../utils/helpers'

export default function Attendance() {
    const { state } = useApp()
    const { user } = useAuth()
    const memberData = findCurrentMember(state.members, user)
    const memberId = memberData?.id || user?.id || 'member-1'
    const memberStatus = computeMemberStatus(memberData?.expiryDate, memberData?.status)
    // Rotating, signed check-in QR: changes every window so a screenshot soon stops working
    const [qrWindow, setQrWindow] = useState(checkInWindow)
    const [qrValue, setQrValue] = useState('')
    const qrKey = checkInKey(memberData, memberId)
    useEffect(() => {
        const t = setInterval(() => setQrWindow(checkInWindow()), 1000)
        return () => clearInterval(t)
    }, [])
    useEffect(() => {
        if (!qrKey) return
        let live = true
        checkInCode(qrKey, memberId, qrWindow).then(v => { if (live) setQrValue(v) })
        return () => { live = false }
    }, [qrKey, memberId, qrWindow])

    const myRecords = useMemo(() => {
        return (state.clientAttendance || [])
            .filter(r => r.memberId === memberId)
            .sort((a, b) => new Date(b.date) - new Date(a.date))
    }, [state.clientAttendance, memberId])

    return (
        <PageContainer>
            <PageHeader
                title="Gym"
                accentTitle="Attendance"
                subtitle="Your gym check-in QR pass and attendance history"
            />

            <div className="grid-2">
                <Card title="Your Check-in QR" style={{ textAlign: 'center' }}>

                    <div style={{ width: 192, height: 192, margin: '0 auto var(--space-6)', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {qrKey && qrValue
                            ? <QRCode value={qrValue} size={176} />
                            : <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>Check-in QR unavailable. Reload the page or ask the front desk.</p>}
                        <div style={{ position: 'absolute', inset: 0, borderRadius: 16, boxShadow: '0 0 30px rgba(245,158,11,0.25)', pointerEvents: 'none' }} />
                    </div>

                    <p style={{ fontWeight: 700, marginBottom: 'var(--space-4)' }}>{memberData?.name || user?.name}</p>
                    {memberData?.expiryDate && (
                        <span className={`tag ${memberStatus === 'active' ? 'tag-success' : memberStatus === 'expiring' ? 'tag-warning' : 'tag-danger'}`}>
                            {memberStatus === 'active' ? '✓ Active Member' : memberStatus === 'expiring' ? '⚠ Expiring Soon' : '✕ Membership Expired'}
                        </span>
                    )}
                </Card>

                <Card
                    className="fill-height"
                    title="Recent Check-ins"
                    headerActions={<span className="tag tag-info">{myRecords.length} logged</span>}
                >
                    {myRecords.length === 0 ? (
                        <EmptyState
                            variant="plain"
                            compact
                            description="No check-ins recorded yet. Show your QR code to a trainer at the desk."
                        />
                    ) : (
                        <div className="scroll-area" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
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
                </Card>
            </div>
        </PageContainer>
    )
}
