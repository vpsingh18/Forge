import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'
import { getInitials, findCurrentMember, findCurrentTrainer } from '../utils/helpers'
import {
    LayoutDashboard, Users, Dumbbell, UtensilsCrossed,
    TrendingUp, Bell, Trophy,
    MessageSquare, CalendarCheck, Flame,
    ChartBar, Camera, Activity, CalendarDays, Key, Database, LayoutGrid, UserPlus, FileText,
    Building2, CreditCard
} from 'lucide-react'
import './Sidebar.css'

function readSeenMessageIds(storageKey) {
    try {
        const raw = localStorage.getItem(storageKey)
        const parsed = raw ? JSON.parse(raw) : []
        return new Set(Array.isArray(parsed) ? parsed : [])
    } catch {
        return new Set()
    }
}

function buildMenuItems(role, hasUnreadReply) {
    const menus = {
        admin: [
            { path: '/admin', icon: LayoutDashboard, label: 'Dashboard', short: 'Home', primary: true },
            { path: '/admin/gyms', icon: Building2, label: 'Gyms', primary: true },
            { path: '/admin/billing', icon: CreditCard, label: 'Billing', primary: true },
        ],
        owner: [
            { section: 'Business' },
            { path: '/owner', icon: LayoutDashboard, label: 'Dashboard', short: 'Home', primary: true },
            { path: '/owner/revenue', icon: TrendingUp, label: 'Revenue', primary: true },
            { path: '/owner/renewals', icon: Key, label: 'Renewals' },
            { path: '/owner/analytics', icon: ChartBar, label: 'Analytics' },
            { path: '/owner/reports', icon: FileText, label: 'Reports' },
            { path: '/owner/attendance', icon: CalendarCheck, label: 'Attendance' },
            { section: 'Management' },
            { path: '/owner/leads', icon: UserPlus, label: 'Leads' },
            { path: '/owner/members', icon: Users, label: 'Members', primary: true },
            { path: '/owner/trainers', icon: Dumbbell, label: 'Trainers' },
            { path: '/owner/schedule', icon: CalendarDays, label: 'Schedule', primary: true },
            { path: '/owner/notifications', icon: Bell, label: 'Notifications' },
            { path: '/owner/challenges', icon: Flame, label: 'Challenges' },
            { path: '/owner/migration', icon: Database, label: 'Data Migration' },
        ],
        trainer: [
            { path: '/trainer', icon: LayoutDashboard, label: 'Dashboard', short: 'Home', primary: true },
            { path: '/trainer/members', icon: Users, label: 'My Members', short: 'Members', primary: true },
            { path: '/trainer/leads', icon: UserPlus, label: 'Leads' },
            { path: '/trainer/workout-builder', icon: Dumbbell, label: 'Workout Plans', short: 'Plans', primary: true },
            { path: '/trainer/diet-builder', icon: UtensilsCrossed, label: 'Diet Charts' },
            { path: '/trainer/progress', icon: TrendingUp, label: 'Progress' },
            { path: '/trainer/photos', icon: Camera, label: 'Photos' },
            { path: '/trainer/messages', icon: MessageSquare, label: 'Messages', hasDot: hasUnreadReply, primary: true },
        ],
        member: [
            { path: '/member', icon: LayoutDashboard, label: 'Dashboard', short: 'Home', primary: true },
            { path: '/member/workout-log', icon: Dumbbell, label: 'Workouts', primary: true },
            { path: '/member/calories', icon: Activity, label: 'Calories' },
            { path: '/member/diet', icon: UtensilsCrossed, label: 'Diet Plan' },
            { path: '/member/attendance', icon: CalendarCheck, label: 'Attendance', short: 'Check-in', primary: true },
            { path: '/member/progress', icon: TrendingUp, label: 'Progress' },
            { path: '/member/book', icon: CalendarDays, label: 'PT Sessions' },
            { path: '/member/leaderboard', icon: Trophy, label: 'Leaderboard', badgeText: 'LIVE', badgeType: 'danger' },
            { path: '/member/challenges', icon: Flame, label: 'Challenges' },
            { path: '/member/messages', icon: MessageSquare, label: 'Messages', hasDot: hasUnreadReply, primary: true },
        ]
    }

    return menus[role] || []
}

