import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { formatCurrency, getInitials, formatDate } from '../../utils/helpers'
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts'
import { membershipPlans } from '../../data/plans'
import StatCard from '../../components/StatCard'
import { Download } from 'lucide-react'
import './Revenue.css'

const TooltipStyle = { backgroundColor: '#1A1A1A', border: '1px solid #2A2A2A', borderRadius: '8px', color: '#F5F5F5' }

export default function Revenue() {
    const { state } = useApp()
    const { analytics, members } = state

    const [search, setSearch] = useState('')
    const [dateRange, setDateRange] = useState('1 Month')
    const [planFilter, setPlanFilter] = useState('All Plans')
    const [exportModal, setExportModal] = useState(false)
    const [exportRange, setExportRange] = useState('Monthly')
    const [exportPlan, setExportPlan] = useState('All Plans')

    // ── Computed MoM Data ──
    const chartData = analytics.revenue.breakdown.map((item, index, arr) => {
        const prevValue = index > 0 ? arr[index - 1].value : item.value;
        const growth = prevValue > 0 ? ((item.value - prevValue) / prevValue) * 100 : 0;
        return {
            ...item,
            growth: parseFloat(growth.toFixed(1))
        }
    })

    const totalRevenue = members.reduce((s, m) => s + (m.amountPaid || 0), 0)
    const prevMonthRevenue = analytics.revenue.lastMonth
    const growthPct = prevMonthRevenue > 0 ? ((totalRevenue - prevMonthRevenue) / prevMonthRevenue * 100).toFixed(1) : 0

    // Simulate payment history from members data
    // Assuming each member made a payment equal to amountPaid roughly around their joinDate or recently
    const paymentHistory = useMemo(() => {
        return members.map((m, i) => {
            const rawDate = m.joinDate || m.expiryDate
            const parsed = rawDate ? new Date(rawDate) : new Date()
            const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed
            const planName = membershipPlans.find(p => p.id === m.planId)?.name || m.plan || ''
            const receiptSuffix = String(m.id || i).replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase().padStart(4, '0')

            return {
                id: m.id || i,
                member: m.name,
                plan: planName,
                type: m.membershipType,
                amount: m.amountPaid || 0,
                date: safeDate.toISOString(),
                method: i % 3 === 0 ? 'Card' : i % 2 === 0 ? 'UPI' : 'Cash',
                receipt: `REC-${receiptSuffix}`
            }
        }).sort((a, b) => new Date(b.date) - new Date(a.date))
    }, [members])

    // Filter payment history
    const filteredHistory = useMemo(() => {
        return paymentHistory.filter(p => {
            // Text search
            if (search && !p.member.toLowerCase().includes(search.toLowerCase()) && !p.receipt.toLowerCase().includes(search.toLowerCase())) return false

            // Plan filter
            if (planFilter === 'Premium / PT' && p.type !== 'pt') return false
            if (planFilter === 'Standard / Regular' && p.type === 'pt') return false

            // Date Range filter (Simulated simply)
            const paymentDate = new Date(p.date)
            const now = new Date()
            const diffMonths = (now.getFullYear() - paymentDate.getFullYear()) * 12 + now.getMonth() - paymentDate.getMonth()

            if (dateRange === '1 Month' && diffMonths > 1) return false
            if (dateRange === '3 Months' && diffMonths > 3) return false
            if (dateRange === '6 Months' && diffMonths > 6) return false

            return true
        })
    }, [paymentHistory, search, planFilter, dateRange])

    const handleExport = () => {
        // Mock export logic
        alert(`Exporting ${exportRange} CSV Report for ${exportPlan}...`)
        setExportModal(false)
    }

    return (
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {/* ── Header ── */}
            <div className="page-header">
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>REVENUE</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>DASHBOARD</span>
                    </h1>
                    <p className="od-sub">Financial overview and payment history</p>
                </div>
                <div className="page-header-actions">
                    <button className="btn btn-primary btn-sm" onClick={() => setExportModal(true)}>
                        <Download size={16} /> Export CSV
                    </button>
                </div>
            </div>

            {/* ── KPI Cards ── */}
            <div className="grid-stats">
                <StatCard
                    label="Total Revenue (YTD)"
                    value={formatCurrency(totalRevenue * 12)}
                    trend="Annual Projection"
                    trendDirection="none"
                    trendVariant="info"
                />
                <StatCard
                    label="This Month"
                    value={formatCurrency(totalRevenue)}
                    trend={growthPct > 0 ? `↑ ${growthPct}% MoM` : `↓ ${Math.abs(growthPct)}% MoM`}
                    trendDirection={growthPct >= 0 ? "up" : "down"}
                    trendVariant={growthPct >= 0 ? "success" : "danger"}
                />
                <StatCard
                    label="Avg. Revenue Per User"
                    value={formatCurrency(members.length ? totalRevenue / members.length : 0)}
                    trend="Active Accounts"
                    trendDirection="none"
                    trendVariant="warning"
                />
                <StatCard
                    label="Transactions"
                    value={filteredHistory.length}
                    trend="In selected period"
                    trendDirection="none"
                    trendVariant="info"
                />
            </div>

            {/* ── Charts Row ── */}
            <div className="grid-2">
                {/* Revenue Trend */}
                <div className="card-flat">
                    <div style={{ marginBottom: 'var(--space-4)' }}>
                        <h3 style={{ fontWeight: 700 }}>Month-over-Month Revenue</h3>
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>Revenue totals per month</span>
                    </div>
                    <ResponsiveContainer width="100%" height={250}>
                        <LineChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#2A2A2A" vertical={false} />
                            <XAxis dataKey="month" tick={{ fill: '#6B6B6B', fontSize: 11 }} axisLine={false} tickLine={false} />
                            <YAxis tick={{ fill: '#6B6B6B', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `₹${v / 1000}k`} />
                            <Tooltip contentStyle={TooltipStyle} formatter={v => [formatCurrency(v), 'Revenue']} />
                            <Line type="monotone" dataKey="value" stroke="#F59E0B" strokeWidth={3} dot={{ fill: '#F59E0B', r: 4 }} activeDot={{ r: 6 }} />
                        </LineChart>
                    </ResponsiveContainer>
                </div>

                {/* Growth Chart */}
                <div className="card-flat">
                    <div style={{ marginBottom: 'var(--space-4)' }}>
                        <h3 style={{ fontWeight: 700 }}>Growth Percentage (%)</h3>
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>MoM growth rate</span>
                    </div>
                    <ResponsiveContainer width="100%" height={250}>
                        <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#2A2A2A" vertical={false} />
                            <XAxis dataKey="month" tick={{ fill: '#6B6B6B', fontSize: 11 }} axisLine={false} tickLine={false} />
                            <YAxis tick={{ fill: '#6B6B6B', fontSize: 11 }} axisLine={false} tickLine={false} />
                            <Tooltip contentStyle={TooltipStyle} formatter={v => [`${v}%`, 'Growth']} cursor={{ fill: '#2A2A2A' }} />
                            <Bar dataKey="growth" radius={[4, 4, 0, 0]}>
                                {chartData.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={entry.growth >= 0 ? '#22C55E' : '#EF4444'} />
                                ))}
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* ── Payment History Table ── */}
            <div className="card-flat">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)', flexWrap: 'nowrap', gap: 16 }}>
                    <div style={{ flexShrink: 0 }}>
                        <h3 style={{ fontWeight: 700 }}>Payment History</h3>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Showing {filteredHistory.length} transactions</div>
                    </div>
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'nowrap', alignItems: 'center' }}>
                        <input
                            className="input"
                            style={{ width: 200 }}
                            placeholder="Search member or receipt..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />
                        <select className="input" style={{ width: 120 }} value={planFilter} onChange={e => setPlanFilter(e.target.value)}>
                            <option>All Plans</option>
                            <option>Premium / PT</option>
                            <option>Standard / Regular</option>
                        </select>
                        <select className="input" style={{ width: 120 }} value={dateRange} onChange={e => setDateRange(e.target.value)}>
                            <option>All Time</option>
                            <option>1 Month</option>
                            <option>3 Months</option>
                            <option>6 Months</option>
                            <option>1 Year</option>
                        </select>
                    </div>
                </div>

                <div style={{ overflowX: 'auto' }}>
                    <table className="rev-table" style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 12 }}>
                                <th style={{ padding: '12px 0' }}>Receipt No.</th>
                                <th>Date</th>
                                <th>Member Name</th>
                                <th>Plan Details</th>
                                <th>Method</th>
                                <th>Amount</th>
                                <th>Invoice</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredHistory.map((p, i) => (
                                <tr key={p.id + i} style={{ borderBottom: '1px solid var(--border)', fontSize: 14 }}>
                                    <td style={{ padding: '16px 0', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>{p.receipt}</td>
                                    <td style={{ fontFamily: 'var(--font-mono)' }}>{formatDate(p.date)}</td>
                                    <td>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <div style={{ width: 28, height: 28, borderRadius: 6, background: 'var(--gradient-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800 }}>
                                                {getInitials(p.member)}
                                            </div>
                                            <span style={{ fontWeight: 600 }}>{p.member}</span>
                                        </div>
                                    </td>
                                    <td style={{ color: 'var(--text-muted)' }}>{p.type === 'pt' ? 'Premium' : 'Standard'} {p.plan}</td>
                                    <td>
                                        <span className="tag" style={{ background: 'var(--bg-input)', color: 'var(--text-primary)' }}>{p.method}</span>
                                    </td>
                                    <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--accent)' }}>{formatCurrency(p.amount)}</td>
                                    <td>
                                        <button className="btn btn-secondary btn-sm" style={{ padding: '4px 8px', fontSize: 11 }}>Download</button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {filteredHistory.length === 0 && (
                        <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>No transactions found for the selected filters.</div>
                    )}
                </div>
            </div>

            {/* ── Export Modal ── */}
            {exportModal && (
                <div className="rev-modal-overlay" onClick={() => setExportModal(false)}>
                    <div className="rev-modal" onClick={e => e.stopPropagation()}>
                        <div className="rev-modal-head">
                            <div className="rev-modal-title">EXPORT CSV REPORT</div>
                            <button className="rev-modal-close" onClick={() => setExportModal(false)}>✕</button>
                        </div>
                        <div className="rev-modal-body">
                            <div className="rev-fg">
                                <label className="rev-fg-label">Report Period</label>
                                <select className="rev-fg-input" value={exportRange} onChange={e => setExportRange(e.target.value)}>
                                    <option>Weekly</option>
                                    <option>Monthly</option>
                                    <option>Quarterly</option>
                                    <option>Half Yearly</option>
                                    <option>Yearly</option>
                                    <option>All Time</option>
                                </select>
                            </div>
                            <div className="rev-fg">
                                <label className="rev-fg-label">Plan Wise Filter</label>
                                <select className="rev-fg-input" value={exportPlan} onChange={e => setExportPlan(e.target.value)}>
                                    <option>All Plans</option>
                                    <option>Premium / PT Only</option>
                                    <option>Standard / Regular Only</option>
                                </select>
                            </div>
                            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 16 }}>
                                The CSV will include Receipt No, Date, Member Name, Plan, Payment Method, and Amount.
                            </p>
                        </div>
                        <div className="rev-modal-foot">
                            <button className="btn btn-secondary btn-sm" onClick={() => setExportModal(false)}>Cancel</button>
                            <button className="btn btn-primary btn-sm" onClick={handleExport}>Generate CSV</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
