import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { formatCurrency, formatDate, daysUntil, generateUuid, resolveMemberPlan, computeMemberStatus, EXPIRING_WINDOW_DAYS } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable, FormField, FormActions, Avatar, Select } from '../../components/ui'
import Modal from '../../components/Modal'
import { Bell } from 'lucide-react'

export default function Renewals() {
    const { state, dispatch } = useApp()
    const { members } = state

    const [activeTab, setActiveTab] = useState('expiring')
    const [search, setSearch] = useState('')
    const [notifyModal, setNotifyModal] = useState(null)
    const [reminderChannel, setReminderChannel] = useState('Push Notification')
    const [reminderMessage, setReminderMessage] = useState('')
    const [sentToast, setSentToast] = useState(false)

    const expiringSoon = useMemo(() => {
        return members
            .filter(m => m.expiryDate && daysUntil(m.expiryDate) >= 0 && daysUntil(m.expiryDate) <= EXPIRING_WINDOW_DAYS)
            .filter(m => m.name.toLowerCase().includes(search.toLowerCase()))
            .sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate))
    }, [members, search])

    const overdue = useMemo(() => {
        return members
            .filter(m => m.expiryDate && daysUntil(m.expiryDate) < 0 && daysUntil(m.expiryDate) >= -30)
            .filter(m => m.name.toLowerCase().includes(search.toLowerCase()))
            .sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate))
    }, [members, search])

    const displayList = activeTab === 'expiring' ? expiringSoon : overdue
    const totalExpiringAmount = expiringSoon.reduce((s, m) => s + (m.amountPaid || 0), 0)
    const totalOverdueAmount = overdue.reduce((s, m) => s + (m.amountPaid || 0), 0)

    const openReminderModal = (target) => {
        const isOverdue = target === 'overdue' || (typeof target === 'object' && computeMemberStatus(target?.expiryDate, target?.status) === 'expired')
        setReminderMessage(
            isOverdue
                ? `Hi ${typeof target === 'object' ? target.name : '{name}'}, your gym membership at Forge Fitness is overdue. Please clear your dues to continue your fitness journey!`
                : `Hi ${typeof target === 'object' ? target.name : '{name}'}, your gym membership at Forge Fitness is expiring soon. Renew now to maintain your streak!`
        )
        setNotifyModal(target)
    }

    const handleRemindAll = () => openReminderModal(activeTab)
    const handleRemindSingle = (member) => openReminderModal(member)

    const handleSendReminder = () => {
        const recipientCount =
            notifyModal === 'expiring' ? expiringSoon.length :
            notifyModal === 'overdue' ? overdue.length : 1
        dispatch({
            type: 'ADD_NOTIFICATION',
            payload: {
                id: generateUuid(),
                title: notifyModal === 'overdue' || notifyModal?.status === 'expired'
                    ? 'Membership Overdue Reminder'
                    : 'Membership Renewal Reminder',
                message: reminderMessage.trim(),
                audience: 'expiring',
                channel: reminderChannel,
                recipientCount,
                sentAt: new Date().toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
            }
        })
        setNotifyModal(null)
        setSentToast(true)
        setTimeout(() => setSentToast(false), 2500)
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
            render: m => <span className="font-mono" style={{ fontWeight: 700 }}>{formatCurrency(m.amountPaid || 0, state.settings?.currency)}</span>,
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
                actions={sentToast ? <span className="tag tag-success">✓ Reminder sent</span> : null}
            />

            <StatGrid cols={2}>
                <Card
                    variant="interactive"
                    onClick={() => setActiveTab('expiring')}
                    style={{ cursor: 'pointer', border: activeTab === 'expiring' ? '2px solid var(--warning)' : undefined }}
                >
                    <h3 style={{ color: 'var(--warning)', marginBottom: 'var(--space-2)' }}>Expiring Soon ({EXPIRING_WINDOW_DAYS} days)</h3>
                    <div className="font-mono" style={{ fontSize: 'var(--text-3xl)', fontWeight: 800 }}>{expiringSoon.length}</div>
                    <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>{formatCurrency(totalExpiringAmount)} at risk</div>
                </Card>
                <Card
                    variant="interactive"
                    onClick={() => setActiveTab('overdue')}
                    style={{ cursor: 'pointer', border: activeTab === 'overdue' ? '2px solid var(--danger)' : undefined }}
                >
                    <h3 style={{ color: 'var(--danger)', marginBottom: 'var(--space-2)' }}>Overdue Payments</h3>
                    <div className="font-mono" style={{ fontSize: 'var(--text-3xl)', fontWeight: 800 }}>{overdue.length}</div>
                    <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>{formatCurrency(totalOverdueAmount)} pending</div>
                </Card>
            </StatGrid>

            <Card
                title={activeTab === 'expiring' ? 'Expiring Members' : 'Overdue Members'}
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
                        <button className="btn btn-primary btn-sm" onClick={handleRemindAll}>
                            <Bell size={15} /> Remind All
                        </button>
                    </>
                }
            >
                <DataTable columns={columns} data={displayList} emptyText="No members found." />
            </Card>

            <Modal isOpen={!!notifyModal} onClose={() => setNotifyModal(null)} title="Send Reminder">
                <div className="ui-form">
                    <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                        Sending reminder to:{' '}
                        <strong style={{ color: 'var(--text-primary)' }}>
                            {notifyModal === 'expiring' ? `${expiringSoon.length} expiring members` :
                             notifyModal === 'overdue' ? `${overdue.length} overdue members` :
                             notifyModal?.name}
                        </strong>
                    </p>
                    <FormField label="Channel">
                        <Select value={reminderChannel} onChange={e => setReminderChannel(e.target.value)}>
                            <option value="WhatsApp + SMS" disabled>WhatsApp + SMS (coming soon)</option>
                            <option>Push Notification</option>
                        </Select>
                    </FormField>
                    <FormField label="Message">
                        <textarea className="input" rows={4} value={reminderMessage} onChange={e => setReminderMessage(e.target.value)} />
                    </FormField>
                    <FormActions>
                        <button className="btn btn-secondary btn-sm" onClick={() => setNotifyModal(null)}>Cancel</button>
                        <button className="btn btn-primary btn-sm" onClick={handleSendReminder}>Send Reminder</button>
                    </FormActions>
                </div>
            </Modal>
        </PageContainer>
    )
}
