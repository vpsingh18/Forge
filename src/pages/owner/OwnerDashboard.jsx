import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import StatCard from '../../components/StatCard'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { formatCurrency, formatDate, daysUntil, getInitials, generateUuid, computeMemberStatus, resolveMemberPlan, getMemberPendingAmount, EXPIRING_WINDOW_DAYS, retentionPct, buildPaymentHistory, downloadRevenueCsv, getTimeframeRange, computeCheckInHeatmap, toISODate, HEATMAP_DAYS, HEATMAP_HOURS } from '../../utils/helpers'
import './OwnerDashboard.css'

const TooltipStyle = { backgroundColor: '#1A1A1A', border: '1px solid #2A2A2A', borderRadius: '8px', color: '#F5F5F5' }

export default function OwnerDashboard() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const navigate = useNavigate()
    const { analytics } = state

    const [quickAudience, setQuickAudience] = useState('all')
    const [quickMessage, setQuickMessage] = useState('')
    const [quickSent, setQuickSent] = useState(false)

    // ── Computed KPIs from state ──
    const totalMembers = state.members.length
    const expiringMembersList = state.members.filter(m => m.expiryDate && daysUntil(m.expiryDate) >= 0 && daysUntil(m.expiryDate) <= EXPIRING_WINDOW_DAYS)
    const overdueMembersList = state.members.filter(m => m.expiryDate && daysUntil(m.expiryDate) < 0 && daysUntil(m.expiryDate) >= -30)

    const activeMembers = state.members.filter(m => computeMemberStatus(m.expiryDate, m.status) === 'active').length
    const expiringMembers = expiringMembersList.length
    const expiredMembers = overdueMembersList.length
    const totalRevenue = state.payments.reduce((sum, p) => sum + (p.amount || 0), 0)
    const pendingAmounts = state.members.map(m => getMemberPendingAmount(m, state.payments, state.settings))
    const totalPending = pendingAmounts.reduce((sum, a) => sum + a, 0)
    const pendingMembers = pendingAmounts.filter(a => a > 0).length
    const expiringRevenue = expiringMembersList.reduce((sum, m) => sum + (m.amountPaid || 0), 0)
    const ptMembers = state.members.filter(m => m.membershipType === 'pt').length
    const trainerCount = state.trainers.length

    // Slot utilization this week: avg check-ins per used slot vs the busiest slot (no capacity is stored)
    const checkIns = state.clientAttendance || []
    const [weekStart, weekEnd] = getTimeframeRange('This Week')
    const slotGrid = computeCheckInHeatmap(checkIns, weekStart, weekEnd)
    const usedSlots = slotGrid.flat().filter(c => c > 0)
    const slotPeak = usedSlots.length ? Math.max(...usedSlots) : 0
    const slotUtilization = slotPeak ? Math.round(usedSlots.reduce((s, c) => s + c, 0) / usedSlots.length / slotPeak * 100) : 0
    const peakDay = slotGrid.findIndex(row => row.includes(slotPeak))
    const slotPeakLabel = slotPeak ? `${HEATMAP_DAYS[peakDay]} ${HEATMAP_HOURS[slotGrid[peakDay].indexOf(slotPeak)]}` : ''
    // Week-over-week check-ins, comparing the same number of days into each week
    const sameDayLastWeek = new Date(); sameDayLastWeek.setDate(sameDayLastWeek.getDate() - 7)
    const [lastWeekStart] = getTimeframeRange('Last Week')
    const countBetween = (start, end) => checkIns.filter(r => r.date && r.date >= start && r.date <= end).length
    const thisWeekCheckIns = countBetween(weekStart, weekEnd)
    const lastWeekCheckIns = countBetween(lastWeekStart, toISODate(sameDayLastWeek))
    const slotTrendPct = lastWeekCheckIns ? Math.round((thisWeekCheckIns - lastWeekCheckIns) / lastWeekCheckIns * 100) : null

    // Renewals due (expiring members with their details)
    const renewalsList = [...expiringMembersList, ...overdueMembersList]
        .sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate))
        .slice(0, 5)
        .map(m => {
            const plan = resolveMemberPlan(m, state.settings)
            return {
                name: `${m.name.split(' ')[0]} ${m.name.split(' ').pop()[0]}.`,
                plan: plan?.name || (m.membershipType === 'pt' ? 'Premium' : 'Standard'),
                expires: formatDate(m.expiryDate)
            }
        })

    // Trainer performance from actual trainer data
    const trainerPerformance = state.trainers
        .map(t => ({
            name: t.name,
            initials: getInitials(t.name),
            clients: t.clientCount,
            retention: retentionPct(state.members.filter(m => m.trainerId === t.id)),
            rating: t.rating
        }))
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))

    // Construct Action Feed
    const actionFeed = [
        ...(expiringMembers > 0 ? [{ id: 'a1', type: 'warning', icon: '⚠️', title: 'Renewals Due', desc: `₹${expiringRevenue.toLocaleString('en-IN')} revenue at risk from ${expiringMembers} members.`, action: 'Remind' }] : []),
        ...(expiredMembers > 0 ? [{ id: 'a2', type: 'danger', icon: '📛', title: 'Expired Accounts', desc: `${expiredMembers} members lapsed. Action required.`, action: 'Follow Up' }] : []),
        ...analytics.alerts.filter(a => a.type === 'info').map((a, i) => ({ id: `i${i}`, type: a.type, icon: a.icon || 'ℹ️', title: a.title, desc: a.desc, action: a.action }))
    ]

    const hasAlerts = actionFeed.length > 0
    const gymName = state.settings?.gymName || user?.gymName || 'Forge Fitness Hub'
    const currentMonthLabel = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

    const handleQuickSend = () => {
        if (!quickMessage.trim()) return
        const recipientCount =
            quickAudience === 'all' ? totalMembers :
            quickAudience === 'active' ? activeMembers :
            quickAudience === 'expiring' ? expiringMembers : ptMembers
        dispatch({
            type: 'ADD_NOTIFICATION',
            payload: {
                id: generateUuid(),
                title: 'Gym Announcement',
                message: quickMessage.trim(),
                audience: quickAudience === 'active' ? 'all' : quickAudience,
                channel: 'Push Notification',
                recipientCount,
                sentAt: new Date().toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
            }
        })
        setQuickMessage('')
        setQuickSent(true)
        setTimeout(() => setQuickSent(false), 2500)
    }

    return (
        <div className="owner-dashboard animate-fade-in-up">
            {/* Page Header */}
            <div className="page-header">
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>BUSINESS</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>OVERVIEW</span>
                    </h1>
                    <p className="od-sub">{currentMonthLabel} · {gymName}</p>
                </div>
                <div className="page-header-actions">
                    <button className="btn btn-secondary btn-sm" onClick={() => downloadRevenueCsv(buildPaymentHistory(state.payments, state.members, state.settings))}>Export Report</button>
                    <button className="btn btn-primary btn-sm" onClick={() => navigate('/owner/notifications')}>Send Notification</button>
                </div>
            </div>

            {/* KPI Stat Cards (Full Width) */}
            <div className="grid-stats" style={{ marginBottom: 'var(--space-6)' }}>
                <StatCard
                    label="Active Members"
                    value={activeMembers}
                    trend={`${totalMembers} total`}
                    trendDirection="none"
                    trendVariant="success"
                    sub={`${ptMembers} PT · ${totalMembers - ptMembers} Regular`}
                />
                <StatCard
                    label="Monthly Revenue"
                    value={`₹${(totalRevenue / 100000).toFixed(2)}L`}
                    trend={`${trainerCount} trainers`}
                    trendDirection="none"
                    trendVariant="info"
                    sub={`From ${totalMembers} members · ${formatCurrency(totalPending, state.settings?.currency)} pending${pendingMembers ? ` (${pendingMembers})` : ''}`}
                />
                <StatCard
                    label="Renewals Due"
                    value={expiringMembers}
                    trend={`₹${Math.round(expiringRevenue / 1000)}K at risk`}
                    trendDirection="none"
                    trendVariant="danger"
                    sub={expiredMembers > 0 ? `${expiredMembers} already expired` : 'Next 30 days'}
                />
                <StatCard
                    label="Slot Utilization"
                    value={`${slotUtilization}%`}
                    trend={slotTrendPct == null ? null : `${Math.abs(slotTrendPct)}%`}
                    trendDirection={slotTrendPct > 0 ? 'up' : slotTrendPct < 0 ? 'down' : 'none'}
                    trendVariant={slotTrendPct === 0 ? 'info' : undefined}
                    sub={slotPeak ? `Peak: ${slotPeak} check-in${slotPeak === 1 ? '' : 's'} (${slotPeakLabel})` : 'No check-ins yet'}
                    alert={
                        slotUtilization > 80
                            ? { type: 'info', icon: '⚡', text: 'Approaching peak capacity' }
                            : null
                    }
                />
            </div>

            {/* Main Layout Rows */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>

                {/* TOP ROW: Charts + Action Feed */}
                <div className={`od-split-row ${hasAlerts ? 'od-split-row--with-side' : ''}`}>
                    {hasAlerts && (
                        <div className="od-split-divider" style={{ bottom: renewalsList.length > 0 ? 'calc(-1 * var(--space-6))' : 0 }} />
                    )}
                    <div className="grid-2" style={{ marginBottom: 0 }}>
                        <div className="card-flat" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
                                <h3 style={{ fontWeight: 700 }}>Revenue Trend</h3>
                                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>Last 7 months</span>
                            </div>
                            {/* Increased Chart height taking advantage of removed banners */}
                            <ResponsiveContainer width="100%" height={260} minHeight={260}>
                                <LineChart data={analytics.revenue.breakdown}>
                                    <XAxis dataKey="month" tick={{ fill: '#6B6B6B', fontSize: 12 }} axisLine={false} tickLine={false} />
                                    <YAxis tick={{ fill: '#6B6B6B', fontSize: 12 }} axisLine={false} tickLine={false} tickFormatter={v => `₹${v / 1000}k`} />
                                    <Tooltip contentStyle={TooltipStyle} formatter={v => [formatCurrency(v), 'Revenue']} />
                                    <Line type="monotone" dataKey="value" stroke="#F59E0B" strokeWidth={2.5} dot={{ fill: '#F59E0B', r: 4 }} />
                                </LineChart>
                            </ResponsiveContainer>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 'var(--space-4)', fontSize: 'var(--text-sm)', fontFamily: 'var(--font-mono)' }}>
                                <div><span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-xs)' }}>TOTAL COLLECTED</span><br /><strong>₹{totalRevenue.toLocaleString('en-IN')}</strong></div>
                                <div style={{ textAlign: 'right' }}><span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-xs)' }}>AVG PER MEMBER</span><br /><strong>₹{totalMembers > 0 ? Math.round(totalRevenue / totalMembers).toLocaleString('en-IN') : 0}</strong></div>
                            </div>
                        </div>

                        <div className="card-flat" style={{ height: '100%', overflowY: 'auto' }}>
                            <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)' }}>Trainer Performance</h3>
                            {trainerPerformance.map((t, i) => (
                                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', padding: 'var(--space-3) 0', borderBottom: i < trainerPerformance.length - 1 ? '1px solid var(--border)' : 'none' }}>
                                    <span style={{ fontSize: 'var(--text-sm)', fontWeight: 700, color: 'var(--text-muted)', width: 16 }}>{i + 1}</span>
                                    <div style={{ width: 36, height: 36, borderRadius: 'var(--radius-md)', background: ['var(--accent)', '#EC4899', '#8B5CF6', '#22C55E', '#3B82F6'][i % 5], color: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>{t.initials}</div>
                                    <div style={{ flex: 1 }}>
                                        <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{t.name}</p>
                                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{t.clients} clients · {t.retention} retention</p>
                                    </div>
                                    <span style={{ fontSize: 'var(--text-sm)', color: 'var(--accent)', fontWeight: 700 }}>★ {t.rating ?? '—'}</span>
                                </div>
                            ))}
                            {trainerPerformance.length === 0 && (
                                <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>No trainers added yet.</p>
                            )}
                        </div>
                    </div>

                    {hasAlerts && (
                        <div className="card-flat" style={{ position: 'relative', height: '100%', overflowY: 'auto' }}>
                            <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)' }}>Action Feed</h3>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                                {actionFeed.map((item, idx) => (
                                    <div key={item.id} style={{ display: 'flex', gap: 12, position: 'relative' }}>
                                        {idx !== actionFeed.length - 1 && (
                                            <div style={{ position: 'absolute', left: 15, top: 32, bottom: -16, width: 2, background: 'var(--border)', zIndex: 0 }} />
                                        )}
                                        <div style={{ width: 32, height: 32, borderRadius: '50%', background: `var(--${item.type}-bg)`, color: `var(--${item.type})`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, zIndex: 1, border: `1px solid rgba(var(--${item.type}-rgb), 0.2)` }}>
                                            <span style={{ fontSize: 14 }}>{item.icon}</span>
                                        </div>
                                        <div style={{ flex: 1, paddingBottom: 8 }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                                <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>{item.title}</strong>
                                            </div>
                                            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.4, marginBottom: 8 }}>{item.desc}</p>
                                            <button className={`btn btn-sm btn-${item.type === 'danger' ? 'danger' : 'secondary'}`} style={{ fontSize: 10, padding: '4px 10px' }} onClick={() => navigate(item.id === 'a1' || item.id === 'a2' ? '/owner/renewals' : '/owner/analytics')}>{item.action}</button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* BOTTOM ROW: Quick Send + Renewals Due */}
                <div className={`od-split-row ${renewalsList.length > 0 ? 'od-split-row--with-side' : ''}`}>
                    {renewalsList.length > 0 && (
                        <div className="od-split-divider" style={{ bottom: 0 }} />
                    )}
                    <div className="card-flat" style={{ marginBottom: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
                            <h3 style={{ fontWeight: 700 }}>Quick Send Message</h3>
                            {quickSent && <span className="tag tag-success" style={{ fontSize: 11 }}>✓ Sent to members</span>}
                        </div>
                        <div className="od-quick-send-grid">
                            <div>
                                <label style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.1em', textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>AUDIENCE</label>
                                <select className="input" value={quickAudience} onChange={e => setQuickAudience(e.target.value)}>
                                    <option value="all">All Members ({totalMembers})</option>
                                    <option value="active">Active Members ({activeMembers})</option>
                                    <option value="expiring">Expiring ({expiringMembers})</option>
                                    <option value="pt">PT Members ({ptMembers})</option>
                                </select>
                            </div>
                            <div>
                                <label style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.1em', textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>MESSAGE</label>
                                <input className="input" placeholder="Hey! Your membership is expiring soon..." value={quickMessage} onChange={e => setQuickMessage(e.target.value)} />
                            </div>
                            <button className="btn btn-primary" onClick={handleQuickSend} disabled={!quickMessage.trim()}>Send Push</button>
                        </div>
                    </div>

                    {renewalsList.length > 0 && (
                        <div className="card-flat" style={{ height: '100%', overflowY: 'auto' }}>
                            <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)' }}>Renewals Due</h3>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 'var(--space-2)', fontSize: 'var(--text-xs)' }}>
                                <span style={{ color: 'var(--text-muted)', fontWeight: 800 }}>MEMBER</span>
                                <span style={{ color: 'var(--text-muted)', fontWeight: 800 }}>PLAN</span>
                                <span style={{ color: 'var(--text-muted)', fontWeight: 800 }}>EXPIRES</span>
                                {renewalsList.map((r, i) => (
                                    <React.Fragment key={i}>
                                        <span style={{ color: 'var(--text-primary)' }}>{r.name}</span>
                                        <span style={{ color: 'var(--text-secondary)' }}>{r.plan}</span>
                                        <span style={{ color: 'var(--danger)', fontWeight: 700 }}>{r.expires}</span>
                                    </React.Fragment>
                                ))}
                            </div>
                            {expiringMembers > 0 && (
                                <button className="btn btn-ghost btn-sm" style={{ width: '100%', marginTop: 'var(--space-3)' }} onClick={() => navigate('/owner/renewals')}>View All {expiringMembers} →</button>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
