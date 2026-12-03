import { useState, useRef, useEffect, useMemo } from 'react'
import { Search, Bell, Users, Star, Flame, LogOut, User } from 'lucide-react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'
import { getInitials, findCurrentMember, findCurrentTrainer, daysUntil } from '../utils/helpers'
import './TopBar.css'

export default function TopBar() {
    const { user, logout } = useAuth()
    const navigate = useNavigate()
    const location = useLocation()
    const { state } = useApp()
    const [profileOpenPath, setProfileOpenPath] = useState(null)
    const [notifOpenPath, setNotifOpenPath] = useState(null)
    const isProfileOpen = profileOpenPath === location.pathname
    const notifOpen = notifOpenPath === location.pathname
    const profileRef = useRef(null)
    const notifRef = useRef(null)

    const memberCount = state.members.length
    const trainerData = findCurrentTrainer(state.trainers, user)
    const memberData = findCurrentMember(state.members, user)

    const visibleNotifications = useMemo(() => {
        const list = state.notifications || []
        if (user?.role === 'owner') return list
        if (user?.role === 'trainer') return list.filter(n => n.audience === 'trainers' || n.audience === 'all')
        if (user?.role === 'member') {
            const isPt = memberData?.membershipType === 'pt'
            const isExpiring = memberData?.expiryDate && daysUntil(memberData.expiryDate) <= 30
            return list.filter(n =>
                n.audience === 'all' ||
                (n.audience === 'pt' && isPt) ||
                (n.audience === 'expiring' && isExpiring)
            )
        }
        return list
    }, [state.notifications, user?.role, memberData])

    // Close dropdowns when clicking outside or pressing Escape
    useEffect(() => {
        function handleClickOutside(e) {
            if (profileRef.current && !profileRef.current.contains(e.target)) {
                setProfileOpenPath(null)
            }
            if (notifRef.current && !notifRef.current.contains(e.target)) {
                setNotifOpenPath(null)
            }
        }
        function handleKeyDown(e) {
            if (e.key === 'Escape') {
                setProfileOpenPath(null)
                setNotifOpenPath(null)
            }
        }
        document.addEventListener('mousedown', handleClickOutside, true)
        document.addEventListener('keydown', handleKeyDown)
        return () => {
            document.removeEventListener('mousedown', handleClickOutside, true)
            document.removeEventListener('keydown', handleKeyDown)
        }
    }, [])

    function handleProfileActions() {
        setProfileOpenPath(null)
        const role = user?.role || 'member'
        navigate(`/${role}/profile`)
    }

    function handleLogout() {
        setProfileOpenPath(null)
        logout()
        navigate('/login')
    }

    return (
        <header className="topbar">
            {/* Logo and Module Pill */}
            <div className="topbar-brand">
                <span className="logo-text text-gradient">FORGE.</span>
                {/* <span className="module-pill">{moduleName}</span> */}
            </div>

            <div className="topbar-search">
                <Search size={18} className="topbar-search-icon" />
                <input
                    type="text"
                    className="input topbar-search-input"
                    placeholder="Search members, workouts, reports..."
                />
            </div>

            <div className="topbar-actions">
                <div className="topbar-stat-pill">
                    {user?.role === 'trainer' ? (
                        <><Star size={14} className="stat-icon" /> Rated {trainerData?.rating || '—'}</>
                    ) : user?.role === 'member' ? (
                        <><Flame size={14} className="stat-icon" /> {memberData?.streak || 0}-day streak</>
                    ) : (
                        <><Users size={14} className="stat-icon" /> {memberCount} Members</>
                    )}
                </div>

                {/* Notifications Bell */}
                <div ref={notifRef} style={{ position: 'relative' }}>
                    <button
                        className="topbar-icon-btn"
                        aria-label="Notifications"
                        onClick={() => {
                            setProfileOpenPath(null)
                            setNotifOpenPath(prev => (prev === location.pathname ? null : location.pathname))
                        }}
                        style={{ position: 'relative' }}
                    >
                        <Bell size={20} />
                        {visibleNotifications.length > 0 && (
                            <span style={{
                                position: 'absolute', top: 4, right: 4, width: 8, height: 8,
                                borderRadius: '50%', background: 'var(--accent)'
                            }} />
                        )}
                    </button>

                    {notifOpen && (
                        <div className="topbar-dropdown" style={{ width: 300, maxHeight: 340, overflowY: 'auto' }}>
                            <div className="topbar-dropdown-header" style={{ justifyContent: 'space-between' }}>
                                <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Notifications</span>
                                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{visibleNotifications.length}</span>
                            </div>
                            <div className="topbar-dropdown-divider" />
                            {visibleNotifications.length === 0 ? (
                                <div style={{ padding: 16, fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
                                    No notifications yet.
                                </div>
                            ) : (
                                visibleNotifications.slice(0, 8).map(n => (
                                    <div key={n.id} style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 2 }}>
                                            <strong style={{ fontSize: 12 }}>{n.title}</strong>
                                            <span style={{ fontSize: 10, color: 'var(--text-muted)', flexShrink: 0 }}>{n.sentAt}</span>
                                        </div>
                                        <p style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{n.message}</p>
                                    </div>
                                ))
                            )}
                        </div>
                    )}
                </div>

                <div className="topbar-user" ref={profileRef}>
                    <button
                        type="button"
                        className="topbar-avatar"
                        aria-label="Profile menu"
                        aria-expanded={isProfileOpen}
                        onClick={() => {
                            setNotifOpenPath(null)
                            setProfileOpenPath(prev => (prev === location.pathname ? null : location.pathname))
                        }}
                    >
                        {getInitials(user?.name || 'U')}
                    </button>

                    {isProfileOpen && (
                        <div className="topbar-profile-dropdown">
                            <div className="topbar-profile-header">
                                <span className="topbar-dropdown-name">{user?.name || 'User'}</span>
                                <span className="topbar-dropdown-email">{user?.email || 'user@example.com'}</span>
                            </div>
                            <div className="topbar-dropdown-divider" />
                            <button type="button" className="topbar-dropdown-item" onClick={handleProfileActions}>
                                <User size={16} /> Profile Actions
                            </button>
                            <button type="button" className="topbar-dropdown-item topbar-logout-item" onClick={handleLogout}>
                                <LogOut size={16} /> Logout
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </header>
    )
}
