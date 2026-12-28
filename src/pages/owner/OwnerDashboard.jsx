import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import StatCard from '../../components/StatCard'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, Avatar, Select, FormField } from '../../components/ui'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { formatCurrency, formatShortRupees, formatDate, daysUntil, getInitials, generateUuid, computeMemberStatus, resolveMemberPlan, getMemberPendingAmount, EXPIRING_WINDOW_DAYS, isMinor, retentionPct, buildPaymentHistory, downloadRevenueCsv, toISODate, lastCompletedRenewalMonth, computeRenewalStats, RENEWAL_GRACE_DAYS, monthlyRevenue } from '../../utils/helpers'
import { useSaveStatus } from '../../hooks/useSaveStatus'
import { dueFollowUps } from '../../utils/leads'
import { joinedOn, memberActivity, todayVsUsual, usesCheckIns } from '../../utils/reports'
import './OwnerDashboard.css'

const TooltipStyle = { backgroundColor: '#1A1A1A', border: '1px solid #2A2A2A', borderRadius: '8px', color: '#F5F5F5' }

export default function OwnerDashboard() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const navigate = useNavigate()
    const { analytics } = state

    const [quickAudience, setQuickAudience] = useState('all')
    const [quickMessage, setQuickMessage] = useState('')
    const quickSend = useSaveStatus()

    // ── Computed KPIs from state ──
    const totalMembers = state.members.length
    const expiringMembersList = state.members.filter(m => m.expiryDate && daysUntil(m.expiryDate) >= 0 && daysUntil(m.expiryDate) <= EXPIRING_WINDOW_DAYS)
    const overdueMembersList = state.members.filter(m => m.expiryDate && daysUntil(m.expiryDate) < 0 && daysUntil(m.expiryDate) >= -RENEWAL_GRACE_DAYS)

    const activeMembers = state.members.filter(m => computeMemberStatus(m.expiryDate, m.status) === 'active').length
    const expiringMembers = expiringMembersList.length
    const expiredMembers = overdueMembersList.length
    const totalRevenue = state.payments.reduce((sum, p) => sum + (p.amount || 0), 0)
    const pendingAmounts = state.members.map(m => getMemberPendingAmount(m, state.payments, state.settings))
    const totalPending = pendingAmounts.reduce((sum, a) => sum + a, 0)
    const pendingMembers = pendingAmounts.filter(a => a > 0).length
    const expiringRevenue = expiringMembersList.reduce((sum, m) => sum + (Number(resolveMemberPlan(m, state.settings)?.price) || 0), 0)
    const ptMembers = state.members.filter(m => m.membershipType === 'pt').length

    // Revenue this month vs the same days of last month (payments counted on the local day they were made)
    const now = new Date()
    const thisMonth = toISODate(now).slice(0, 7)
    const lastMonthStart = toISODate(new Date(now.getFullYear(), now.getMonth() - 1, 1))
    const lastMonthSameDay = toISODate(new Date(now.getFullYear(), now.getMonth() - 1, Math.min(now.getDate(), new Date(now.getFullYear(), now.getMonth(), 0).getDate())))
    const paidOn = p => (p.paidAt ? toISODate(new Date(p.paidAt)) : '')
    const monthRevenue = state.payments.filter(p => paidOn(p).startsWith(thisMonth)).reduce((sum, p) => sum + (p.amount || 0), 0)
    const lastMonthRevenue = state.payments.filter(p => paidOn(p) >= lastMonthStart && paidOn(p) <= lastMonthSameDay).reduce((sum, p) => sum + (p.amount || 0), 0)
    const revenueTrendPct = lastMonthRevenue ? Math.round((monthRevenue - lastMonthRevenue) / lastMonthRevenue * 100) : null
    const newThisMonth = state.members.filter(m => joinedOn(m).startsWith(thisMonth)).length

    // Renewal rate for the last month whose 15-day grace period has passed
    const renewalMonth = lastCompletedRenewalMonth()
    const renewalMonthLabel = new Date(`${renewalMonth}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' })
    const renewalStats = computeRenewalStats(state.renewals, state.members, renewalMonth)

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

    // Visits: today against the usual weekday, and members drifting away
    const checkIns = useMemo(() => todayVsUsual(state.clientAttendance), [state.clientAttendance])
    const activity = useMemo(() => memberActivity(state.members, state.clientAttendance), [state.members, state.clientAttendance])
    const tracksVisits = usesCheckIns(state.clientAttendance)
    const atRisk = tracksVisits ? activity.filter(m => m.atRisk).length : 0
    const inactive = activity.filter(m => m.daysAway >= 7).length

    // Construct Action Feed
    const followUps = dueFollowUps(state.leads).length
    const readyLeads = state.leads.filter(l => l.status === 'ready').length
    const noConsent = state.members.filter(m => isMinor(m.dob) && !state.parentalConsents.some(c => c.memberId === m.id)).length
    const actionFeed = [
        ...(readyLeads > 0 ? [{ id: 'a6', type: 'success', icon: '🤝', title: 'Ready to Join', desc: `${readyLeads} lead${readyLeads === 1 ? ' is' : 's are'} ready to become ${readyLeads === 1 ? 'a member' : 'members'}.`, action: 'Open Leads', to: '/owner/leads?status=ready' }] : []),
        ...(noConsent > 0 ? [{ id: 'a7', type: 'warning', icon: '🛡️', title: 'Parent Consent Needed', desc: `${noConsent} member${noConsent === 1 ? '' : 's'} under 18 can’t use the app yet.`, action: 'See Who', to: '/owner/members?show=consent' }] : []),
        ...(followUps > 0 ? [{ id: 'a3', type: 'info', icon: '📞', title: 'Follow-ups Due', desc: `${followUps} lead${followUps === 1 ? '' : 's'} to contact today.`, action: 'Open Leads', to: '/owner/leads' }] : []),
        ...(expiringMembers > 0 ? [{ id: 'a1', type: 'warning', icon: '⚠️', title: 'Renewals Due', desc: `₹${expiringRevenue.toLocaleString('en-IN')} revenue at risk from ${expiringMembers} members.`, action: 'Remind' }] : []),
        ...(expiredMembers > 0 ? [{ id: 'a2', type: 'danger', icon: '📛', title: 'In Grace Period', desc: `${expiredMembers} members expired and can still renew within the ${RENEWAL_GRACE_DAYS}-day grace.`, action: 'Follow Up' }] : []),
        ...(state.memberLimit && activity.length > state.memberLimit ? [{ id: 'a5', type: 'info', icon: '👥', title: 'Over Your Member Limit', desc: `${activity.length} active members; your plan covers ${state.memberLimit}. Nothing is blocked.`, action: 'View Billing', to: '/owner/settings' }] : []),
        ...(atRisk > 0 ? [{ id: 'a4', type: 'warning', icon: '🚶', title: 'At-Risk Members', desc: `${atRisk} active member${atRisk === 1 ? ' is' : 's are'} drifting away.`, action: 'See Who', to: '/owner/reports?tab=retention' }] : []),
        ...analytics.alerts.filter(a => a.type === 'info').map((a, i) => ({ id: `i${i}`, type: a.type, icon: a.icon || 'ℹ️', title: a.title, desc: a.desc, action: a.action }))
    ]

    const hasAlerts = actionFeed.length > 0
    const gymName = state.settings?.gymName || user?.gymName || 'Forge Fitness Hub'
    const currentMonthLabel = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

    const handleQuickSend = () => {
        if (quickSend.saving || !quickMessage.trim()) return
        const recipientCount =
            quickAudience === 'all' ? totalMembers :
            quickAudience === 'active' ? activeMembers :
            quickAudience === 'expiring' ? expiringMembers : ptMembers
        quickSend.track(dispatch({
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
        }), () => setQuickMessage(current => (current === quickMessage ? '' : current)))
    }

    return (
        <PageContainer>
            <PageHeader
                title="BUSINESS"
                accentTitle="OVERVIEW"
                subtitle={`${currentMonthLabel} · ${gymName}`}
                actions={
                    <>
                        <button className="btn btn-secondary btn-sm" onClick={() => downloadRevenueCsv(buildPaymentHistory(state.payments, state.members, state.settings))}>Export Report</button>
                        <button className="btn btn-primary btn-sm" onClick={() => navigate('/owner/notifications')}>Send Notification</button>
                    </>
                }
            />

            {/* KPI Stat Cards (Full Width) */}
            <StatGrid cols={4}>
                <StatCard
                    label="Active Members"
                    value={activeMembers}
                    trend={`+${newThisMonth} new this month`}
                    trendDirection="none"
                    trendVariant="success"
                    sub={`${ptMembers} PT · ${totalMembers - ptMembers} Regular`}
                />
                <StatCard
                    label="Monthly Revenue"
                    value={formatShortRupees(monthRevenue)}
                    trend={revenueTrendPct == null ? 'No revenue last month' : `${Math.abs(revenueTrendPct)}% vs last month`}
                    trendDirection={revenueTrendPct > 0 ? 'up' : revenueTrendPct < 0 ? 'down' : 'none'}
                    trendVariant={revenueTrendPct == null || revenueTrendPct === 0 ? 'info' : undefined}
                    sub={`${formatCurrency(totalPending, state.settings?.currency)} pending${pendingMembers ? ` (${pendingMembers} members)` : ''}`}
                />
                <StatCard
                    label="Renewals Due"
                    value={expiringMembers}
                    trend={`${formatShortRupees(expiringRevenue)} at risk`}
                    trendDirection="none"
                    trendVariant="danger"
                    sub={expiredMembers > 0 ? `${expiredMembers} in grace period` : `Next ${EXPIRING_WINDOW_DAYS} days`}
                />
                <StatCard
                    label={`Renewal Rate (${renewalMonthLabel})`}
                    value={renewalStats.rate == null ? '—' : `${renewalStats.rate}%`}
                    trend={`${renewalStats.renewed} of ${renewalStats.due} renewed`}
                    trendDirection="none"
                    trendVariant="info"
                    sub={renewalStats.due ? `${renewalStats.upsells} upsell${renewalStats.upsells === 1 ? '' : 's'} · ${renewalStats.downgrades} downgrade${renewalStats.downgrades === 1 ? '' : 's'}` : 'No memberships were due'}
                />
            </StatGrid>

            <StatGrid cols={3}>
                <StatCard label="Check-ins Today" value={checkIns.count} sub={`Usually ${checkIns.usual} on a ${new Date().toLocaleDateString('en-IN', { weekday: 'long' })}`} />
                <StatCard label="At Risk" value={tracksVisits ? atRisk : '—'} sub={tracksVisits ? 'Active members likely to leave' : 'Record check-ins to see this'} />
                <StatCard label="No Visit in 7+ Days" value={tracksVisits ? inactive : '—'} sub={tracksVisits ? 'Active members' : 'Record check-ins to see this'} />
            </StatGrid>

            {/* TOP ROW: Charts + Action Feed */}
            <div className={hasAlerts ? 'dash-row' : undefined}>
                <div className="grid-2">
                    <Card title="Revenue Trend" headerActions={<span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>Last 7 months</span>} style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                        <ResponsiveContainer width="100%" height={260} minHeight={260}>
                            <LineChart data={monthlyRevenue(state.payments)}>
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
                    </Card>

                    {/* List scrolls at the Revenue Trend card's height */}
                    <Card title="Trainer Performance" className="fill-height">
                        <div className="scroll-area">
                            {trainerPerformance.map((t, i) => (
                                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', padding: 'var(--space-3) 0', borderBottom: i < trainerPerformance.length - 1 ? '1px solid var(--border)' : 'none' }}>
                                    <span style={{ fontSize: 'var(--text-sm)', fontWeight: 700, color: 'var(--text-muted)', width: 16 }}>{i + 1}</span>
                                    <Avatar initials={t.initials} shape="rounded" style={{ background: ['var(--accent)', '#EC4899', '#8B5CF6', '#22C55E', '#3B82F6'][i % 5], color: 'var(--bg-primary)' }} />
                                    <div style={{ flex: 1 }}>
                                        <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{t.name}</p>
                                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{t.clients} members · {t.retention} retention</p>
                                    </div>
                                    <span style={{ fontSize: 'var(--text-sm)', color: 'var(--accent)', fontWeight: 700 }}>★ {t.rating ?? '—'}</span>
                                </div>
                            ))}
                            {trainerPerformance.length === 0 && (
                                <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>No trainers added yet.</p>
                            )}
                        </div>
                    </Card>
                </div>

                {hasAlerts && (
                    <Card title="Action Feed" className="fill-height">
                        <div className="scroll-area" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            {actionFeed.map((item, idx) => (
                                <div key={item.id} style={{ display: 'flex', gap: 12, position: 'relative' }}>
                                    {idx !== actionFeed.length - 1 && (
                                        <div style={{ position: 'absolute', left: 15, top: 32, bottom: -16, width: 2, background: 'var(--border)', zIndex: 0 }} />
                                    )}
                                    <div style={{ width: 32, height: 32, borderRadius: '50%', background: `var(--${item.type}-bg)`, color: `var(--${item.type})`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, zIndex: 1, border: `1px solid rgba(var(--${item.type}-rgb), 0.2)` }}>
                                        <span style={{ fontSize: 14 }}>{item.icon}</span>
                                    </div>
                                    <div style={{ flex: 1, paddingBottom: 8 }}>
                                        <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>{item.title}</strong>
                                        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.4, marginBottom: 8 }}>{item.desc}</p>
                                        <button className={`btn btn-sm btn-${item.type === 'danger' ? 'danger' : 'secondary'}`} onClick={() => navigate(item.to || (item.id === 'a1' || item.id === 'a2' ? '/owner/renewals' : '/owner/analytics'))}>{item.action}</button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}
            </div>

            {/* BOTTOM ROW: Quick Send + Renewals Due */}
            <div className={renewalsList.length > 0 ? 'dash-row' : undefined}>
                <Card title="Quick Send Message" headerActions={quickSend.saved && <span className="tag tag-success">✓ Sent to members</span>}>
                    <div className="od-quick-send-grid">
                        <FormField label="Audience">
                            <Select value={quickAudience} onChange={e => setQuickAudience(e.target.value)}>
                                <option value="all">All Members ({totalMembers})</option>
                                <option value="active">Active Members ({activeMembers})</option>
                                <option value="expiring">Expiring ({expiringMembers})</option>
                                <option value="pt">PT Members ({ptMembers})</option>
                            </Select>
                        </FormField>
                        <FormField label="Message" htmlFor="od-quick-message">
                            <input id="od-quick-message" className="input" placeholder="Hey! Your membership is expiring soon..." value={quickMessage} onChange={e => setQuickMessage(e.target.value)} />
                        </FormField>
                        <button className="btn btn-primary" onClick={handleQuickSend} disabled={quickSend.saving || !quickMessage.trim()}>{quickSend.saving ? 'Sending…' : 'Send Push'}</button>
                    </div>
                </Card>

                {renewalsList.length > 0 && (
                    <Card title="Renewals Due">
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 'var(--space-2)', fontSize: 'var(--text-xs)' }}>
                            <span className="ui-form-label">Member</span>
                            <span className="ui-form-label">Plan</span>
                            <span className="ui-form-label">Expires</span>
                            {renewalsList.map((r, i) => (
                                <React.Fragment key={i}>
                                    <span style={{ color: 'var(--text-primary)' }}>{r.name}</span>
                                    <span style={{ color: 'var(--text-secondary)' }}>{r.plan}</span>
                                    <span style={{ color: 'var(--danger)', fontWeight: 700 }}>{r.expires}</span>
                                </React.Fragment>
                            ))}
                        </div>
                        <button className="btn btn-ghost btn-sm" style={{ width: '100%', marginTop: 'var(--space-3)' }} onClick={() => navigate('/owner/renewals')}>View All {expiringMembers + expiredMembers} →</button>
                    </Card>
                )}
            </div>
        </PageContainer>
    )
}
