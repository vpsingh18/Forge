import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { daysUntil, generateUuid, EXPIRING_WINDOW_DAYS } from '../../utils/helpers'
import { useSaveStatus } from '../../hooks/useSaveStatus'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState, FormField, FormGrid, Select } from '../../components/ui'
import { Bell, Send, Users, CheckCircle2, Clock } from 'lucide-react'
import './Notifications.css'

const TEMPLATES = [
    {
        label: 'Renewal Reminder',
        audience: 'expiring',
        title: 'Membership Renewal Reminder',
        message: 'Hi! Your Forge Fitness membership is expiring soon. Renew this week to keep your workout streak alive!',
    },
    {
        label: 'Monthly Challenge',
        audience: 'all',
        title: 'New Monthly Challenge Live!',
        message: 'Join the Iron Week Streak challenge in the app and earn +250 bonus leaderboard points.',
    },
    {
        label: 'PT Check-in',
        audience: 'pt',
        title: 'Book Your Weekly PT Assessment',
        message: 'Your weekly body composition check-in is due. Ask your trainer to book a slot.',
    },
]

export default function Notifications() {
    const { state, dispatch } = useApp()
    const [audience, setAudience] = useState('all')
    const [channel, setChannel] = useState('Push Notification')
    const [title, setTitle] = useState('')
    const [message, setMessage] = useState('')
    const { saving, saved, track } = useSaveStatus()

    const recipientCount = useMemo(() => {
        if (audience === 'all') return state.members.length
        if (audience === 'pt') return state.members.filter(m => m.membershipType === 'pt').length
        if (audience === 'expiring') {
            return state.members.filter(m => m.expiryDate && daysUntil(m.expiryDate) <= EXPIRING_WINDOW_DAYS).length
        }
        if (audience === 'trainers') return state.trainers.length
        return 0
    }, [audience, state.members, state.trainers])

    // audience 'owner' marks alerts Forge sent to the owner; the bell shows them
    const sent = state.notifications.filter(n => n.audience !== 'owner')

    const applyTemplate = (tpl) => {
        setAudience(tpl.audience)
        setTitle(tpl.title)
        setMessage(tpl.message)
    }

    const handleSend = (e) => {
        e.preventDefault()
        if (saving || !title.trim() || !message.trim()) return

        track(dispatch({
            type: 'ADD_NOTIFICATION',
            payload: {
                id: generateUuid(),
                title: title.trim(),
                message: message.trim(),
                audience,
                channel,
                recipientCount,
                sentAt: new Date().toLocaleString('en-IN', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                }),
            }
        }), () => {
            // text typed while it was sending stays
            setTitle(current => (current === title ? '' : current))
            setMessage(current => (current === message ? '' : current))
        })
    }

    const audienceLabel = {
        all: 'All Members',
        expiring: 'Expiring / Overdue',
        pt: 'PT Members',
        trainers: 'All Trainers',
    }

    return (
        <PageContainer>
            <PageHeader
                title="Push"
                accentTitle="Notifications"
                subtitle="Broadcast announcements, renewal nudges, and challenge alerts"
                actions={
                    saved ? (
                        <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <CheckCircle2 size={14} /> Broadcast sent to {recipientCount} recipients
                        </span>
                    ) : null
                }
            />

            <div className="grid-2 notif-grid">
                <Card
                    as="form"
                    onSubmit={handleSend}
                    title={
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                            <Bell size={18} color="var(--accent)" /> Compose Broadcast
                        </span>
                    }
                    headerActions={
                        <span className="tag tag-info" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Users size={12} /> {recipientCount} recipients
                        </span>
                    }
                >
                    <div className="ui-form">
                        <FormField label="Quick Templates">
                            <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                                {TEMPLATES.map(tpl => (
                                    <button
                                        key={tpl.label}
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => applyTemplate(tpl)}
                                    >
                                        {tpl.label}
                                    </button>
                                ))}
                            </div>
                        </FormField>

                        <FormGrid cols={2}>
                            <FormField label="Audience">
                                <Select value={audience} onChange={e => setAudience(e.target.value)}>
                                    <option value="all">All Members ({state.members.length})</option>
                                    <option value="expiring">Expiring / Overdue</option>
                                    <option value="pt">PT Members Only</option>
                                    <option value="trainers">Trainers ({state.trainers.length})</option>
                                </Select>
                            </FormField>
                            <FormField label="Channel">
                                <Select value={channel} onChange={e => setChannel(e.target.value)}>
                                    <option>Push Notification</option>
                                    <option value="WhatsApp + SMS" disabled>WhatsApp + SMS (coming soon)</option>
                                    <option value="Email" disabled>Email (coming soon)</option>
                                </Select>
                            </FormField>
                        </FormGrid>

                        <FormField label="Title">
                            <input
                                className="input"
                                placeholder="e.g. Weekend Maintenance Notice"
                                value={title}
                                onChange={e => setTitle(e.target.value)}
                                required
                            />
                        </FormField>

                        <FormField label="Message">
                            <textarea
                                className="input"
                                rows={4}
                                placeholder="Write your announcement..."
                                value={message}
                                onChange={e => setMessage(e.target.value)}
                                required
                            />
                        </FormField>

                        <button type="submit" className="btn btn-primary btn-sm" disabled={saving || !title.trim() || !message.trim()}>
                            <Send size={16} /> Send Broadcast
                        </button>
                    </div>
                </Card>

                <div className="notif-history-col">
                    <Card
                        className="notif-history-card"
                        title="Sent History"
                        headerActions={<span className="tag tag-info">{sent.length} sent</span>}
                    >
                        {sent.length === 0 ? (
                            <div className="notif-history-list" style={{ justifyContent: 'center' }}>
                                <EmptyState
                                    variant="plain"
                                    compact
                                    description="No notifications sent in this session yet. Use the composer to send your first broadcast."
                                />
                            </div>
                        ) : (
                            <div className="notif-history-list">
                                {sent.map(n => (
                                    <div key={n.id} style={{ padding: 'var(--space-4)', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', borderLeft: '3px solid var(--accent)', flexShrink: 0 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                            <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{n.title}</span>
                                            <span className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                                                <Clock size={11} /> {n.sentAt}
                                            </span>
                                        </div>
                                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginBottom: 'var(--space-2)', lineHeight: 1.5 }}>{n.message}</p>
                                        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                                            <span className="tag tag-info">{state.members.find(m => m.id === n.memberId)?.name || audienceLabel[n.audience] || n.audience}</span>
                                            <span className="tag tag-success">{n.channel} · {n.recipientCount}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>
                </div>
            </div>
        </PageContainer>
    )
}
