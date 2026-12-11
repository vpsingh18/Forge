import { useEffect } from 'react'
import Sidebar from '../components/Sidebar'
import TopBar from '../components/TopBar'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'
import './DashboardLayout.css'

export default function DashboardLayout({ children }) {
    const { user } = useAuth()
    const { state } = useApp()
    const themeClass = `theme-${user?.role || 'owner'}`
    const activeTheme = state.settings?.theme || 'dark'

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', activeTheme)
    }, [activeTheme])

    return (
        <div className={`dashboard-layout ${themeClass}`}>
            <TopBar />
            <div className="dashboard-bottom">
                <Sidebar />
                <main className="dashboard-content">
                    {children}
                </main>
            </div>
        </div>
    )
}
