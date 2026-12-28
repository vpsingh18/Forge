import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { formatCurrency, formatDate, daysUntil, generateUuid, resolveMemberPlan, computeMemberStatus, EXPIRING_WINDOW_DAYS, RENEWAL_GRACE_DAYS, lastCompletedRenewalMonth, computeRenewalStats } from '../../utils/helpers'
import { useSaveStatus } from '../../hooks/useSaveStatus'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable, FormField, FormActions, Avatar, Select } from '../../components/ui'
import Modal from '../../components/Modal'
import StatCard from '../../components/StatCard'
import { Bell } from 'lucide-react'

export default function Renewals() {
    const { state, dispatch } = useApp()
    const { members } = state

    const [activeTab, setActiveTab] = useState('expiring')
    const [search, setSearch] = useState('')
    const [notifyModal, setNotifyModal] = useState(null)
    const [reminderChannel, setReminderChannel] = useState('Push Notification')
    const [reminderMessage, setReminderMessage] = useState('')
    const { saving, saved, track, reset } = useSaveStatus()

    const expiringSoon = useMemo(() => {
        return members
            .filter(m => m.expiryDate && daysUntil(m.expiryDate) >= 0 && daysUntil(m.expiryDate) <= EXPIRING_WINDOW_DAYS)
            .filter(m => m.name.toLowerCase().includes(search.toLowerCase()))
            .sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate))
    }, [members, search])

    const overdue = useMemo(() => {
        return members
            .filter(m => m.expiryDate && daysUntil(m.expiryDate) < 0 && daysUntil(m.expiryDate) >= -RENEWAL_GRACE_DAYS)
            .filter(m => m.name.toLowerCase().includes(search.toLowerCase()))
            .sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate))
    }, [members, search])

    const displayList = activeTab === 'expiring' ? expiringSoon : overdue
    const renewalValue = m => Number(resolveMemberPlan(m, state.settings)?.price) || 0
    const totalExpiringAmount = expiringSoon.reduce((s, m) => s + renewalValue(m), 0)
    const totalOverdueAmount = overdue.reduce((s, m) => s + renewalValue(m), 0)

    // Last 6 months whose grace period has passed, newest first
    const monthLabel = month => new Date(`${month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
    const churnHistory = useMemo(() => {
        const [y, mo] = lastCompletedRenewalMonth().split('-').map(Number)
        return Array.from({ length: 6 }, (_, i) => {
            const d = new Date(y, mo - 1 - i, 1)
            const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
            const stats = computeRenewalStats(state.renewals, members, month)
            return { id: month, month, ...stats, churned: stats.due - stats.renewed }
        })
    }, [state.renewals, members])
    const latest = churnHistory[0]

    const openReminderModal = (target) => {
        const isOverdue = target === 'overdue' || (typeof target === 'object' && computeMemberStatus(target?.expiryDate, target?.status) === 'expired')
        setReminderMessage(
            isOverdue
                ? `Hi ${typeof target === 'object' ? target.name : '{name}'}, your gym membership at Forge Fitness is overdue. Please clear your dues to continue your fitness journey!`
                : `Hi ${typeof target === 'object' ? target.name : '{name}'}, your gym membership at Forge Fitness is expiring soon. Renew now to maintain your streak!`
        )
        reset()
        setNotifyModal(target)
    }

    const handleRemindAll = () => openReminderModal(activeTab)
    const handleRemindSingle = (member) => openReminderModal(member)

    const handleSendReminder = () => {
        const reminded = notifyModal === 'expiring' ? expiringSoon : notifyModal === 'overdue' ? overdue : [notifyModal]
        const sending = dispatch({
            type: 'ADD_NOTIFICATION',
            payload: reminded.map(m => ({
                id: generateUuid(),
                memberId: m.id,
                title: notifyModal === 'overdue' || notifyModal?.status === 'expired'
                    ? 'Membership Overdue Reminder'
                    : 'Membership Renewal Reminder',
                message: reminderMessage.trim().replaceAll('{name}', () => m.name),
                audience: 'expiring',
                channel: reminderChannel,
                recipientCount: 1,
                sentAt: new Date().toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
            }))
        })
        track(sending.then(ok => {
            if (ok) dispatch({ type: 'ADD_RENEWAL_REMINDERS', payload: reminded.map(m => m.id) })
            return ok
        }), () => setNotifyModal(null))
    }

    const columns = [
        {
            key: 'name',
            label: 'Member',
            render: m => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                    <Avatar name={m.name} size="sm" shape="rounded" />
                    <span style={{ fontWeight: 600 }}>{m.name}</span>
                </div>
            ),
        },
        {
            key: 'plan',
            label: 'Plan',
            render: m => (
                <span style={{ color: 'var(--text-muted)' }}>
                    {(resolveMemberPlan(m, state.settings)?.name || m.plan || (m.membershipType === 'pt' ? 'PT' : 'Standard'))} ({m.membershipType})
                </span>
            ),
        },
        {
            key: 'expiryDate',
            label: 'Expiry Date',
            render: m => <span className="font-mono">{formatDate(m.expiryDate)}</span>,
        },
        {
            key: 'days',
            label: `Days ${activeTab === 'expiring' ? 'Left' : 'Overdue'}`,
            render: m => {
                const d = daysUntil(m.expiryDate)
                const isOverdue = d < 0
                return (
                    <span className={`tag ${isOverdue ? 'tag-danger' : 'tag-warning'}`}>
                        {Math.abs(d)} days
                    </span>
                )
            },
        },
        {
            key: 'amountPaid',
            label: 'Expected Amount',
            align: 'right',
            render: m => <span className="font-mono" style={{ fontWeight: 700 }}>{formatCurrency(renewalValue(m), state.settings?.currency)}</span>,
        },
        {
            key: 'action',
            label: 'Action',
            align: 'right',
            render: m => <button className="btn btn-secondary btn-sm" onClick={() => handleRemindSingle(m)}>Remind</button>,
        },
    ]

    return (
        <PageContainer>
            <PageHeader
                title="Membership"
                accentTitle="Renewals"
                subtitle="Manage expiring and overdue accounts"
                actions={saved ? <span className="tag tag-success">✓ Reminder sent</span> : null}
            />

            <StatGrid cols={3}>
                {[
                    { key: 'expiring', label: 'Expiring Soon', value: expiringSoon.length, trend: `${formatCurrency(totalExpiringAmount, state.settings?.currency)} at risk · next ${EXPIRING_WINDOW_DAYS} days`, variant: 'warning' },
                    { key: 'overdue', label: 'In Grace Period', value: overdue.length, trend: `${formatCurrency(totalOverdueAmount, state.settings?.currency)} to renew · ${RENEWAL_GRACE_DAYS}-day grace`, variant: 'danger' },
                ].map(t => (
                    <div
                        key={t.key}
                        role="button"
                        tabIndex={0}
                        aria-pressed={activeTab === t.key}
                        onClick={() => setActiveTab(t.key)}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab(t.key) } }}
                        style={{ display: 'flex', flexDirection: 'column', borderRadius: 'var(--radius-lg)', outline: activeTab === t.key ? `2px solid var(--${t.variant})` : 'none' }}
                    >
                        <StatCard label={t.label} value={t.value} trend={t.trend} trendDirection="none" trendVariant={t.variant} />
                    </div>
                ))}
                <StatCard
                    label={`Renewal Rate (${monthLabel(latest.month)})`}
                    value={latest.rate == null ? '—' : `${latest.rate}%`}
                    trend={latest.due ? `${latest.renewed} of ${latest.due} renewed` : 'No memberships were due'}
                    trendDirection="none"
                />
            </StatGrid>

            <Card
                title={activeTab === 'expiring' ? 'Expiring Members' : 'Members in Grace Period'}
                subtitle={`${displayList.length} member${displayList.length === 1 ? '' : 's'}`}
                headerActions={
                    <>
                        <input
                            className="input input-sm"
                            placeholder="Search name..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            style={{ width: 200 }}
                        />
                        <button className="btn btn-primary btn-sm" onClick={handleRemindAll} disabled={displayList.length === 0}>
                            <Bell size={15} /> Remind All
                        </button>
                    </>
                }
            >
                <DataTable columns={columns} data={displayList} emptyText="No members found." />
            </Card>

            <Card title="Churn History" subtitle="Memberships due each month, by expiry month">
                <DataTable
                    columns={[
                        { key: 'month', label: 'Month', render: r => monthLabel(r.month) },
                        { key: 'due', label: 'Due', align: 'right' },
                        { key: 'renewed', label: 'Renewed', align: 'right' },
                        { key: 'churned', label: 'Churned', align: 'right' },
                        { key: 'rate', label: 'Renewal Rate', align: 'right', render: r => r.rate == null ? '—' : `${r.rate}%` },
                    ]}
                    data={churnHistory}
                />
            </Card>

            <Modal isOpen={!!notifyModal} onClose={() => setNotifyModal(null)} title="Send Reminder">
                <div className="ui-form">
                    <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                        Sending reminder to:{' '}
                        <strong style={{ color: 'var(--text-primary)' }}>
                            {notifyModal === 'expiring' ? `${expiringSoon.length} expiring members` :
                             notifyModal === 'overdue' ? `${overdue.length} members in grace period` :
                             notifyModal?.name}
                        </strong>
                    </p>
                    <FormField label="Channel">
                        <Select value={reminderChannel} onChange={e => setReminderChannel(e.target.value)}>
                            <option value="WhatsApp + SMS" disabled>WhatsApp + SMS (coming soon)</option>
                            <option>Push Notification</option>
                        </Select>
                    </FormField>
                    <FormField label="Message" hint={typeof notifyModal === 'string' ? "Each member gets their own private reminder, with {name} replaced by their name." : undefined}>
                        <textarea className="input" rows={4} value={reminderMessage} onChange={e => setReminderMessage(e.target.value)} />
                    </FormField>
                    <FormActions>
                        <button className="btn btn-secondary btn-sm" onClick={() => setNotifyModal(null)}>Cancel</button>
                        <button className="btn btn-primary btn-sm" onClick={handleSendReminder} disabled={saving}>{saving ? 'Sending…' : 'Send Reminder'}</button>
                    </FormActions>
                </div>
            </Modal>
        </PageContainer>
    )
}
