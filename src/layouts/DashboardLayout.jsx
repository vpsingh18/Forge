import { Suspense, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import ErrorBoundary from '../components/ErrorBoundary'
import TopBar from '../components/TopBar'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'
import { getUserThemePref } from '../utils/helpers'
import './DashboardLayout.css'

export default function DashboardLayout({ children }) {
    const { user } = useAuth()
    const { pathname } = useLocation()
    const { state, saveError, clearSaveError } = useApp()
    const themeClass = `theme-${user?.role || 'owner'}`
    // trainers/members may override the gym theme for themselves; owners use the gym-wide theme they set
    const userTheme = user && user.role !== 'owner' ? getUserThemePref(user.id) : ''
    const activeTheme = userTheme || state.settings?.theme || 'dark'

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', activeTheme)
    }, [activeTheme])

    return (
        <div className={`dashboard-layout ${themeClass}`}>
            {user?.role !== 'admin' && (
                <div className="gym-strip">
                    <strong>{state.settings?.gymName || user?.gymName}</strong>
                    <span>{user?.role}</span>
                </div>
            )}
            <TopBar />
            <div className="dashboard-bottom">
                <Sidebar />
                <main className="dashboard-content">
                    {user?.gymReadOnly && (
                        <div className="gym-readonly-banner" role="status">
                            This gym&apos;s Forge subscription isn&apos;t paid, so Forge is read-only.
                            {user.role === 'owner' ? ' Subscribe in Settings → Billing to make changes again.' : ' Ask your gym owner to renew it.'}
                        </div>
                    )}
                    {saveError && (
                        <div className="save-error-banner" role="alert">
                            <span>Couldn&apos;t save your change. Check your connection and try again.</span>
                            <button type="button" className="save-error-dismiss" onClick={clearSaveError} aria-label="Dismiss">×</button>
                        </div>
                    )}
                    {/* keyed by path so moving to another page clears a crashed page */}
                    <ErrorBoundary key={pathname}>
                        <Suspense fallback={<p role="status" className="text-muted">Loading...</p>}>{children}</Suspense>
                    </ErrorBoundary>
                </main>
            </div>
        </div>
    )
}
