import { useState, useRef, useEffect, useMemo } from 'react'
import {
    Search, Bell, UserPlus, Users, Star, Flame, LogOut, User, X,
    LayoutDashboard, TrendingUp, Key, ChartBar, Dumbbell,
    CalendarDays, Database, Settings, UtensilsCrossed,
    Camera, MessageSquare, Activity, CalendarCheck, Trophy,
    UserCircle, ArrowRight, FileText, Building2, CreditCard, Sun, Moon
} from 'lucide-react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'
import { useTheme } from '../hooks/useTheme'
import { getInitials, findCurrentMember, findCurrentTrainer, daysUntil, formatDate, formatTime12, todayISO, sessionDisplay, EXPIRING_WINDOW_DAYS } from '../utils/helpers'
import { weeklyProgress } from '../utils/goals'
import './TopBar.css'

const ROLE_PAGES = {
    admin: [
        { label: 'Dashboard', keywords: 'home overview kpi revenue mrr', path: '/admin', icon: LayoutDashboard },
        { label: 'Gyms', keywords: 'add gym owners member limit founding', path: '/admin/gyms', icon: Building2 },
        { label: 'Billing', keywords: 'payments trials read-only subscriptions', path: '/admin/billing', icon: CreditCard },
        { label: 'Settings', keywords: 'theme password account', path: '/admin/settings', icon: Settings },
    ],
    owner: [
        { label: 'Dashboard Overview', keywords: 'home business overview kpi', path: '/owner', icon: LayoutDashboard },
        { label: 'Revenue & Invoices', keywords: 'payments csv export receipts money', path: '/owner/revenue', icon: TrendingUp },
        { label: 'Membership Renewals', keywords: 'expiring overdue reminders', path: '/owner/renewals', icon: Key },
        { label: 'Gym Analytics', keywords: 'heatmap footfall peak hours performance', path: '/owner/analytics', icon: ChartBar },
        { label: 'Reports', keywords: 'at-risk inactive dues collections retention churn engagement export', path: '/owner/reports', icon: FileText },
        { label: 'Members Directory', keywords: 'roster plans pt regular', path: '/owner/members', icon: Users },
        { label: 'Leads', keywords: 'enquiries follow-ups trials pipeline', path: '/owner/leads', icon: UserPlus },
        { label: 'Trainers Team', keywords: 'coaches staff certifications', path: '/owner/trainers', icon: Dumbbell },
        { label: 'PT Schedule', keywords: 'sessions bookings appointments', path: '/owner/schedule', icon: CalendarDays },
        { label: 'Push Notifications', keywords: 'broadcast announcements alerts', path: '/owner/notifications', icon: Bell },
        { label: 'Gym Challenges', keywords: 'streak goals badges points rewards', path: '/owner/challenges', icon: Flame },
        { label: 'Data Migration', keywords: 'import csv json bulk upload', path: '/owner/migration', icon: Database },
        { label: 'System Settings', keywords: 'gym name currency theme tiers logo', path: '/owner/settings', icon: Settings },
        { label: 'My Profile', keywords: 'account admin details', path: '/owner/profile', icon: UserCircle },
    ],
    trainer: [
        { label: 'Trainer Hub', keywords: 'dashboard overview attendance sessions', path: '/trainer', icon: LayoutDashboard },
        { label: 'My Members', keywords: 'members body composition program', path: '/trainer/members', icon: Users },
        { label: 'Leads', keywords: 'enquiries follow-ups trials pipeline', path: '/trainer/leads', icon: UserPlus },
        { label: 'Workout Plans', keywords: 'builder exercises sets reps', path: '/trainer/workout-builder', icon: Dumbbell },
        { label: 'Diet Charts', keywords: 'nutrition meals calories macros', path: '/trainer/diet-builder', icon: UtensilsCrossed },
        { label: 'Progress Tracking', keywords: 'measurements trends weight body fat', path: '/trainer/progress', icon: TrendingUp },
        { label: 'Progress Photos', keywords: 'gallery check-in images', path: '/trainer/photos', icon: Camera },
        { label: 'Messages', keywords: 'chat members inbox', path: '/trainer/messages', icon: MessageSquare },
        { label: 'My Profile', keywords: 'account specialization coach', path: '/trainer/profile', icon: UserCircle },
    ],
    member: [
        { label: 'Member Dashboard', keywords: 'home overview streak workout', path: '/member', icon: LayoutDashboard },
        { label: 'Workout Log', keywords: 'exercises sets reps checklist', path: '/member/workout-log', icon: Dumbbell },
        { label: 'Calories Burnt', keywords: 'met energy expenditure kcal', path: '/member/calories', icon: Activity },
        { label: 'Diet Plan', keywords: 'meals nutrition protein carbs', path: '/member/diet', icon: UtensilsCrossed },
        { label: 'Attendance & QR', keywords: 'check-in pass qr code', path: '/member/attendance', icon: CalendarCheck },
        { label: 'My Progress', keywords: 'weight body fat muscle chart', path: '/member/progress', icon: TrendingUp },
        { label: 'PT Sessions', keywords: 'pt trainer schedule appointment', path: '/member/book', icon: CalendarDays },
        { label: 'Leaderboard', keywords: 'ranking points top members', path: '/member/leaderboard', icon: Trophy },
        { label: 'Challenges', keywords: 'streak goals badges points', path: '/member/challenges', icon: Flame },
        { label: 'Messages', keywords: 'chat trainer', path: '/member/messages', icon: MessageSquare },
        { label: 'My Profile', keywords: 'account badges weight height', path: '/member/profile', icon: UserCircle },
    ],
}

