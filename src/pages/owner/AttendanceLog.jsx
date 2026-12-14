import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, DataTable, Select } from '../../components/ui'
import { formatDate } from '../../utils/helpers'

export default function AttendanceLog() {
    const { state } = useApp()
    const [fromDate, setFromDate] = useState('')
    const [toDate, setToDate] = useState('')
    const [memberId, setMemberId] = useState('All')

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
                actions={
                    <>
                        <input className="input input-sm" type="date" aria-label="From date" value={fromDate} max={toDate || undefined} onChange={e => setFromDate(e.target.value)} />
                        <input className="input input-sm" type="date" aria-label="To date" value={toDate} min={fromDate || undefined} onChange={e => setToDate(e.target.value)} />
                        <Select size="sm" style={{ width: 180 }} value={memberId} onChange={e => setMemberId(e.target.value)}>
                            <option value="All">All members</option>
                            {state.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </Select>
                    </>
                }
            />

            <Card title="Check-ins" headerActions={<span className="tag tag-info">{records.length} records</span>}>
                <DataTable columns={columns} data={records} emptyText="No check-ins found for these filters." />
            </Card>
        </PageContainer>
    )
}
