import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { useApp } from './context/AppContext'
import Login from './pages/Login'
import Onboarding from './pages/Onboarding'
import ResetPassword from './pages/ResetPassword'
import ConsentGate from './pages/ConsentGate'
import AgeGate from './pages/AgeGate'
import AdminDashboard from './pages/admin/AdminDashboard'
import AdminGyms from './pages/admin/Gyms'
import AdminBilling from './pages/admin/Billing'
import Legal from './pages/Legal'
import DashboardLayout from './layouts/DashboardLayout'

// Owner pages
import OwnerDashboard from './pages/owner/OwnerDashboard'
import Members from './pages/owner/Members'
import Trainers from './pages/owner/Trainers'
import Revenue from './pages/owner/Revenue'
import Renewals from './pages/owner/Renewals'
import Analytics from './pages/owner/Analytics'
import AttendanceLog from './pages/owner/AttendanceLog'
import Reports from './pages/owner/Reports'
import Settings from './pages/owner/Settings'
import Schedule from './pages/owner/Schedule'
import Notifications from './pages/owner/Notifications'
import DataMigration from './pages/owner/DataMigration'
import OwnerChallenges from './pages/owner/Challenges'

// Trainer pages
import TrainerDashboard from './pages/trainer/TrainerDashboard'
import Clients from './pages/trainer/Clients'
import WorkoutBuilder from './pages/trainer/WorkoutBuilder'
import DietBuilder from './pages/trainer/DietBuilder'
import ProgressTracker from './pages/trainer/ProgressTracker'
import ProgressPhotos from './pages/trainer/ProgressPhotos'
import TrainerMessages from './pages/trainer/Messages'

// Member pages
import MemberDashboard from './pages/member/MemberDashboard'
import WorkoutLog from './pages/member/WorkoutLog'
import CaloriesBurnt from './pages/member/CaloriesBurnt'
import DietPlan from './pages/member/DietPlan'
import Attendance from './pages/member/Attendance'
import Leaderboard from './pages/member/Leaderboard'
import Messages from './pages/member/Messages'
import BookSessions from './pages/member/BookSessions'
import MyProgress from './pages/member/MyProgress'
import Challenges from './pages/member/Challenges'
import Profile from './pages/member/Profile'
import UserProfile from './pages/UserProfile'
import AccountSettings from './pages/AccountSettings'
import Leads from './pages/Leads'

function AuthLoadingScreen({ onRetry, retrying }) {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      background: 'var(--bg-primary, #0F0F0F)',
      color: 'var(--text-primary, #F5F5F5)',
      fontFamily: 'var(--font-mono, monospace)',
    }}>
      <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: '0.12em' }}>FORGE<span style={{ color: 'var(--accent, #F59E0B)' }}>.</span></div>
      {onRetry ? (
        <>
          <div role="alert" style={{ fontSize: 12, color: 'var(--text-muted, #888)', textAlign: 'center', padding: '0 16px' }}>Couldn&apos;t load your data. Check your connection.</div>
          <button type="button" className="btn btn-primary" onClick={onRetry} disabled={retrying}>{retrying ? 'Trying again...' : 'Try again'}</button>
        </>
      ) : (
        <div style={{ fontSize: 12, color: 'var(--text-muted, #888)' }}>Restoring session...</div>
      )}
    </div>
  )
}

// While the saved session loads, or when it couldn't be: a network problem must not look like being signed out
function SessionScreen() {
  const { isLoading, retrySession } = useAuth()
  return <AuthLoadingScreen onRetry={isLoading ? undefined : retrySession} />
}

function ProtectedRoute({ children, allowedRole }) {
  const { user, isLoading, sessionFailed } = useAuth()
  const { isDataLoading, isSyncing, loadFailed, refreshData } = useApp()
  if (isLoading || sessionFailed) return <SessionScreen />
  if (!user) return <Navigate to="/login" replace />
  if (user.mustResetPassword) return <Navigate to="/reset-password" replace />
  if (user.blockedBy) return <AgeGate />
  if (user.pendingConsents?.length) return <ConsentGate />
  if (allowedRole && user.role !== allowedRole) return <Navigate to={`/${user.role}`} replace />
  // Never open a gym whose data didn't load: it would look empty, and saving Settings would overwrite the real prices
  if (isDataLoading) return <AuthLoadingScreen onRetry={loadFailed ? () => refreshData({ silent: false }) : undefined} retrying={isSyncing} />
  return <DashboardLayout>{children}</DashboardLayout>
}

// Forge's own admin has no gym, so ProtectedRoute's wait for gym data would never end
function AdminRoute({ children }) {
  const { user, isLoading, sessionFailed } = useAuth()
  if (isLoading || sessionFailed) return <SessionScreen />
  if (user?.role !== 'admin' || user.mustResetPassword) return <RoleRedirect />
  return <DashboardLayout>{children}</DashboardLayout>
}