function readIdSet(key) {
    try {
        const v = JSON.parse(localStorage.getItem(key))
        return Array.isArray(v) ? new Set(v) : null
    } catch {
        return null
    }
}

function readNotifStore(key) {
    try {
        const v = JSON.parse(localStorage.getItem(key))
        return { seen: Array.isArray(v?.seen) ? v.seen : [], cleared: Array.isArray(v?.cleared) ? v.cleared : [] }
    } catch {
        return { seen: [], cleared: [] }
    }
}

export default function TopBar() {
    const { user, logout } = useAuth()
    const navigate = useNavigate()
    const location = useLocation()
    const { state, dispatch } = useApp()
    const { theme, setThemePref } = useTheme()

    const [profileOpenPath, setProfileOpenPath] = useState(null)
    const [notifOpenPath, setNotifOpenPath] = useState(null)
    const [searchQuery, setSearchQuery] = useState('')
    const [searchFocused, setSearchFocused] = useState(false)
    const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
    const [activeResultIdx, setActiveResultIdx] = useState(0)

    const isProfileOpen = profileOpenPath === location.pathname
    const notifOpen = notifOpenPath === location.pathname
    const profileRef = useRef(null)
    const notifRef = useRef(null)
    const searchRef = useRef(null)
    const searchInputRef = useRef(null)
    const mobileInputRef = useRef(null)

    const role = user?.role || 'member'
    const memberCount = state.members.length
    const trainerData = findCurrentTrainer(state.trainers, user)
    const memberData = findCurrentMember(state.members, user)

    const visibleNotifications = useMemo(() => {
        const list = state.notifications || []
        if (role === 'owner') return list
        if (role === 'trainer') return list.filter(n => n.audience === 'trainers' || n.audience === 'all')
        if (role === 'member') {
            const isPt = memberData?.membershipType === 'pt'
            const isExpiring = memberData?.expiryDate && daysUntil(memberData.expiryDate) <= EXPIRING_WINDOW_DAYS
            return list.filter(n =>
                n.audience === 'all' ||
                (n.audience === 'pt' && isPt) ||
                (n.audience === 'expiring' && isExpiring)
            )
        }
        return list
    }, [state.notifications, role, memberData])

    // Seen / cleared notification ids, per user on this device (notifications are shared broadcasts, so nothing is deleted)
    const notifKey = `forge_notif_${user?.id || role}`
    const [notifStore, setNotifStore] = useState(() => readNotifStore(notifKey))
    const [notifStoreKey, setNotifStoreKey] = useState(notifKey)
    if (notifStoreKey !== notifKey) {
        setNotifStoreKey(notifKey)
        setNotifStore(readNotifStore(notifKey))
    }
    const saveNotifStore = (next) => {
        setNotifStore(next)
        try { localStorage.setItem(notifKey, JSON.stringify(next)) } catch { /* ignore storage errors */ }
    }

    // Unread chat messages, one entry per sender. "Read" uses the same per-device stores as the Messages pages:
    // trainers per chat (forge_seen_chat_*), members by visiting Messages (forge_seen_msgs_*, kept by the Sidebar).
    const messageNotifications = (() => {
        if (role !== 'trainer' && role !== 'member') return []
        const me = role === 'trainer' ? trainerData : memberData
        const myIds = new Set([me?.profileId, me?.id, user?.id].filter(Boolean))
        if (myIds.size === 0) return []
        const sidebarKey = `forge_seen_msgs_${user?.id || role}`
        const seen = (role === 'trainer' && readIdSet(`forge_seen_chat_${user?.id || 'guest'}`)) || readIdSet(sidebarKey) || new Set()
        const people = role === 'trainer' ? state.members : state.trainers
        const bySender = new Map()
        state.messages.forEach(m => {
            if (!m.id || !myIds.has(m.receiverId) || myIds.has(m.senderId) || seen.has(m.id)) return
            const person = people.find(p => p.id === m.senderId || p.profileId === m.senderId)
            if (!person) return
            const entry = bySender.get(person.id) || { person, count: 0, last: m }
            entry.count += 1
            entry.last = m
            bySender.set(person.id, entry)
        })
        return [...bySender.values()].reverse().map(({ person, count, last }) => ({
            id: `msg-${last.id}`,
            title: count > 1 ? `${count} new messages from ${person.name}` : `New message from ${person.name}`,
            message: last.content,
            sentAt: formatDate(last.sentAt).replace(/ \d{4}$/, ''),
            path: role === 'trainer' ? `/trainer/messages?memberId=${person.id}` : '/member/messages',
        }))
    })()
    // Member PT session alerts, derived from their sessions (booked / cancelled), today onwards.
    // Cancellations the member made themselves are skipped (ids kept by BookSessions in forge_self_cancelled_*).
    // Trainers get the same for cancellations of their sessions, skipping ones they cancelled themselves.
    const sessionNotifications = (() => {
        if (role === 'trainer' && trainerData) {
            const today = todayISO()
            const selfCancelled = readIdSet(`forge_self_cancelled_${user?.id || role}`) || new Set()
            return (state.sessions || [])
                .filter(s => s.trainerId === trainerData.id && s.date >= today && s.status === 'Cancelled' && !selfCancelled.has(s.id))
                .map(s => {
                    const member = state.members.find(m => m.id === s.memberId)?.name || s.clientName || 'a client'
                    return { id: `sess-cancel-${s.id}`, title: 'Session cancelled', message: `Your session with ${member} on ${formatDate(s.date)} · ${formatTime12(s.timeFrom)} was cancelled.`, path: '/trainer' }
                })
        }
        if (role !== 'member' || !memberData) return []
        const today = todayISO()
        const selfCancelled = readIdSet(`forge_self_cancelled_${user?.id || role}`) || new Set()
        return (state.sessions || [])
            .filter(s => s.memberId === memberData.id && s.date >= today)
            .map(s => {
                const when = `${formatDate(s.date)} · ${formatTime12(s.timeFrom)}`
                const trainer = state.trainers.find(t => t.id === s.trainerId)?.name || 'your trainer'
                if (s.status === 'Cancelled') {
                    return selfCancelled.has(s.id) ? null : { id: `sess-cancel-${s.id}`, title: 'Session cancelled', message: `Your session with ${trainer} on ${when} was cancelled.`, path: '/member/book' }
                }
                if (sessionDisplay(s, today).group !== 'upcoming') return null
                return { id: `sess-booked-${s.id}`, title: 'Session booked', message: `${trainer} booked a session for you on ${when}.`, path: '/member/book' }
            })
            .filter(Boolean)
    })()
    const shownNotifications = [...messageNotifications, ...sessionNotifications, ...visibleNotifications].filter(n => !notifStore.cleared.includes(n.id))
    const hasUnseenNotif = shownNotifications.some(n => !notifStore.seen.includes(n.id))

    const searchResults = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        const pages = ROLE_PAGES[role] || []

        if (!q) {
            return pages.slice(0, 5).map(p => ({
                id: `page-${p.path}`,
                category: 'Quick Navigation',
                title: p.label,
                subtitle: p.path,
                path: p.path,
                icon: p.icon,
            }))
        }

        const results = []

        // 1. Matching pages/reports
        pages.forEach(p => {
            if (p.label.toLowerCase().includes(q) || p.keywords.toLowerCase().includes(q)) {
                results.push({
                    id: `page-${p.path}`,
                    category: 'Pages & Reports',
                    title: p.label,
                    subtitle: 'Navigate to module',
                    path: p.path,
                    icon: p.icon,
                })
            }
        })

        // 2. Role-specific records
        if (role === 'owner') {
            state.members.forEach(m => {
                if (
                    m.name?.toLowerCase().includes(q) ||
                    m.email?.toLowerCase().includes(q) ||
                    m.goal?.toLowerCase().includes(q) ||
                    m.status?.toLowerCase().includes(q)
                ) {
                    results.push({
                        id: `member-${m.id}`,
                        category: 'Members',
                        title: m.name,
                        subtitle: `${m.goal || 'Member'} · ${m.status} · ${m.email}`,
                        path: `/owner/members?q=${encodeURIComponent(m.name)}`,
                        icon: Users,
                    })
                }
            })

            state.trainers.forEach(t => {
                if (
                    t.name?.toLowerCase().includes(q) ||
                    t.email?.toLowerCase().includes(q) ||
                    t.specialization?.toLowerCase().includes(q)
                ) {
                    results.push({
                        id: `trainer-${t.id}`,
                        category: 'Trainers',
                        title: t.name,
                        subtitle: `${t.specialization} · ${t.clientCount || 0} members`,
                        path: `/owner/trainers?q=${encodeURIComponent(t.name)}`,
                        icon: Dumbbell,
                    })
                }
            })

            ;(state.sessions || []).forEach(s => {
                if (
                    s.clientName?.toLowerCase().includes(q) ||
                    s.date?.toLowerCase().includes(q) ||
                    s.notes?.toLowerCase().includes(q)
                ) {
                    results.push({
                        id: `session-${s.id}`,
                        category: 'PT Sessions',
                        title: `${s.clientName} (${s.status})`,
                        subtitle: `${s.date} · ${s.timeFrom}`,
                        path: `/owner/schedule?q=${encodeURIComponent(s.clientName)}`,
                        icon: CalendarDays,
                    })
                }
            })
        } else if (role === 'trainer') {
            const myClients = state.members.filter(m => m.trainerId === trainerData?.id)
            myClients.forEach(c => {
                if (
                    c.name?.toLowerCase().includes(q) ||
                    c.email?.toLowerCase().includes(q) ||
                    c.goal?.toLowerCase().includes(q)
                ) {
                    results.push({
                        id: `client-${c.id}`,
                        category: 'My Members',
                        title: c.name,
                        subtitle: `${c.goal} · ${c.membershipType === 'pt' ? 'PT' : 'Regular'}`,
                        path: `/trainer/members?q=${encodeURIComponent(c.name)}`,
                        icon: Users,
                    })
                }
            })

            // Other members by name/email: unassigned ones can be claimed, others only show their trainer
            state.members.forEach(m => {
                if (m.trainerId === trainerData?.id) return
                if (!m.name?.toLowerCase().includes(q) && !m.email?.toLowerCase().includes(q)) return
                const otherTrainer = m.trainerId && state.trainers.find(t => t.id === m.trainerId)
                results.push({
                    id: `member-${m.id}`,
                    category: 'Members',
                    title: m.name,
                    subtitle: m.trainerId ? `Assigned to ${otherTrainer?.name || 'another trainer'}` : 'Unassigned',
                    memberId: m.id,
                    claimable: !m.trainerId && !!trainerData?.id,
                    icon: Users,
                })
            })

            ;(state.programs || []).forEach(p => {
                const hasExMatch = (p.days || []).some(d =>
                    d.label?.toLowerCase().includes(q) ||
                    (d.exercises || []).some(ex => ex.name?.toLowerCase().includes(q))
                )
                if (p.name?.toLowerCase().includes(q) || hasExMatch) {
                    results.push({
                        id: `program-${p.id}`,
                        category: 'Workout Programs',
                        title: p.name,
                        subtitle: `${p.days?.length || 0} days/week`,
                        path: `/trainer/workout-builder?q=${encodeURIComponent(q)}`,
                        icon: Dumbbell,
                    })
                }
            })
        } else if (role === 'member') {
            const myWorkouts = state.workouts.filter(w => w.memberId === memberData?.id)
            myWorkouts.forEach(w => {
                const matchingEx = (w.exercises || []).find(ex => ex.name?.toLowerCase().includes(q))
                if (w.name?.toLowerCase().includes(q) || w.day?.toLowerCase().includes(q) || matchingEx) {
                    results.push({
                        id: `workout-${w.id}`,
                        category: 'My Workouts',
                        title: matchingEx ? matchingEx.name : w.name,
                        subtitle: `${w.name} · ${w.day}`,
                        path: `/member/workout-log?q=${encodeURIComponent(matchingEx ? matchingEx.name : w.name)}`,
                        icon: Dumbbell,
                    })
                }
            })

            const myDiet = state.diets.find(d => d.memberId === memberData?.id)
            if (myDiet) {
                myDiet.meals.forEach(meal => {
                    const matchItem = meal.items.find(it => it.name?.toLowerCase().includes(q))
                    if (meal.name?.toLowerCase().includes(q) || matchItem) {
                        results.push({
                            id: `meal-${meal.id}`,
                            category: 'Diet Plan',
                            title: matchItem ? matchItem.name : meal.name,
                            subtitle: `${meal.name} · ${meal.time}`,
                            path: '/member/diet',
                            icon: UtensilsCrossed,
                        })
                    }
                })
            }

            state.trainers.forEach(t => {
                if (t.name?.toLowerCase().includes(q) || t.specialization?.toLowerCase().includes(q)) {
                    results.push({
                        id: `trainer-${t.id}`,
                        category: 'Trainers',
                        title: t.name,
                        subtitle: t.specialization,
                        path: '/member/book',
                        icon: Star,
                    })
                }
            })
        }

        return results.slice(0, 10)
    }, [searchQuery, role, state.members, state.trainers, state.sessions, state.programs, state.workouts, state.diets, trainerData?.id, memberData?.id])

    const showSearchDropdown = searchFocused || (mobileSearchOpen && searchQuery.trim().length > 0)

    const selectSearchResult = (item) => {
        if (!item?.path) return
        setSearchFocused(false)
        setMobileSearchOpen(false)
        setSearchQuery('')
        navigate(item.path)
    }

    // Close dropdowns when clicking outside or pressing Escape / Ctrl+K
    useEffect(() => {
        function handleClickOutside(e) {
            if (profileRef.current && !profileRef.current.contains(e.target)) {
                setProfileOpenPath(null)
            }
            if (notifRef.current && !notifRef.current.contains(e.target)) {
                setNotifOpenPath(null)
            }
            if (searchRef.current && !searchRef.current.contains(e.target)) {
                setSearchFocused(false)
            }
        }
        function handleKeyDown(e) {
            if (e.key === 'Escape') {
                setProfileOpenPath(null)
                setNotifOpenPath(null)
                setSearchFocused(false)
                setMobileSearchOpen(false)
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault()
                if (window.innerWidth <= 768) {
                    setMobileSearchOpen(true)
                    setTimeout(() => mobileInputRef.current?.focus(), 50)
                } else {
                    searchInputRef.current?.focus()
                }
            }
        }
        document.addEventListener('mousedown', handleClickOutside, true)
        document.addEventListener('keydown', handleKeyDown)
        return () => {
            document.removeEventListener('mousedown', handleClickOutside, true)
            document.removeEventListener('keydown', handleKeyDown)
        }
    }, [])

    const handleSearchKeyDown = (e) => {
        if (!searchResults.length) return
        if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActiveResultIdx(prev => (prev + 1) % searchResults.length)
        } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActiveResultIdx(prev => (prev - 1 + searchResults.length) % searchResults.length)
        } else if (e.key === 'Enter') {
            e.preventDefault()
            selectSearchResult(searchResults[activeResultIdx] || searchResults[0])
        }
    }

    function handleProfileActions() {
        setProfileOpenPath(null)
        navigate(`/${role}/profile`)
    }

    function handleLogout() {
        setProfileOpenPath(null)
        logout()
        navigate('/login')
    }

    const searchPlaceholder =
        role === 'owner'
            ? 'Search members, trainers, reports... (Ctrl+K)'
            : role === 'trainer'
                ? 'Search members, programs, pages... (Ctrl+K)'
                : role === 'admin'
                    ? 'Search pages... (Ctrl+K)'
                    : 'Search workouts, diet, pages... (Ctrl+K)'

    const renderSearchDropdown = () => (
        <div className="topbar-search-dropdown" role="listbox">
            <div className="topbar-search-dropdown-header">
                <span>{searchQuery.trim() ? `Results for "${searchQuery.trim()}"` : 'Quick Jump'}</span>
                <span className="font-mono">{searchResults.length}</span>
            </div>
            {searchResults.length === 0 ? (
                <div className="topbar-search-empty">
                    No matches found for &ldquo;{searchQuery.trim()}&rdquo;
                </div>
            ) : (
                <div className="topbar-search-list">
                    {searchResults.map((item, idx) => {
                        const Icon = item.icon
                        const isActive = idx === activeResultIdx
                        return (
                            <div key={item.id} className="topbar-search-row">
                            <button
                                type="button"
                                className={`topbar-search-item ${isActive ? 'active' : ''}`}
                                onMouseEnter={() => setActiveResultIdx(idx)}
                                onMouseDown={(e) => {
                                    e.preventDefault()
                                    selectSearchResult(item)
                                }}
                            >
                                <span className="topbar-search-item-icon">
                                    <Icon size={15} />
                                </span>
                                <span className="topbar-search-item-body">
                                    <span className="topbar-search-item-title">{item.title}</span>
                                    <span className="topbar-search-item-sub">{item.category} · {item.subtitle}</span>
                                </span>
                                {item.path && <ArrowRight size={13} className="topbar-search-item-arrow" />}
                            </button>
                            {item.claimable && (
                                <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onMouseDown={(e) => {
                                        e.preventDefault()
                                        dispatch({ type: 'CLAIM_MEMBER', payload: { id: item.memberId, trainerId: trainerData.id } })
                                    }}
                                >
                                    Assign to me
                                </button>
                            )}
                            </div>
                        )
                    })}
                </div>
            )}
        </div>
    )

    return (
        <header className="topbar">
            {/* Logo and Gym Logo */}
            <div className="topbar-brand" onClick={() => navigate(`/${role}`)} style={{ cursor: 'pointer' }}>
                {state.settings?.logoUrl && (
                    <img
                        src={state.settings.logoUrl}
                        alt={state.settings.gymName || 'Gym Logo'}
                        style={{ width: 28, height: 28, borderRadius: 6, objectFit: 'cover' }}
                        onError={(e) => { e.currentTarget.style.display = 'none' }}
                    />
                )}
                <span className="logo-text text-gradient">FORGE.</span>
            </div>

            {/* Desktop Search */}
            <div className="topbar-search" ref={searchRef}>
                <Search size={18} className="topbar-search-icon" />
                <input
                    ref={searchInputRef}
                    type="text"
                    className="input topbar-search-input"
                    placeholder={searchPlaceholder}
                    value={searchQuery}
                    onFocus={() => {
                        setSearchFocused(true)
                        setActiveResultIdx(0)
                    }}
                    onChange={e => {
                        setSearchQuery(e.target.value)
                        setSearchFocused(true)
                        setActiveResultIdx(0)
                    }}
                    onKeyDown={handleSearchKeyDown}
                    aria-label="Global search"
                />
                {searchQuery && (
                    <button
                        type="button"
                        className="topbar-search-clear"
                        aria-label="Clear search"
                        onClick={() => {
                            setSearchQuery('')
                            searchInputRef.current?.focus()
                        }}
                    >
                        <X size={14} />
                    </button>
                )}
                {showSearchDropdown && !mobileSearchOpen && renderSearchDropdown()}
            </div>

            <div className="topbar-actions">
                <div className="topbar-stat-pill">
                    {role === 'trainer' ? (
                        <><Star size={14} className="stat-icon" /> Rated {trainerData?.rating || '—'}</>
                    ) : role === 'member' ? (
                        <><Flame size={14} className="stat-icon" /> {weeklyProgress(memberData?.id, state).streak}-week streak</>
                    ) : role === 'admin' ? (
                        <><Star size={14} className="stat-icon" /> Forge Admin</>
                    ) : (
                        <><Users size={14} className="stat-icon" /> {memberCount} Members</>
                    )}
                </div>

                <button
                    type="button"
                    className="topbar-icon-btn"
                    aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                    onClick={e => setThemePref(theme === 'dark' ? 'light' : 'dark', e.currentTarget)}
                >
                    {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
                </button>

                {/* Mobile Search Toggle */}
                <button
                    type="button"
                    className="topbar-icon-btn topbar-mobile-search-btn"
                    aria-label="Search"
                    onClick={() => {
                        setProfileOpenPath(null)
                        setNotifOpenPath(null)
                        setMobileSearchOpen(prev => {
                            const next = !prev
                            if (next) setTimeout(() => mobileInputRef.current?.focus(), 50)
                            return next
                        })
                    }}
                >
                    {mobileSearchOpen ? <X size={18} /> : <Search size={18} />}
                </button>

                {/* Notifications Bell (gym notifications only, so the admin has none) */}
                <div ref={notifRef} hidden={role === 'admin'} style={{ position: 'relative' }}>
                    <button
                        className="topbar-icon-btn"
                        aria-label="Notifications"
                        onClick={() => {
                            setProfileOpenPath(null)
                            setNotifOpenPath(prev => (prev === location.pathname ? null : location.pathname))
                            if (hasUnseenNotif) {
                                saveNotifStore({ ...notifStore, seen: [...new Set([...notifStore.seen, ...shownNotifications.map(n => n.id)])] })
                            }
                        }}
                        style={{ position: 'relative' }}
                    >
                        <Bell size={20} />
                        {hasUnseenNotif && (
                            <span style={{
                                position: 'absolute', top: 4, right: 4, width: 8, height: 8,
                                borderRadius: '50%', background: 'var(--accent)'
                            }} />
                        )}
                    </button>

                    {notifOpen && (
                        <div className="topbar-dropdown" style={{ width: 300, maxHeight: 360, overflowY: 'auto' }}>
                            <div className="topbar-dropdown-header" style={{ justifyContent: 'space-between' }}>
                                <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Notifications</span>
                                {shownNotifications.length > 0 && (
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        style={{ padding: '2px 8px', fontSize: 11, color: 'var(--accent)' }}
                                        onClick={() => saveNotifStore({ ...notifStore, cleared: [...new Set([...notifStore.cleared, ...shownNotifications.map(n => n.id)])] })}
                                    >
                                        Clear all ({shownNotifications.length})
                                    </button>
                                )}
                            </div>
                            <div className="topbar-dropdown-divider" />
                            {shownNotifications.length === 0 ? (
                                <div style={{ padding: 16, fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
                                    No notifications yet.
                                </div>
                            ) : (
                                shownNotifications.slice(0, 8).map(n => (
                                    <div
                                        key={n.id}
                                        {...(n.path && {
                                            role: 'button',
                                            tabIndex: 0,
                                            onClick: () => { setNotifOpenPath(null); navigate(n.path) },
                                            onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setNotifOpenPath(null); navigate(n.path) } },
                                        })}
                                        style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', cursor: n.path ? 'pointer' : 'default' }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 2 }}>
                                            <strong style={{ fontSize: 12 }}>{n.title}</strong>
                                            <span style={{ fontSize: 10, color: 'var(--text-muted)', flexShrink: 0 }}>{n.sentAt}</span>
                                        </div>
                                        <p style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{n.message}</p>
                                    </div>
                                ))
                            )}
                            {role === 'owner' && (
                                <>
                                    <div className="topbar-dropdown-divider" />
                                    <button
                                        type="button"
                                        className="topbar-dropdown-item"
                                        style={{ justifyContent: 'center', color: 'var(--accent)', fontSize: 12, fontWeight: 700 }}
                                        onClick={() => {
                                            setNotifOpenPath(null)
                                            navigate('/owner/notifications')
                                        }}
                                    >
                                        Open Notifications Center →
                                    </button>
                                </>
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
                            {role !== 'admin' && (
                                <button type="button" className="topbar-dropdown-item" onClick={handleProfileActions}>
                                    <User size={16} /> Profile Actions
                                </button>
                            )}
                            <button
                                type="button"
                                className="topbar-dropdown-item"
                                onClick={() => {
                                    setProfileOpenPath(null)
                                    navigate(`/${role}/settings`)
                                }}
                            >
                                <Settings size={16} /> Settings
                            </button>
                            <button type="button" className="topbar-dropdown-item topbar-logout-item" onClick={handleLogout}>
                                <LogOut size={16} /> Logout
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Mobile Expanded Search Bar */}
            {mobileSearchOpen && (
                <div className="topbar-mobile-search-bar">
                    <div style={{ position: 'relative', width: '100%' }}>
                        <Search size={16} className="topbar-search-icon" />
                        <input
                            ref={mobileInputRef}
                            type="text"
                            className="input topbar-search-input"
                            placeholder={searchPlaceholder}
                            value={searchQuery}
                            onFocus={() => {
                                setSearchFocused(true)
                                setActiveResultIdx(0)
                            }}
                            onChange={e => {
                                setSearchQuery(e.target.value)
                                setSearchFocused(true)
                                setActiveResultIdx(0)
                            }}
                            onKeyDown={handleSearchKeyDown}
                            aria-label="Mobile global search"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                className="topbar-search-clear"
                                aria-label="Clear search"
                                onClick={() => {
                                    setSearchQuery('')
                                    mobileInputRef.current?.focus()
                                }}
                            >
                                <X size={14} />
                            </button>
                        )}
                        {renderSearchDropdown()}
                    </div>
                </div>
            )}
        </header>
    )
}
