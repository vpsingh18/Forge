import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { daysUntil, generateUuid } from '../../utils/helpers'
import { Bell, Send, Users, CheckCircle2, Clock } from 'lucide-react'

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
        message: 'Your weekly body composition check-in is due. Reserve a slot with your trainer in Book Sessions.',
    },
]

export default function Notifications() {
    const { state, dispatch } = useApp()
    const [audience, setAudience] = useState('all')
    const [channel, setChannel] = useState('Push Notification')
    const [title, setTitle] = useState('')
    const [message, setMessage] = useState('')
    const [sentToast, setSentToast] = useState(false)

    const recipientCount = useMemo(() => {
        if (audience === 'all') return state.members.length
        if (audience === 'pt') return state.members.filter(m => m.membershipType === 'pt').length
        if (audience === 'expiring') {
            return state.members.filter(m => m.expiryDate && daysUntil(m.expiryDate) <= 30).length
        }
        if (audience === 'trainers') return state.trainers.length
        return 0
    }, [audience, state.members, state.trainers])

    const applyTemplate = (tpl) => {
        setAudience(tpl.audience)
        setTitle(tpl.title)
        setMessage(tpl.message)
    }

    const handleSend = (e) => {
        e.preventDefault()
        if (!title.trim() || !message.trim()) return

        dispatch({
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
        })

        setTitle('')
        setMessage('')
        setSentToast(true)
        setTimeout(() => setSentToast(false), 2500)
    }

    const audienceLabel = {
        all: 'All Members',
        expiring: 'Expiring / Overdue',
        pt: 'PT Members',
        trainers: 'All Trainers',
    }

    return (
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            <div className="page-header">
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>PUSH</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>NOTIFICATIONS</span>
                    </h1>
                    <p className="od-sub">Broadcast announcements, renewal nudges, and challenge alerts</p>
                </div>
                {sentToast && (
                    <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <CheckCircle2 size={14} /> Broadcast sent to {recipientCount} recipients
                    </span>
                )}
            </div>

            <div className="grid-2" style={{ alignItems: 'start' }}>
                {/* Composer */}
                <form className="card-flat" onSubmit={handleSend} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <h3 style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Bell size={18} color="var(--accent)" /> Compose Broadcast
                        </h3>
                        <span className="tag tag-info" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Users size={12} /> {recipientCount} recipients
                        </span>
                    </div>

                    {/* Quick Templates */}
                    <div>
                        <label className="rev-fg-label" style={{ display: 'block', marginBottom: 6 }}>Quick Templates</label>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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
                    </div>

                    <div className="grid-2">
                        <div className="rev-fg">
                            <label className="rev-fg-label">Audience</label>
                            <select className="input" value={audience} onChange={e => setAudience(e.target.value)}>
                                <option value="all">All Members ({state.members.length})</option>
                                <option value="expiring">Expiring / Overdue</option>
                                <option value="pt">PT Members Only</option>
                                <option value="trainers">Trainers ({state.trainers.length})</option>
                            </select>
                        </div>
                        <div className="rev-fg">
                            <label className="rev-fg-label">Channel</label>
                            <select className="input" value={channel} onChange={e => setChannel(e.target.value)}>
                                <option>Push Notification</option>
                                <option>WhatsApp + SMS</option>
                                <option>Email</option>
                            </select>
                        </div>
                    </div>

                    <div className="rev-fg">
                        <label className="rev-fg-label">Title</label>
                        <input
                            className="input"
                            placeholder="e.g. Weekend Maintenance Notice"
                            value={title}
                            onChange={e => setTitle(e.target.value)}
                            required
                        />
                    </div>

                    <div className="rev-fg">
                        <label className="rev-fg-label">Message</label>
                        <textarea
                            className="input"
                            rows={4}
                            placeholder="Write your announcement..."
                            value={message}
                            onChange={e => setMessage(e.target.value)}
                            required
                        />
                    </div>

                    <button type="submit" className="btn btn-primary" disabled={!title.trim() || !message.trim()}>
                        <Send size={16} /> Send Broadcast
                    </button>
                </form>

                {/* History */}
                <div className="card-flat">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
                        <h3 style={{ fontWeight: 700 }}>Sent History</h3>
                        <span className="tag tag-info">{state.notifications.length} sent</span>
                    </div>

                    {state.notifications.length === 0 ? (
                        <div style={{ padding: 'var(--space-10)', textAlign: 'center', color: 'var(--text-muted)' }}>
                            No notifications sent in this session yet. Use the composer to send your first broadcast.
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                            {state.notifications.map(n => (
                                <div key={n.id} style={{ padding: 'var(--space-4)', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', borderLeft: '3px solid var(--accent)' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                        <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{n.title}</span>
                                        <span className="font-mono" style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                                            <Clock size={11} /> {n.sentAt}
                                        </span>
                                    </div>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginBottom: 8, lineHeight: 1.5 }}>{n.message}</p>
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <span className="tag tag-info">{audienceLabel[n.audience] || n.audience}</span>
                                        <span className="tag tag-success">{n.channel} · {n.recipientCount}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