function RoleRedirect() {
  const { user, isLoading, sessionFailed } = useAuth()
  if (isLoading || sessionFailed) return <SessionScreen />
  if (!user) return <Navigate to="/login" replace />
  if (user.mustResetPassword) return <Navigate to="/reset-password" replace />
  return <Navigate to={`/${user.role}`} replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/legal/:doc" element={<Legal />} />
      <Route path="/onboarding" element={<Onboarding />} />
      <Route path="/" element={<RoleRedirect />} />

      <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
      <Route path="/admin/gyms" element={<AdminRoute><AdminGyms /></AdminRoute>} />
      <Route path="/admin/billing" element={<AdminRoute><AdminBilling /></AdminRoute>} />
      <Route path="/admin/settings" element={<AdminRoute><AccountSettings /></AdminRoute>} />

      {/* Owner */}
      <Route path="/owner" element={<ProtectedRoute allowedRole="owner"><OwnerDashboard /></ProtectedRoute>} />
      <Route path="/owner/members" element={<ProtectedRoute allowedRole="owner"><Members /></ProtectedRoute>} />
      <Route path="/owner/leads" element={<ProtectedRoute allowedRole="owner"><Leads /></ProtectedRoute>} />
      <Route path="/owner/trainers" element={<ProtectedRoute allowedRole="owner"><Trainers /></ProtectedRoute>} />
      <Route path="/owner/revenue" element={<ProtectedRoute allowedRole="owner"><Revenue /></ProtectedRoute>} />
      <Route path="/owner/renewals" element={<ProtectedRoute allowedRole="owner"><Renewals /></ProtectedRoute>} />
      <Route path="/owner/schedule" element={<ProtectedRoute allowedRole="owner"><Schedule /></ProtectedRoute>} />
      <Route path="/owner/analytics" element={<ProtectedRoute allowedRole="owner"><Analytics /></ProtectedRoute>} />
      <Route path="/owner/reports" element={<ProtectedRoute allowedRole="owner"><Reports /></ProtectedRoute>} />
      <Route path="/owner/attendance" element={<ProtectedRoute allowedRole="owner"><AttendanceLog /></ProtectedRoute>} />
      <Route path="/owner/notifications" element={<ProtectedRoute allowedRole="owner"><Notifications /></ProtectedRoute>} />
      <Route path="/owner/challenges" element={<ProtectedRoute allowedRole="owner"><OwnerChallenges /></ProtectedRoute>} />
      <Route path="/owner/migration" element={<ProtectedRoute allowedRole="owner"><DataMigration /></ProtectedRoute>} />
      <Route path="/owner/settings" element={<ProtectedRoute allowedRole="owner"><Settings /></ProtectedRoute>} />
      <Route path="/owner/profile" element={<ProtectedRoute allowedRole="owner"><UserProfile /></ProtectedRoute>} />

      {/* Trainer */}
      <Route path="/trainer" element={<ProtectedRoute allowedRole="trainer"><TrainerDashboard /></ProtectedRoute>} />
      <Route path="/trainer/members" element={<ProtectedRoute allowedRole="trainer"><Clients /></ProtectedRoute>} />
      {/* old URL, kept so existing bookmarks still work */}
      <Route path="/trainer/clients" element={<Navigate to="/trainer/members" replace />} />
      <Route path="/trainer/leads" element={<ProtectedRoute allowedRole="trainer"><Leads /></ProtectedRoute>} />
      <Route path="/trainer/workout-builder" element={<ProtectedRoute allowedRole="trainer"><WorkoutBuilder /></ProtectedRoute>} />
      <Route path="/trainer/diet-builder" element={<ProtectedRoute allowedRole="trainer"><DietBuilder /></ProtectedRoute>} />
      <Route path="/trainer/progress" element={<ProtectedRoute allowedRole="trainer"><ProgressTracker /></ProtectedRoute>} />
      <Route path="/trainer/photos" element={<ProtectedRoute allowedRole="trainer"><ProgressPhotos /></ProtectedRoute>} />
      <Route path="/trainer/messages" element={<ProtectedRoute allowedRole="trainer"><TrainerMessages /></ProtectedRoute>} />
      <Route path="/trainer/profile" element={<ProtectedRoute allowedRole="trainer"><UserProfile /></ProtectedRoute>} />
      <Route path="/trainer/settings" element={<ProtectedRoute allowedRole="trainer"><AccountSettings /></ProtectedRoute>} />

      {/* Member */}
      <Route path="/member" element={<ProtectedRoute allowedRole="member"><MemberDashboard /></ProtectedRoute>} />
      <Route path="/member/workout-log" element={<ProtectedRoute allowedRole="member"><WorkoutLog /></ProtectedRoute>} />
      <Route path="/member/calories" element={<ProtectedRoute allowedRole="member"><CaloriesBurnt /></ProtectedRoute>} />
      <Route path="/member/diet" element={<ProtectedRoute allowedRole="member"><DietPlan /></ProtectedRoute>} />
      <Route path="/member/attendance" element={<ProtectedRoute allowedRole="member"><Attendance /></ProtectedRoute>} />
      <Route path="/member/book" element={<ProtectedRoute allowedRole="member"><BookSessions /></ProtectedRoute>} />
      <Route path="/member/leaderboard" element={<ProtectedRoute allowedRole="member"><Leaderboard /></ProtectedRoute>} />
      <Route path="/member/messages" element={<ProtectedRoute allowedRole="member"><Messages /></ProtectedRoute>} />
      <Route path="/member/progress" element={<ProtectedRoute allowedRole="member"><MyProgress /></ProtectedRoute>} />
      <Route path="/member/challenges" element={<ProtectedRoute allowedRole="member"><Challenges /></ProtectedRoute>} />
      <Route path="/member/profile" element={<ProtectedRoute allowedRole="member"><Profile /></ProtectedRoute>} />
      <Route path="/member/settings" element={<ProtectedRoute allowedRole="member"><AccountSettings /></ProtectedRoute>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
