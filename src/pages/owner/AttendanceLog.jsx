import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, DataTable, Select, FormActions } from '../../components/ui'
import Modal from '../../components/Modal'
import MiniCalendar from '../../components/MiniCalendar'
import { formatDate, todayISO } from '../../utils/helpers'

const toISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// [from, to] YYYY-MM-DD of a preset (local time); weeks start Monday, as in Analytics
function presetRange(preset, now = new Date()) {
    const y = now.getFullYear(), m = now.getMonth(), day = now.getDate()
    const monday = day - ((now.getDay() + 6) % 7)
    if (preset === 'This Week') return [toISO(new Date(y, m, monday)), toISO(now)]
    if (preset === 'Last Week') return [toISO(new Date(y, m, monday - 7)), toISO(new Date(y, m, monday - 1))]
    if (preset === '1 Month') {
        const lastDay = new Date(y, m, 0).getDate() // clamp so 31 Mar − 1 month = 28/29 Feb
        return [toISO(new Date(y, m - 1, Math.min(day, lastDay))), toISO(now)]
    }
    return [toISO(now), toISO(now)] // Today
}

export default function AttendanceLog() {
    const { state } = useApp()
    const today = todayISO()
    const [dateRange, setDateRange] = useState('Today')
    const [customFrom, setCustomFrom] = useState(today.slice(0, 8) + '01')
    const [customTo, setCustomTo] = useState(today)
    const [rangeDraft, setRangeDraft] = useState(null) // { from, to } while the custom-range popup is open
    const [memberId, setMemberId] = useState('All')

    const isCustom = dateRange === 'Custom'
    const [fromDate, toDate] = isCustom ? [customFrom, customTo] : presetRange(dateRange)

    function pickRangeDate(iso) {
        setRangeDraft(d => (!d.from || d.to) ? { from: iso, to: '' } : iso < d.from ? { from: iso, to: d.from } : { from: d.from, to: iso })
    }
    function applyCustomRange() {
        setCustomFrom(rangeDraft.from); setCustomTo(rangeDraft.to); setDateRange('Custom'); setRangeDraft(null)
    }

    const records = useMemo(() => (state.clientAttendance || [])
        .filter(r => (!fromDate || r.date >= fromDate) && (!toDate || r.date <= toDate) && (memberId === 'All' || r.memberId === memberId))
        .sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || '')),
    [state.clientAttendance, fromDate, toDate, memberId])

    const columns = [
        { key: 'date', label: 'Date', render: r => formatDate(r.date) },
        { key: 'time', label: 'Time' },
        { key: 'member', label: 'Member', render: r => state.members.find(m => m.id === r.memberId)?.name || r.memberName || '—' },
        { key: 'markedBy', label: 'Marked By', render: r => state.trainers.find(t => t.id === r.markedBy)?.name || 'Gym Staff' },
    ]

    return (
        <PageContainer>
            <PageHeader
                title="Member"
                accentTitle="Attendance"
                subtitle="Check-in history across the gym"
            />

            <Card
                title="Check-ins"
                subtitle={`${records.length} record${records.length === 1 ? '' : 's'}`}
                headerActions={
                    <>
                        <Select size="sm" style={{ width: 180 }} value={memberId} onChange={e => setMemberId(e.target.value)}>
                            <option value="All">All members</option>
                            {state.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </Select>
                        {isCustom && (
                            <button className="btn btn-secondary btn-sm" onClick={() => setRangeDraft({ from: customFrom, to: customTo })}>
                                {formatDate(customFrom)} – {formatDate(customTo)}
                            </button>
                        )}
                        <Select size="sm" style={{ width: 150 }} value={dateRange} onChange={e => e.target.value === 'Custom' ? setRangeDraft({ from: customFrom, to: customTo }) : setDateRange(e.target.value)}>
                            <option>Today</option>
                            <option>This Week</option>
                            <option>Last Week</option>
                            <option>1 Month</option>
                            <option>Custom</option>
                        </Select>
                    </>
                }
            >
                <DataTable columns={columns} data={records} emptyText="No check-ins found for these filters." />
            </Card>

            {rangeDraft && (
                <Modal isOpen onClose={() => setRangeDraft(null)} title="Custom Date Range">
                    <div className="ui-form">
                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>Click a start date, then an end date</p>
                        <MiniCalendar selected={rangeDraft.from} rangeEnd={rangeDraft.to} onChange={pickRangeDate} isDisabled={iso => iso > today} />
                        {rangeDraft.from && (
                            <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--accent)', textAlign: 'center' }}>
                                Selected: {formatDate(rangeDraft.from)} – {rangeDraft.to ? formatDate(rangeDraft.to) : '…'}
                            </div>
                        )}
                        <FormActions align="between" bordered={false}>
                            <button className="btn btn-secondary btn-sm" onClick={() => setRangeDraft(null)}>Cancel</button>
                            <button className="btn btn-primary btn-sm" disabled={!rangeDraft.to} onClick={applyCustomRange} style={{ opacity: rangeDraft.to ? 1 : 0.4 }}>
                                Apply
                            </button>
                        </FormActions>
                    </div>
                </Modal>
            )}
        </PageContainer>
    )
}
