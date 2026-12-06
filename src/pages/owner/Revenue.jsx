import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { formatCurrency, formatDate } from '../../utils/helpers'
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts'
import { membershipPlans } from '../../data/plans'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable, FormField, FormActions, Avatar, Select } from '../../components/ui'
import StatCard from '../../components/StatCard'
import Modal from '../../components/Modal'
import { Download } from 'lucide-react'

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
        const prevValue = index > 0 ? arr[index - 1].value : item.value
        const growth = prevValue > 0 ? ((item.value - prevValue) / prevValue) * 100 : 0
        return {
            ...item,
            growth: parseFloat(growth.toFixed(1))
        }
    })

    const totalRevenue = members.reduce((s, m) => s + (m.amountPaid || 0), 0)
    const prevMonthRevenue = analytics.revenue.lastMonth
    const growthPct = prevMonthRevenue > 0 ? ((totalRevenue - prevMonthRevenue) / prevMonthRevenue * 100).toFixed(1) : 0

    const paymentHistory = useMemo(() => {
        return members.map((m, i) => {
            const rawDate = m.joinDate || m.expiryDate
            const parsed = rawDate ? new Date(rawDate) : new Date()
            const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed
            const planName = membershipPlans.find(p => p.id === m.planId)?.name || m.plan || ''
            const receiptSuffix = String(m.id || i).replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase().padStart(4, '0')

            return {
                id: `${m.id || i}-${i}`,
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

    const filteredHistory = useMemo(() => {
        return paymentHistory.filter(p => {
            if (search && !p.member.toLowerCase().includes(search.toLowerCase()) && !p.receipt.toLowerCase().includes(search.toLowerCase())) return false
            if (planFilter === 'Premium / PT' && p.type !== 'pt') return false
            if (planFilter === 'Standard / Regular' && p.type === 'pt') return false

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
        alert(`Exporting ${exportRange} CSV Report for ${exportPlan}...`)
        setExportModal(false)
    }

    const columns = [
        {
            key: 'receipt',
            label: 'Receipt No.',
            render: p => <span className="font-mono" style={{ color: 'var(--text-muted)' }}>{p.receipt}</span>,
        },
        {
            key: 'date',
            label: 'Date',
            render: p => <span className="font-mono">{formatDate(p.date)}</span>,
        },
        {
            key: 'member',
            label: 'Member Name',
            render: p => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                    <Avatar name={p.member} size="sm" shape="rounded" />
                    <span style={{ fontWeight: 600 }}>{p.member}</span>
                </div>
            ),
        },
        {
            key: 'plan',
            label: 'Plan Details',
            render: p => <span style={{ color: 'var(--text-muted)' }}>{p.type === 'pt' ? 'Premium' : 'Standard'} {p.plan}</span>,
        },
        {
            key: 'method',
            label: 'Method',
            render: p => <span className="tag" style={{ background: 'var(--bg-input)', color: 'var(--text-primary)' }}>{p.method}</span>,
        },
        {
            key: 'amount',
            label: 'Amount',
            align: 'right',
            render: p => <span className="font-mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>{formatCurrency(p.amount)}</span>,
        },
        {
            key: 'invoice',
            label: 'Invoice',
            align: 'right',
            render: () => <button className="btn btn-secondary btn-sm">Download</button>,
        },
    ]

    return (
        <PageContainer>
            <PageHeader
                title="Revenue"
                accentTitle="Dashboard"
                subtitle="Financial overview and payment history"
                actions={
                    <button className="btn btn-primary btn-sm" onClick={() => setExportModal(true)}>
                        <Download size={16} /> Export CSV
                    </button>
                }
            />

            <StatGrid cols={4}>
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
                    trendDirection={growthPct >= 0 ? 'up' : 'down'}
                    trendVariant={growthPct >= 0 ? 'success' : 'danger'}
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
            </StatGrid>

            <div className="grid-2">
                <Card title="Month-over-Month Revenue" subtitle="Revenue totals per month">
                    <ResponsiveContainer width="100%" height={250}>
                        <LineChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#2A2A2A" vertical={false} />
                            <XAxis dataKey="month" tick={{ fill: '#6B6B6B', fontSize: 11 }} axisLine={false} tickLine={false} />
                            <YAxis tick={{ fill: '#6B6B6B', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `₹${v / 1000}k`} />
                            <Tooltip contentStyle={TooltipStyle} formatter={v => [formatCurrency(v), 'Revenue']} />
                            <Line type="monotone" dataKey="value" stroke="#F59E0B" strokeWidth={3} dot={{ fill: '#F59E0B', r: 4 }} activeDot={{ r: 6 }} />
                        </LineChart>
                    </ResponsiveContainer>
                </Card>

                <Card title="Growth Percentage (%)" subtitle="MoM growth rate">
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
                </Card>
            </div>

            <Card
                title="Payment History"
                subtitle={`Showing ${filteredHistory.length} transactions`}
                headerActions={
                    <>
                        <input
                            className="input input-sm"
                            style={{ width: 200 }}
                            placeholder="Search member or receipt..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />
                        <Select size="sm" style={{ width: 155 }} value={planFilter} onChange={e => setPlanFilter(e.target.value)}>
                            <option>All Plans</option>
                            <option>Premium / PT</option>
                            <option>Standard / Regular</option>
                        </Select>
                        <Select size="sm" style={{ width: 130 }} value={dateRange} onChange={e => setDateRange(e.target.value)}>
                            <option>All Time</option>
                            <option>1 Month</option>
                            <option>3 Months</option>
                            <option>6 Months</option>
                            <option>1 Year</option>
                        </Select>
                    </>
                }
            >
                <DataTable
                    columns={columns}
                    data={filteredHistory}
                    emptyText="No transactions found for the selected filters."
                />
            </Card>

            <Modal isOpen={exportModal} onClose={() => setExportModal(false)} title="Export CSV Report">
                <div className="ui-form">
                    <FormField label="Report Period">
                        <Select value={exportRange} onChange={e => setExportRange(e.target.value)}>
                            <option>Weekly</option>
                            <option>Monthly</option>
                            <option>Quarterly</option>
                            <option>Half Yearly</option>
                            <option>Yearly</option>
                            <option>All Time</option>
                        </Select>
                    </FormField>
                    <FormField label="Plan Wise Filter">
                        <Select value={exportPlan} onChange={e => setExportPlan(e.target.value)}>
                            <option>All Plans</option>
                            <option>Premium / PT Only</option>
                            <option>Standard / Regular Only</option>
                        </Select>
                    </FormField>
                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                        The CSV will include Receipt No, Date, Member Name, Plan, Payment Method, and Amount.
                    </p>
                    <FormActions>
                        <button className="btn btn-secondary btn-sm" onClick={() => setExportModal(false)}>Cancel</button>
                        <button className="btn btn-primary btn-sm" onClick={handleExport}>Generate CSV</button>
                    </FormActions>
                </div>
            </Modal>
        </PageContainer>
    )
}
