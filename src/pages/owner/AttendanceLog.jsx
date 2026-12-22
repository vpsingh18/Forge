import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, DataTable, Select, FormActions } from '../../components/ui'
import Modal from '../../components/Modal'
import MiniCalendar from '../../components/MiniCalendar'
import { downloadCsv, formatDate, todayISO, timeToMinutes } from '../../utils/helpers'
import { Download } from 'lucide-react'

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
    const [view, setView] = useState('members') // 'members' | 'trainers'
    const [memberId, setMemberId] = useState('All')
    const [trainerId, setTrainerId] = useState('All')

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
        .sort((a, b) => b.date.localeCompare(a.date) || (timeToMinutes(b.time) ?? 0) - (timeToMinutes(a.time) ?? 0)),
    [state.clientAttendance, fromDate, toDate, memberId])

    const trainerRecords = useMemo(() => (state.trainerAttendance || [])
        .filter(r => (!fromDate || r.date >= fromDate) && (!toDate || r.date <= toDate) && (trainerId === 'All' || r.trainerId === trainerId))
        .sort((a, b) => b.date.localeCompare(a.date) || (timeToMinutes(b.clockIn) ?? 0) - (timeToMinutes(a.clockIn) ?? 0)),
    [state.trainerAttendance, fromDate, toDate, trainerId])

    const isTrainers = view === 'trainers'
    const rows = isTrainers ? trainerRecords : records

    const trainerColumns = [
        { key: 'date', label: 'Date', render: r => formatDate(r.date) },
        { key: 'trainer', label: 'Trainer', render: r => state.trainers.find(t => t.id === r.trainerId)?.name || '—' },
        { key: 'clockIn', label: 'Clock In', render: r => r.clockIn || '—' },
        { key: 'clockOut', label: 'Clock Out', render: r => r.clockOut || '—' },
    ]

    const columns = [
        { key: 'date', label: 'Date', render: r => formatDate(r.date) },
        { key: 'time', label: 'Time' },
        { key: 'member', label: 'Member', render: r => state.members.find(m => m.id === r.memberId)?.name || r.memberName || '—' },
        { key: 'markedBy', label: 'Marked By', render: r => state.trainers.find(t => t.id === r.markedBy)?.name || 'Gym Staff' },
    ]

    const exportCsv = () => {
        const cols = isTrainers ? trainerColumns : columns
        const cell = (c, r) => (c.key === 'date' ? r.date : c.render ? c.render(r) : r[c.key])
        downloadCsv(`forge-${isTrainers ? 'trainer' : 'member'}-attendance-${fromDate}-to-${toDate}.csv`, cols.map(c => c.label), rows.map(r => cols.map(c => cell(c, r))))
    }

    return (
        <PageContainer>
            <PageHeader
                title={isTrainers ? 'Trainer' : 'Member'}
                accentTitle="Attendance"
                subtitle={isTrainers ? 'Trainer clock-in history' : 'Check-in history across the gym'}
            />

            <Card
                title={isTrainers ? 'Clock-ins' : 'Check-ins'}
                subtitle={`${rows.length} record${rows.length === 1 ? '' : 's'}`}
                headerActions={
                    <>
                        {[['members', 'Members'], ['trainers', 'Trainers']].map(([key, label]) => (
                            <button key={key} type="button" aria-pressed={view === key} className={`btn ${view === key ? 'btn-primary' : 'btn-secondary'} btn-sm`} onClick={() => setView(key)}>
                                {label}
                            </button>
                        ))}
                        {isTrainers ? (
                            <Select size="sm" style={{ width: 180 }} value={trainerId} onChange={e => setTrainerId(e.target.value)}>
                                <option value="All">All trainers</option>
                                {state.trainers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </Select>
                        ) : (
                            <Select size="sm" style={{ width: 180 }} value={memberId} onChange={e => setMemberId(e.target.value)}>
                                <option value="All">All members</option>
                                {state.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                            </Select>
                        )}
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
                        <button type="button" className="btn btn-secondary btn-sm" disabled={rows.length === 0} onClick={exportCsv}><Download size={14} /> Export CSV</button>
                    </>
                }
            >
                <DataTable columns={isTrainers ? trainerColumns : columns} data={rows} emptyText={isTrainers ? 'No clock-ins found for these filters.' : 'No check-ins found for these filters.'} />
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
