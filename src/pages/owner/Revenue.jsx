import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { formatCurrency, getInitials, formatDate, resolveMemberPlan } from '../../utils/helpers'
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts'
import StatCard from '../../components/StatCard'
import { Download } from 'lucide-react'
import { Select } from '../../components/ui'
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
    const paymentHistory = useMemo(() => {
        return payments.map((p, i) => {
            const m = members.find(mem => mem.id === p.memberId)
            const planName = m ? (resolveMemberPlan(m, state.settings)?.name || m.plan || '') : ''
            const receiptSuffix = String(p.id || i).replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase().padStart(4, '0')

            return {
                id: p.id || i,
                member: m?.name || p.memberName || '—',
                plan: planName,
                type: m?.membershipType,
                amount: p.amount || 0,
                date: p.paidAt,
                // older payments predate the method column; treat them as Cash
                method: p.method || 'Cash',
                receipt: `REC-${receiptSuffix}`
            }
        }).sort((a, b) => new Date(b.date) - new Date(a.date))
    }, [payments, members, state.settings])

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
    const growthPct = prevMonthRevenue > 0 ? ((thisMonthRevenue - prevMonthRevenue) / prevMonthRevenue * 100).toFixed(1) : 0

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
        const now = new Date()
        const maxDays = {
            'Weekly': 7,
            'Monthly': 30,
            'Quarterly': 90,
            'Half Yearly': 180,
            'Yearly': 365,
            'All Time': Infinity,
        }[exportRange] ?? Infinity

        const rows = paymentHistory.filter(p => {
            if (exportPlan === 'Premium / PT Only' && p.type !== 'pt') return false
            if (exportPlan === 'Standard / Regular Only' && p.type === 'pt') return false
            if (Number.isFinite(maxDays)) {
                const diffDays = (now - new Date(p.date)) / (1000 * 60 * 60 * 24)
                if (diffDays > maxDays) return false
            }
            return true
        })

        const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`
        const headers = ['Receipt No', 'Date', 'Member Name', 'Plan', 'Payment Method', 'Amount (INR)']
        const csvLines = [
            headers.map(escapeCell).join(','),
            ...rows.map(r => [
                r.receipt,
                formatDate(r.date),
                r.member,
                `${r.type === 'pt' ? 'Premium' : 'Standard'} ${r.plan}`.trim(),
                r.method,
                r.amount,
            ].map(escapeCell).join(',')),
        ]

        const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `forge-revenue-${exportRange.toLowerCase().replace(/\s+/g, '-')}.csv`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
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
        <td>${payment.type === 'pt' ? 'Premium (PT)' : 'Standard'} ${payment.plan || 'Membership'}</td>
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

    return (
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {/* ── Header ── (parent flex gap already adds 22px; keep total equal to other pages' header spacing) */}
            <div className="page-header" style={{ marginBottom: 'calc(var(--space-8) - 22px)' }}>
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
                    value={formatCurrency(ytdRevenue)}
                    trend={`Collected in ${currentYear}`}
                    trendDirection="none"
                    trendVariant="info"
                />
                <StatCard
                    label="This Month"
                    value={formatCurrency(thisMonthRevenue)}
                    trend={`${Math.abs(growthPct)}% MoM`}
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)', flexWrap: 'wrap', gap: 12 }}>
                    <div style={{ flexShrink: 0 }}>
                        <h3 style={{ fontWeight: 700 }}>Payment History</h3>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Showing {filteredHistory.length} transactions</div>
                    </div>
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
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
                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            style={{ padding: '4px 8px', fontSize: 11 }}
                                            onClick={() => handleDownloadInvoice(p)}
                                        >
                                            Download
                                        </button>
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
