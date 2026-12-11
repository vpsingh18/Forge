import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'
import { getInitials, findCurrentMember, findCurrentTrainer } from '../utils/helpers'
import {
    LayoutDashboard, Users, Dumbbell, UtensilsCrossed,
    TrendingUp, Bell, UserCircle, Trophy,
    MessageSquare, CalendarCheck, Flame,
    ChartBar, Camera, Activity, CalendarDays, Key, Database, Settings
} from 'lucide-react'
import './Sidebar.css'

function buildMenuItems(role, state, user) {
    const trainerData = findCurrentTrainer(state.trainers, user)
    const memberData = findCurrentMember(state.members, user)
    const myMsgCount = state.messages.filter(m =>
        m.senderId === user?.id || m.receiverId === user?.id ||
        m.senderId === memberData?.id || m.receiverId === memberData?.id ||
        m.senderId === trainerData?.id || m.receiverId === trainerData?.id
    ).length

    const menus = {
        owner: [
            { section: 'Business' },
            { path: '/owner', icon: LayoutDashboard, label: 'Dashboard' },
            { path: '/owner/revenue', icon: TrendingUp, label: 'Revenue' },
            { path: '/owner/renewals', icon: Key, label: 'Renewals' },
            { path: '/owner/analytics', icon: ChartBar, label: 'Analytics' },
            { section: 'Management' },
            { path: '/owner/members', icon: Users, label: 'Members' },
            { path: '/owner/trainers', icon: Dumbbell, label: 'Trainers' },
            { path: '/owner/schedule', icon: CalendarDays, label: 'Schedule' },
            { path: '/owner/notifications', icon: Bell, label: 'Notifications' },
            { path: '/owner/migration', icon: Database, label: 'Data Migration' },
            { section: 'System' },
            { path: '/owner/settings', icon: Settings, label: 'Settings' },
            { path: '/owner/profile', icon: UserCircle, label: 'Profile' },
        ],
        trainer: [
            { path: '/trainer', icon: LayoutDashboard, label: 'Dashboard' },
            { path: '/trainer/clients', icon: Users, label: 'My Clients' },
            { path: '/trainer/workout-builder', icon: Dumbbell, label: 'Workout Plans' },
            { path: '/trainer/diet-builder', icon: UtensilsCrossed, label: 'Diet Charts' },
            { path: '/trainer/progress', icon: TrendingUp, label: 'Progress' },
            { path: '/trainer/photos', icon: Camera, label: 'Photos' },
            { path: '/trainer/messages', icon: MessageSquare, label: 'Messages', badge: myMsgCount > 0 ? String(myMsgCount) : undefined },
            { path: '/trainer/profile', icon: UserCircle, label: 'Profile' },
        ],
        member: [
            { path: '/member', icon: LayoutDashboard, label: 'Dashboard' },
            { path: '/member/workout-log', icon: Dumbbell, label: 'Workouts' },
            { path: '/member/calories', icon: Activity, label: 'Calories' },
            { path: '/member/diet', icon: UtensilsCrossed, label: 'Diet Plan' },
            { path: '/member/attendance', icon: CalendarCheck, label: 'Attendance' },
            { path: '/member/progress', icon: TrendingUp, label: 'Progress' },
            { path: '/member/book', icon: CalendarDays, label: 'Book' },
            { path: '/member/leaderboard', icon: Trophy, label: 'Leaderboard', badgeText: 'LIVE', badgeType: 'danger' },
            { path: '/member/challenges', icon: Flame, label: 'Challenges' },
            { path: '/member/messages', icon: MessageSquare, label: 'Messages', badge: myMsgCount > 0 ? String(myMsgCount) : undefined },
            { path: '/member/profile', icon: UserCircle, label: 'Profile' }
        ]
    }

    return menus[role] || []
}

export default function Sidebar() {
    const { user } = useAuth()
    const { state } = useApp()
    const navigate = useNavigate()
    const items = buildMenuItems(user?.role, state, user)

    // For member: look up assigned trainer from state
    const memberData = user?.role === 'member' ? findCurrentMember(state.members, user) : null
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
                                `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`
                            }
                        >
                            <div className="sidebar-link-content">
                                <item.icon size={18} />
                                <span>{item.label}</span>
                            </div>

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
            </nav>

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
                    <button className="btn btn-secondary btn-sm" style={{ width: '100%', marginTop: 8 }} onClick={() => navigate('/member/messages')}>
                        <MessageSquare size={12} /> Message Trainer
                    </button>
                </div>
            )}
        </aside>
    )
}
