import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { formatCurrency, formatDate, resolveMemberPlan, buildMonthlyRevenueSeries, generateUuid, getMemberDues } from '../../utils/helpers'
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts'
import StatCard from '../../components/StatCard'
import { Download, Plus } from 'lucide-react'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable, FormField, FormActions, Avatar, Select } from '../../components/ui'
import Modal from '../../components/Modal'

const TooltipStyle = { backgroundColor: '#1A1A1A', border: '1px solid #2A2A2A', borderRadius: '8px', color: '#F5F5F5' }

export default function Revenue() {
    const { state, dispatch } = useApp()
    const { members, payments = [] } = state
    const currencySetting = state.settings?.currency

    const [search, setSearch] = useState('')
    const [dateRange, setDateRange] = useState('All Time')
    const [planFilter, setPlanFilter] = useState('All Plans')
    const [exportModal, setExportModal] = useState(false)
    const [exportRange, setExportRange] = useState('Monthly')
    const [exportPlan, setExportPlan] = useState('All Plans')
    const [recordModal, setRecordModal] = useState(false)
    const [recordForm, setRecordForm] = useState({
        memberId: '',
        amount: '',
        method: 'UPI',
        date: new Date().toISOString().split('T')[0],
    })

    // Use real payment ledger; only fall back to member join records with non-zero amountPaid if no ledger rows exist yet
    const paymentHistory = useMemo(() => {
        if (payments.length > 0) {
            return payments
                .map((p, i) => ({
                    id: p.id || i,
                    member: p.memberName || 'Member',
                    email: p.memberEmail || '',
                    plan: p.planName || '',
                    type: p.membershipType || 'regular',
                    amount: Number(p.amount) || 0,
                    discount: Number(p.discount) || 0,
                    date: p.date || new Date().toISOString().split('T')[0],
                    method: p.method || 'UPI',
                    receipt: p.receipt || `REC-${String(p.id || i).replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}`,
                }))
                .sort((a, b) => new Date(b.date) - new Date(a.date))
        }

        return members
            .filter(m => Number(m.amountPaid) > 0)
            .map((m, i) => {
                const rawDate = m.joinDate || m.expiryDate
                const parsed = rawDate ? new Date(rawDate) : new Date()
                const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed
                const planName = resolveMemberPlan(m, state.settings)?.name || m.plan || ''
                const receiptSuffix = String(m.id || i).replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase().padStart(6, '0')
                return {
                    id: m.id || i,
                    member: m.name,
                    email: m.email || '',
                    plan: planName,
                    type: m.membershipType || 'regular',
                    amount: Number(m.amountPaid) || 0,
                    discount: Number(m.discount) || 0,
                    date: safeDate.toISOString().split('T')[0],
                    method: m.paymentMethod || 'Recorded',
                    receipt: `REC-${receiptSuffix}`,
                }
            })
            .sort((a, b) => new Date(b.date) - new Date(a.date))
    }, [payments, members, state.settings])

    // Real YTD, This Month, Last Month, and 7-month MoM series from paymentHistory
    const { ytdRevenue, thisMonthRevenue, growthPct, chartData } = useMemo(() => {
        const now = new Date()
        const curYear = now.getFullYear()
        const curMonth = now.getMonth()
        const prevMonthDate = new Date(curYear, curMonth - 1, 1)
        const prevYear = prevMonthDate.getFullYear()
        const prevMonth = prevMonthDate.getMonth()

        let ytd = 0
        let thisM = 0
        let lastM = 0

        for (const p of paymentHistory) {
            const d = new Date(p.date)
            if (Number.isNaN(d.getTime())) continue
            if (d.getFullYear() === curYear) ytd += p.amount
            if (d.getFullYear() === curYear && d.getMonth() === curMonth) thisM += p.amount
            if (d.getFullYear() === prevYear && d.getMonth() === prevMonth) lastM += p.amount
        }

        const pct = lastM > 0
            ? Number((((thisM - lastM) / lastM) * 100).toFixed(1))
            : (thisM > 0 ? 100 : 0)

        return {
            ytdRevenue: ytd,
            thisMonthRevenue: thisM,
            growthPct: pct,
            chartData: buildMonthlyRevenueSeries(paymentHistory, 7),
        }
    }, [paymentHistory])

    const pendingDues = useMemo(() => {
        let total = 0
        let count = 0
        for (const m of members) {
            const { pending } = getMemberDues(m, state.settings)
            if (pending > 0) { total += pending; count += 1 }
        }
        return { total, count }
    }, [members, state.settings])

    // Filter payment history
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
            if (dateRange === '1 Year' && diffMonths > 12) return false

            return true
        })
    }, [paymentHistory, search, planFilter, dateRange])

    const handleRecordPayment = (e) => {
        e.preventDefault()
        const member = members.find(m => m.id === recordForm.memberId) || members[0]
        if (!member || !(Number(recordForm.amount) > 0)) return
        const payId = generateUuid()
        const plan = resolveMemberPlan(member, state.settings)
        dispatch({
            type: 'ADD_PAYMENT',
            payload: {
                id: payId,
                memberId: member.id,
                memberName: member.name,
                memberEmail: member.email || '',
                planId: member.planId || plan?.id || '',
                planName: plan?.name || member.plan || 'Membership',
                membershipType: member.membershipType || 'regular',
                amount: Number(recordForm.amount),
                discount: 0,
                method: recordForm.method,
                receipt: `REC-${payId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}`,
                date: recordForm.date || new Date().toISOString().split('T')[0],
            },
        })
        setRecordModal(false)
        setRecordForm({ memberId: '', amount: '', method: 'UPI', date: new Date().toISOString().split('T')[0] })
    }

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
        const headers = ['Receipt No', 'Date', 'Member Name', 'Plan', 'Payment Method', `Amount (${currencySetting || 'INR'})`]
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
        <td>${formatCurrency(payment.amount, currencySetting)}</td>
      </tr>
    </tbody>
  </table>
  <div class="total">Total Paid: ${formatCurrency(payment.amount, currencySetting)}</div>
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
            render: p => <span className="font-mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>{formatCurrency(p.amount, currencySetting)}</span>,
        },
        {
            key: 'invoice',
            label: 'Invoice',
            align: 'right',
            render: p => <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDownloadInvoice(p)}>Download</button>,
        },
    ]

    return (
        <PageContainer>
            <PageHeader
                title="Revenue"
                accentTitle="Dashboard"
                subtitle="Financial overview and recorded payment ledger"
                actions={
                    <>
                        {members.length > 0 && (
                            <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                    setRecordForm({
                                        memberId: members[0]?.id || '',
                                        amount: String(members[0]?.amountPaid || ''),
                                        method: 'UPI',
                                        date: new Date().toISOString().split('T')[0],
                                    })
                                    setRecordModal(true)
                                }}
                            >
                                <Plus size={16} /> Record Payment
                            </button>
                        )}
                        <button className="btn btn-primary btn-sm" onClick={() => setExportModal(true)}>
                            <Download size={16} /> Export CSV
                        </button>
                    </>
                }
            />

            <StatGrid cols={4}>
                <StatCard
                    label="Total Revenue (YTD)"
                    value={formatCurrency(ytdRevenue, currencySetting)}
                    trend={`${new Date().getFullYear()} Collected`}
                    trendDirection="none"
                    trendVariant="info"
                />
                <StatCard
                    label="This Month"
                    value={formatCurrency(thisMonthRevenue, currencySetting)}
                    trend={growthPct >= 0 ? `↑ ${growthPct}% MoM` : `↓ ${Math.abs(growthPct)}% MoM`}
                    trendDirection={growthPct >= 0 ? 'up' : 'down'}
                    trendVariant={growthPct >= 0 ? 'success' : 'danger'}
                />
                <StatCard
                    label="Avg. Payment"
                    value={formatCurrency(paymentHistory.length ? paymentHistory.reduce((s, p) => s + p.amount, 0) / paymentHistory.length : 0, currencySetting)}
                    trend={`${paymentHistory.length} total receipts`}
                    trendDirection="none"
                    trendVariant="warning"
                />
                <StatCard
                    label="Pending Dues"
                    value={formatCurrency(pendingDues.total, currencySetting)}
                    trend={`${pendingDues.count} member${pendingDues.count === 1 ? '' : 's'} with balance`}
                    trendDirection="none"
                    trendVariant={pendingDues.total > 0 ? 'danger' : 'success'}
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
                <Card title="Month-over-Month Revenue" subtitle="Revenue totals per month (last 7 months)">
                    <ResponsiveContainer width="100%" height={250}>
                        <LineChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#2A2A2A" vertical={false} />
                            <XAxis dataKey="month" tick={{ fill: '#6B6B6B', fontSize: 11 }} axisLine={false} tickLine={false} />
                            <YAxis tick={{ fill: '#6B6B6B', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`} />
                            <Tooltip contentStyle={TooltipStyle} formatter={v => [formatCurrency(v, currencySetting), 'Revenue']} />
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

            <Modal isOpen={recordModal} onClose={() => setRecordModal(false)} title="Record Payment">
                <form className="ui-form" onSubmit={handleRecordPayment}>
                    <FormField label="Member">
                        <Select
                            value={recordForm.memberId}
                            onChange={e => {
                                const m = members.find(item => item.id === e.target.value)
                                setRecordForm(prev => ({
                                    ...prev,
                                    memberId: e.target.value,
                                    amount: m?.amountPaid ? String(m.amountPaid) : prev.amount,
                                }))
                            }}
                        >
                            {members.map(m => (
                                <option key={m.id} value={m.id}>{m.name} ({m.email})</option>
                            ))}
                        </Select>
                    </FormField>
                    <FormField label="Amount">
                        <input
                            className="input font-mono"
                            type="number"
                            min="1"
                            required
                            value={recordForm.amount}
                            onChange={e => setRecordForm(prev => ({ ...prev, amount: e.target.value }))}
                        />
                    </FormField>
                    <FormField label="Payment Method">
                        <Select
                            value={recordForm.method}
                            onChange={e => setRecordForm(prev => ({ ...prev, method: e.target.value }))}
                        >
                            <option value="UPI">UPI</option>
                            <option value="Card">Card</option>
                            <option value="Cash">Cash</option>
                            <option value="Bank Transfer">Bank Transfer</option>
                        </Select>
                    </FormField>
                    <FormField label="Payment Date">
                        <input
                            className="input font-mono"
                            type="date"
                            required
                            value={recordForm.date}
                            onChange={e => setRecordForm(prev => ({ ...prev, date: e.target.value }))}
                        />
                    </FormField>
                    <FormActions>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRecordModal(false)}>Cancel</button>
                        <button type="submit" className="btn btn-primary btn-sm">Save Payment</button>
                    </FormActions>
                </form>
            </Modal>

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
