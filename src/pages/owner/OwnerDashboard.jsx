import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable, FormField, Avatar, Select } from '../../components/ui'
import StatCard from '../../components/StatCard'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { formatCurrency, formatDate, daysUntil, generateUuid, computeMemberStatus, resolveMemberPlan, buildMonthlyRevenueSeries } from '../../utils/helpers'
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
    const expiringMembersList = state.members.filter(m => m.expiryDate && daysUntil(m.expiryDate) >= 0 && daysUntil(m.expiryDate) <= 30)
    const overdueMembersList = state.members.filter(m => m.expiryDate && daysUntil(m.expiryDate) < 0 && daysUntil(m.expiryDate) >= -30)

    const activeMembers = state.members.filter(m => computeMemberStatus(m.expiryDate, m.status) === 'active').length
    const expiringMembers = expiringMembersList.length
    const expiredMembers = overdueMembersList.length
    const totalRevenue = (state.payments && state.payments.length > 0)
        ? state.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
        : state.members.reduce((sum, m) => sum + (m.amountPaid || 0), 0)
    const revenueTrendData = buildMonthlyRevenueSeries(
        (state.payments && state.payments.length > 0)
            ? state.payments
            : state.members.map(m => ({ amount: m.amountPaid || 0, date: m.joinDate })),
        7
    )
    const expiringRevenue = expiringMembersList.reduce((sum, m) => sum + (m.amountPaid || 0), 0)
    const ptMembers = state.members.filter(m => m.membershipType === 'pt').length
    const trainerCount = state.trainers.length

    // Renewals due (expiring members with their details)
    const renewalsList = [...expiringMembersList, ...overdueMembersList]
        .sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate))
        .slice(0, 5)
        .map((m, idx) => {
            const plan = resolveMemberPlan(m, state.settings)
            return {
                id: m.id || idx,
                name: `${m.name.split(' ')[0]} ${m.name.split(' ').pop()[0]}.`,
                plan: plan?.name || (m.membershipType === 'pt' ? 'Premium' : 'Standard'),
                expires: formatDate(m.expiryDate)
            }
        })

    // Trainer performance from actual trainer data
    const trainerPerformance = state.trainers
        .map(t => ({
            name: t.name,
            clients: t.clientCount,
            retention: `${Math.round(85 + t.rating * 2)}%`,
            rating: t.rating
        }))
        .sort((a, b) => b.rating - a.rating)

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

    const renewalColumns = [
        { key: 'name', label: 'Member', render: r => <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{r.name}</span> },
        { key: 'plan', label: 'Plan', render: r => <span style={{ color: 'var(--text-secondary)' }}>{r.plan}</span> },
        { key: 'expires', label: 'Expires', align: 'right', render: r => <span style={{ color: 'var(--danger)', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{r.expires}</span> },
    ]

    return (
        <PageContainer>
            <PageHeader
                title="Business"
                accentTitle="Overview"
                subtitle={`${currentMonthLabel} · ${gymName}`}
                actions={
                    <>
                        <button className="btn btn-secondary btn-sm" onClick={() => navigate('/owner/revenue')}>Export Report</button>
                        <button className="btn btn-primary btn-sm" onClick={() => navigate('/owner/notifications')}>Send Notification</button>
                    </>
                }
            />

            <StatGrid cols={4}>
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
                    sub={`From ${totalMembers} members`}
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
                    value={`${analytics.attendance.slotUtilization}%`}
                    trend={analytics.attendance.slotTrend}
                    trendDirection="up"
                    sub={`Peak: 94% (${analytics.attendance.slotPeak})`}
                    alert={
                        parseInt(analytics.attendance.slotUtilization) > 80
                            ? { type: 'info', icon: '⚡', text: 'Approaching peak capacity' }
                            : null
                    }
                />
            </StatGrid>

            {/* TOP ROW: Charts + Action Feed */}
            <div className={`od-split-row ${hasAlerts ? 'od-split-row--with-aside' : ''}`}>
                <div className="grid-2">
                    <Card
                        title="Revenue Trend"
                        headerActions={<span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>Last 7 months</span>}
                        style={{ display: 'flex', flexDirection: 'column' }}
                    >
                        <ResponsiveContainer width="100%" height={260}>
                            <LineChart data={revenueTrendData}>
                                <XAxis dataKey="month" tick={{ fill: '#6B6B6B', fontSize: 12 }} axisLine={false} tickLine={false} />
                                <YAxis tick={{ fill: '#6B6B6B', fontSize: 12 }} axisLine={false} tickLine={false} tickFormatter={v => `₹${v / 1000}k`} />
                                <Tooltip contentStyle={TooltipStyle} formatter={v => [formatCurrency(v, state.settings?.currency), 'Revenue']} />
                                <Line type="monotone" dataKey="value" stroke="#F59E0B" strokeWidth={2.5} dot={{ fill: '#F59E0B', r: 4 }} />
                            </LineChart>
                        </ResponsiveContainer>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 'var(--space-4)', fontSize: 'var(--text-sm)', fontFamily: 'var(--font-mono)' }}>
                            <div><span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-xs)' }}>TOTAL COLLECTED</span><br /><strong>₹{totalRevenue.toLocaleString('en-IN')}</strong></div>
                            <div style={{ textAlign: 'right' }}><span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-xs)' }}>AVG PER MEMBER</span><br /><strong>₹{totalMembers > 0 ? Math.round(totalRevenue / totalMembers).toLocaleString('en-IN') : 0}</strong></div>
                        </div>
                    </Card>

                    <Card title="Trainer Performance" style={{ height: '100%', overflowY: 'auto' }}>
                        {trainerPerformance.map((t, i) => (
                            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', padding: 'var(--space-3) 0', borderBottom: i < trainerPerformance.length - 1 ? '1px solid var(--border)' : 'none' }}>
                                <span style={{ fontSize: 'var(--text-sm)', fontWeight: 700, color: 'var(--text-muted)', width: 16 }}>{i + 1}</span>
                                <Avatar
                                    name={t.name}
                                    size="sm"
                                    shape="rounded"
                                    style={{ background: ['var(--accent)', '#EC4899', '#8B5CF6', '#22C55E', '#3B82F6'][i % 5], color: 'var(--bg-primary)' }}
                                />
                                <div style={{ flex: 1 }}>
                                    <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{t.name}</p>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{t.clients} clients · {t.retention} retention</p>
                                </div>
                                <span style={{ fontSize: 'var(--text-sm)', color: 'var(--accent)', fontWeight: 700 }}>★ {t.rating}</span>
                            </div>
                        ))}
                        {trainerPerformance.length === 0 && (
                            <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>No trainers added yet.</p>
                        )}
                    </Card>
                </div>

                {hasAlerts && (
                    <Card title="Action Feed" style={{ position: 'relative', height: '100%', overflowY: 'auto' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                            {actionFeed.map((item, idx) => (
                                <div key={item.id} style={{ display: 'flex', gap: 'var(--space-3)', position: 'relative' }}>
                                    {idx !== actionFeed.length - 1 && (
                                        <div style={{ position: 'absolute', left: 15, top: 32, bottom: -16, width: 2, background: 'var(--border)', zIndex: 0 }} />
                                    )}
                                    <div style={{ width: 32, height: 32, borderRadius: '50%', background: `var(--${item.type}-bg)`, color: `var(--${item.type})`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, zIndex: 1 }}>
                                        <span style={{ fontSize: 14 }}>{item.icon}</span>
                                    </div>
                                    <div style={{ flex: 1, paddingBottom: 8 }}>
                                        <strong style={{ fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>{item.title}</strong>
                                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.4, marginBottom: 'var(--space-2)' }}>{item.desc}</p>
                                        <button
                                            className={`btn btn-sm btn-${item.type === 'danger' ? 'danger' : 'secondary'}`}
                                            onClick={() => navigate(item.id === 'a1' || item.id === 'a2' ? '/owner/renewals' : '/owner/analytics')}
                                        >
                                            {item.action}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}
            </div>

            {/* BOTTOM ROW: Quick Send + Renewals Due */}
            <div className={`od-split-row ${renewalsList.length > 0 ? 'od-split-row--with-aside' : ''}`}>
                <Card
                    title="Quick Send Message"
                    headerActions={quickSent ? <span className="tag tag-success">✓ Sent to members</span> : null}
                >
                    <div className="od-quick-send-grid">
                        <FormField label="Audience">
                            <Select value={quickAudience} onChange={e => setQuickAudience(e.target.value)}>
                                <option value="all">All Members ({totalMembers})</option>
                                <option value="active">Active Members ({activeMembers})</option>
                                <option value="expiring">Expiring ({expiringMembers})</option>
                                <option value="pt">PT Members ({ptMembers})</option>
                            </Select>
                        </FormField>
                        <FormField label="Message">
                            <input className="input" placeholder="Hey! Your membership is expiring soon..." value={quickMessage} onChange={e => setQuickMessage(e.target.value)} />
                        </FormField>
                        <button className="btn btn-primary" onClick={handleQuickSend} disabled={!quickMessage.trim()}>Send Push</button>
                    </div>
                </Card>

                {renewalsList.length > 0 && (
                    <Card title="Renewals Due" style={{ height: '100%', overflowY: 'auto' }}>
                        <DataTable columns={renewalColumns} data={renewalsList} />
                        {expiringMembers > 0 && (
                            <button className="btn btn-ghost btn-sm" style={{ width: '100%', marginTop: 'var(--space-3)' }} onClick={() => navigate('/owner/renewals')}>
                                View All {expiringMembers} →
                            </button>
                        )}
                    </Card>
                )}
            </div>
        </PageContainer>
    )
}
