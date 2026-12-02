import { useState, useRef, useEffect, useMemo } from 'react'
import { Search, Settings, Bell, Users, Star, Flame, LogOut, User, RefreshCw } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'
import { getInitials, findCurrentMember, findCurrentTrainer, daysUntil } from '../utils/helpers'
import './TopBar.css'

export default function TopBar() {
    const { user, logout } = useAuth()
    const navigate = useNavigate()
    const { state, isSyncing, refreshData } = useApp()
    const [isProfileOpen, setIsProfileOpen] = useState(false)
    const [dropdownOpen, setDropdownOpen] = useState(false)
    const [notifOpen, setNotifOpen] = useState(false)
    const dropdownRef = useRef(null)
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

    // Close dropdowns on outside click
    useEffect(() => {
        function handleClickOutside(e) {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
                setDropdownOpen(false)
            }
            if (notifRef.current && !notifRef.current.contains(e.target)) {
                setNotifOpen(false)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    function handleLogout() {
        setDropdownOpen(false)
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

                {/* Sync refresh button */}
                <button
                    className="topbar-icon-btn"
                    aria-label="Sync data"
                    title="Sync latest data"
                    onClick={() => refreshData({ silent: false })}
                >
                    <RefreshCw size={18} style={isSyncing ? { animation: 'spin 1s linear infinite' } : undefined} />
                </button>

                {/* Notifications Bell */}
                <div ref={notifRef} style={{ position: 'relative' }}>
                    <button
                        className="topbar-icon-btn"
                        aria-label="Notifications"
                        onClick={() => setNotifOpen(o => !o)}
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

                {/* Settings icon with dropdown */}
                <div ref={dropdownRef} style={{ position: 'relative' }}>
                    <button
                        className="topbar-icon-btn"
                        aria-label="Settings"
                        onClick={() => setDropdownOpen(o => !o)}
                    >
                        <Settings size={20} />
                    </button>

                    {dropdownOpen && (
                        <div className="topbar-dropdown">
                            <div className="topbar-dropdown-header">
                                <div className="topbar-avatar" style={{ width: 36, height: 36, fontSize: 13 }}>
                                    {getInitials(user?.name || 'U')}
                                </div>
                                <div>
                                    <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{user?.name}</p>
                                    <p style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'capitalize' }}>{user?.role}</p>
                                </div>
                            </div>
                            <div className="topbar-dropdown-divider" />
                            {user?.role === 'owner' && (
                                <button className="topbar-dropdown-item" onClick={() => {
                                    setDropdownOpen(false)
                                    navigate('/owner/settings')
                                }}>
                                    <Settings size={15} />
                                    Settings
                                </button>
                            )}
                            {user?.role === 'member' && (
                                <button className="topbar-dropdown-item" onClick={() => {
                                    setDropdownOpen(false)
                                    navigate('/member/profile')
                                }}>
                                    <User size={15} />
                                    My Profile
                                </button>
                            )}
                            <button className="topbar-dropdown-item topbar-dropdown-danger" onClick={handleLogout}>
                                <LogOut size={15} />
                                Logout
                            </button>
                        </div>
                    )}
                </div>

                <div className="topbar-user" onClick={() => setIsProfileOpen(!isProfileOpen)}>
                    <div className="topbar-avatar">
                        {getInitials(user?.name || 'U')}
                    </div>

                    {isProfileOpen && (
                        <div className="topbar-profile-dropdown">
                            <div className="topbar-dropdown-header">
                                <span className="topbar-dropdown-name">{user?.name || 'User'}</span>
                                <span className="topbar-dropdown-email">{user?.email || 'user@example.com'}</span>
                            </div>
                            <div className="topbar-dropdown-divider" />
                            <button className="topbar-dropdown-item">
                                <User size={16} /> Profile Actions
                            </button>
                            <button className="topbar-dropdown-item topbar-logout-item" onClick={handleLogout}>
                                <LogOut size={16} /> Logout
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </header>
    )
}
