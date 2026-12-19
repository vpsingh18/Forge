import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { formatCurrency, formatDate, buildPaymentHistory, downloadRevenueCsv } from '../../utils/helpers'
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts'
import StatCard from '../../components/StatCard'
import { Download } from 'lucide-react'
import Modal from '../../components/Modal'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable, Avatar, Select, FormField, FormActions } from '../../components/ui'
import './Revenue.css'

const TooltipStyle = { backgroundColor: '#1A1A1A', border: '1px solid #2A2A2A', borderRadius: '8px', color: '#F5F5F5' }

export default function Revenue() {
    const { state } = useApp()
    const { analytics, members, payments } = state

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

    // Payment history from individual payment records (each stamped when it was recorded)
    const paymentHistory = useMemo(() => buildPaymentHistory(payments, members, state.settings), [payments, members, state.settings])

    const now = new Date()
    const currentYear = now.getFullYear()
    const sumAmounts = (list) => list.reduce((s, p) => s + p.amount, 0)
    const totalRevenue = sumAmounts(paymentHistory)
    const ytdRevenue = sumAmounts(paymentHistory.filter(p => new Date(p.date).getFullYear() === currentYear))
    const thisMonthRevenue = sumAmounts(paymentHistory.filter(p => {
        const d = new Date(p.date)
        return d.getFullYear() === currentYear && d.getMonth() === now.getMonth()
    }))
    const prevMonthRevenue = analytics.revenue.lastMonth
    const growthPct = prevMonthRevenue > 0 ? Number(((thisMonthRevenue - prevMonthRevenue) / prevMonthRevenue * 100).toFixed(1)) : 0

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
        downloadRevenueCsv(paymentHistory, exportRange, exportPlan)
        setExportModal(false)
    }

    const handleDownloadInvoice = (payment) => {
        const gymName = state.settings?.gymName || 'Forge Fitness Hub'
        const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Invoice ${payment.receipt}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; max-width: 640px; margin: 40px auto; padding: 32px; color: #111827; border: 1px solid #e5e7eb; border-radius: 12px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #f59e0b; padding-bottom: 16px; margin-bottom: 24px; }
  .brand { font-size: 22px; font-weight: 800; letter-spacing: 0.08em; }
  .meta { text-align: right; font-size: 13px; color: #6b7280; }
  table { width: 100%; border-collapse: collapse; margin: 20px 0; }
  th, td { text-align: left; padding: 12px 8px; border-bottom: 1px solid #e5e7eb; font-size: 14px; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #6b7280; }
  .total { font-size: 20px; font-weight: 800; color: #d97706; text-align: right; margin-top: 16px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${gymName}</div>
      <div style="font-size:12px;color:#6b7280;margin-top:4px;">Membership Payment Receipt</div>
    </div>
    <div class="meta">
      <div><strong>Receipt:</strong> ${payment.receipt}</div>
      <div><strong>Date:</strong> ${formatDate(payment.date)}</div>
    </div>
  </div>
  <div><strong>Billed To:</strong> ${payment.member}</div>
  <table>
    <thead><tr><th>Description</th><th>Payment Method</th><th>Amount</th></tr></thead>
    <tbody>
      <tr>
        <td>${payment.plan || (payment.type === 'pt' ? 'Premium (PT)' : 'Standard Membership')}</td>
        <td>${payment.method}</td>
        <td>${formatCurrency(payment.amount)}</td>
      </tr>
    </tbody>
  </table>
  <div class="total">Total Paid: ${formatCurrency(payment.amount)}</div>
</body>
</html>`

        const blob = new Blob([html], { type: 'text/html;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `invoice-${payment.receipt}.html`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
    }

    const paymentColumns = [
        { key: 'receipt', label: 'Receipt No.', cellStyle: { fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' } },
        { key: 'date', label: 'Date', cellStyle: { fontFamily: 'var(--font-mono)' }, render: p => formatDate(p.date) },
        {
            key: 'member', label: 'Member Name', render: p => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Avatar name={p.member} size="sm" shape="rounded" />
                    <span style={{ fontWeight: 600 }}>{p.member}</span>
                </div>
            ),
        },
        { key: 'plan', label: 'Plan Details', cellStyle: { color: 'var(--text-muted)' }, render: p => p.plan || (p.type === 'pt' ? 'Premium' : 'Standard') },
        { key: 'method', label: 'Method', render: p => <span className="tag" style={{ background: 'var(--bg-input)', color: 'var(--text-primary)' }}>{p.method}</span> },
        { key: 'amount', label: 'Amount', cellStyle: { fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--accent)' }, render: p => formatCurrency(p.amount) },
        {
            key: 'invoice', label: 'Invoice', render: p => (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDownloadInvoice(p)}>Download</button>
            ),
        },
    ]

    return (
        <PageContainer>
            <PageHeader
                title="REVENUE"
                accentTitle="DASHBOARD"
                subtitle="Financial overview and payment history"
                actions={
                    <>
                        <input
                            className="input input-sm"
                            style={{ width: 200 }}
                            placeholder="Search member or receipt..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />
                        <Select size="sm" style={{ width: 150 }} value={planFilter} onChange={e => setPlanFilter(e.target.value)}>
                            <option>All Plans</option>
                            <option>Premium / PT</option>
                            <option>Standard / Regular</option>
                        </Select>
                        <Select size="sm" style={{ width: 150 }} value={dateRange} onChange={e => setDateRange(e.target.value)}>
                            <option>All Time</option>
                            <option>1 Month</option>
                            <option>3 Months</option>
                            <option>6 Months</option>
                            <option>1 Year</option>
                        </Select>
                        <button className="btn btn-primary btn-sm" onClick={() => setExportModal(true)}>
                            <Download size={16} /> Export CSV
                        </button>
                    </>
                }
            />

            {/* ── KPI Cards ── */}
            <StatGrid cols={4}>
                <StatCard
                    label="Total Revenue (YTD)"
                    value={formatCurrency(ytdRevenue)}
                    trend={`Collected in ${currentYear}`}
                    trendDirection="none"
                    trendVariant="info"
                />
                <StatCard
                    label="This Month"
                    value={formatCurrency(thisMonthRevenue)}
                    trend={`${Math.abs(growthPct)}% MoM`}
                    trendDirection={growthPct > 0 ? "up" : growthPct < 0 ? "down" : "none"}
                    trendVariant={growthPct > 0 ? "success" : growthPct < 0 ? "danger" : "neutral"}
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

            {/* ── Charts Row ── */}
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

            {/* ── Payment History Table ── */}
            <Card title="Payment History" subtitle={`Showing ${filteredHistory.length} transactions`}>
                <DataTable
                    className="ui-table--stack"
                    columns={paymentColumns}
                    data={filteredHistory}
                    rowKey={(p, i) => p.id + i}
                    emptyText="No transactions found for the selected filters."
                />
            </Card>

            {/* ── Export Modal ── */}
            <Modal isOpen={exportModal} onClose={() => setExportModal(false)} title="EXPORT CSV REPORT">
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
                    <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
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