export default function Sidebar() {
    const { user } = useAuth()
    const { state } = useApp()
    const location = useLocation()

    const trainerData = user?.role === 'trainer' ? findCurrentTrainer(state.trainers, user) : null
    const memberData = user?.role === 'member' ? findCurrentMember(state.members, user) : null

    const myIds = useMemo(() => {
        if (user?.role === 'trainer') {
            return new Set([user?.id, trainerData?.id, trainerData?.profileId].filter(Boolean))
        }
        if (user?.role === 'member') {
            return new Set([user?.id, memberData?.id, memberData?.profileId].filter(Boolean))
        }
        return new Set()
    }, [user?.role, user?.id, trainerData?.id, trainerData?.profileId, memberData?.id, memberData?.profileId])

    const incomingMessages = useMemo(() => {
        if (myIds.size === 0) return []
        return state.messages.filter(m => myIds.has(m.receiverId) && !myIds.has(m.senderId))
    }, [state.messages, myIds])

    const messagesPath = user?.role === 'trainer' ? '/trainer/messages' : user?.role === 'member' ? '/member/messages' : ''
    const isOnMessagesPage = Boolean(messagesPath && location.pathname === messagesPath)
    const storageKey = `forge_seen_msgs_${user?.id || user?.role || 'guest'}`

    useEffect(() => {
        if (!isOnMessagesPage || incomingMessages.length === 0) return
        try {
            const seen = readSeenMessageIds(storageKey)
            let changed = false
            incomingMessages.forEach(m => {
                if (m.id && !seen.has(m.id)) {
                    seen.add(m.id)
                    changed = true
                }
            })
            if (changed) {
                localStorage.setItem(storageKey, JSON.stringify([...seen]))
            }
        } catch {
            // ignore storage errors
        }
    }, [isOnMessagesPage, incomingMessages, storageKey])

    const hasUnreadReply = useMemo(() => {
        if (isOnMessagesPage || incomingMessages.length === 0) return false
        const seen = readSeenMessageIds(storageKey)
        return incomingMessages.some(m => m.id && !seen.has(m.id))
    }, [isOnMessagesPage, incomingMessages, storageKey])

    const items = buildMenuItems(user?.role, hasUnreadReply)
    const moreItems = items.filter(i => i.path && !i.primary)
    const moreActive = moreItems.some(i => location.pathname === i.path)

    // Phone "More" sheet; tied to the path so it closes on navigation
    const [moreOpenPath, setMoreOpenPath] = useState(null)
    const moreOpen = moreOpenPath === location.pathname
    useEffect(() => {
        if (!moreOpen) return
        const onKey = e => { if (e.key === 'Escape') setMoreOpenPath(null) }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
    }, [moreOpen])

    const myTrainer = memberData?.trainerId ? state.trainers.find(t => t.id === memberData.trainerId) : null

    return (
        <aside className="sidebar">
            <nav className="sidebar-nav">
                {items.map((item, index) => {
                    if (item.section) {
                        return (
                            <div key={`section-${index}`} className="sidebar-section">
                                {item.section}
                            </div>
                        )
                    }

                    return (
                        <NavLink
                            key={item.path}
                            to={item.path}
                            end={item.path === `/${user?.role}`}
                            className={({ isActive }) =>
                                `sidebar-link ${isActive ? 'sidebar-link-active' : ''} ${item.primary ? '' : 'sidebar-link--secondary'}`
                            }
                        >
                            <div className="sidebar-link-content">
                                <item.icon size={18} />
                                <span className="sidebar-label">{item.label}</span>
                                <span className="sidebar-label-short">{item.short || item.label}</span>
                            </div>

                            {item.hasDot && (
                                <span className="sidebar-dot" aria-label="New message" />
                            )}
                            {item.badge && (
                                <span className="sidebar-badge">{item.badge}</span>
                            )}
                            {item.badgeText && (
                                <span className={`tag tag-${item.badgeType || 'info'} sidebar-tag`}>
                                    {item.badgeText}
                                </span>
                            )}
                        </NavLink>
                    )
                })}

                {moreItems.length > 0 && (
                    <button
                        type="button"
                        className={`sidebar-link sidebar-more-btn ${moreActive || moreOpen ? 'sidebar-link-active' : ''}`}
                        aria-expanded={moreOpen}
                        onClick={() => setMoreOpenPath(moreOpen ? null : location.pathname)}
                    >
                        <div className="sidebar-link-content">
                            <LayoutGrid size={18} />
                            <span className="sidebar-label-short">More</span>
                        </div>
                    </button>
                )}
            </nav>

            {/* Portalled: the tab bar's backdrop-filter would otherwise trap this fixed overlay inside it */}
            {moreOpen && createPortal(
                <div className={`sidebar-sheet-overlay theme-${user?.role}`} onClick={() => setMoreOpenPath(null)}>
                    <div className="sidebar-sheet" role="dialog" aria-label="More pages" onClick={e => e.stopPropagation()}>
                        <span className="sidebar-sheet-handle" />
                        <div className="sidebar-sheet-grid">
                            {moreItems.map(item => (
                                <NavLink
                                    key={item.path}
                                    to={item.path}
                                    className={({ isActive }) => `sidebar-sheet-item ${isActive ? 'sidebar-sheet-item--active' : ''}`}
                                >
                                    <span className="sidebar-sheet-icon"><item.icon size={20} /></span>
                                    <span>{item.label}</span>
                                    {item.badgeText && <span className={`tag tag-${item.badgeType || 'info'} sidebar-sheet-tag`}>{item.badgeText}</span>}
                                </NavLink>
                            ))}
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {user?.role === 'member' && myTrainer && (
                <div className="sidebar-assigned-staff">
                    <p style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Your Trainer</p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--bg-input)', padding: 12, borderRadius: 12 }}>
                        <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--accent)', color: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>{getInitials(myTrainer.name)}</div>
                        <div>
                            <p style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{myTrainer.name}</p>
                            <p style={{ fontSize: 10, color: 'var(--success)' }}>● {myTrainer.status === 'active' ? 'Active now' : 'Offline'}</p>
                        </div>
                    </div>
                </div>
            )}
        </aside>
    )
}
