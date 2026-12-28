import { lazy } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { useApp } from './context/AppContext'
import Login from './pages/Login'
import Onboarding from './pages/Onboarding'
import ResetPassword from './pages/ResetPassword'
import ConsentGate from './pages/ConsentGate'
import AgeGate from './pages/AgeGate'
import Legal from './pages/Legal'
import DashboardLayout from './layouts/DashboardLayout'

// Styles still load up front: pages use classes from each other's CSS files, and index.css must stay last
import.meta.glob('./*/**/*.css', { eager: true })

// Each dashboard page is its own file, downloaded when it is first opened. A new release removes the old files,
// so an app left open reloads once to get the new version; if that doesn't help, the error screen shows.
const page = (load) => lazy(() => load().catch((error) => {
  if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem('forge_page_reload')) < 60000) throw error
  sessionStorage.setItem('forge_page_reload', String(Date.now()))
  window.location.reload()
  return new Promise(() => {}) // keep showing "Loading" until the reload happens
}))

const AdminDashboard = page(() => import('./pages/admin/AdminDashboard'))
const AdminGyms = page(() => import('./pages/admin/Gyms'))
const AdminBilling = page(() => import('./pages/admin/Billing'))

// Owner pages
const OwnerDashboard = page(() => import('./pages/owner/OwnerDashboard'))
const Members = page(() => import('./pages/owner/Members'))
const Trainers = page(() => import('./pages/owner/Trainers'))
const Revenue = page(() => import('./pages/owner/Revenue'))
const Renewals = page(() => import('./pages/owner/Renewals'))
const Analytics = page(() => import('./pages/owner/Analytics'))
const AttendanceLog = page(() => import('./pages/owner/AttendanceLog'))
const Reports = page(() => import('./pages/owner/Reports'))
const Settings = page(() => import('./pages/owner/Settings'))
const Schedule = page(() => import('./pages/owner/Schedule'))
const Notifications = page(() => import('./pages/owner/Notifications'))
const DataMigration = page(() => import('./pages/owner/DataMigration'))
const OwnerChallenges = page(() => import('./pages/owner/Challenges'))

// Trainer pages
const TrainerDashboard = page(() => import('./pages/trainer/TrainerDashboard'))
const Clients = page(() => import('./pages/trainer/Clients'))
const WorkoutBuilder = page(() => import('./pages/trainer/WorkoutBuilder'))
const DietBuilder = page(() => import('./pages/trainer/DietBuilder'))
const ProgressTracker = page(() => import('./pages/trainer/ProgressTracker'))
const ProgressPhotos = page(() => import('./pages/trainer/ProgressPhotos'))
const TrainerMessages = page(() => import('./pages/trainer/Messages'))

// Member pages
const MemberDashboard = page(() => import('./pages/member/MemberDashboard'))
const WorkoutLog = page(() => import('./pages/member/WorkoutLog'))
const CaloriesBurnt = page(() => import('./pages/member/CaloriesBurnt'))
const DietPlan = page(() => import('./pages/member/DietPlan'))
const Attendance = page(() => import('./pages/member/Attendance'))
const Leaderboard = page(() => import('./pages/member/Leaderboard'))
const Messages = page(() => import('./pages/member/Messages'))
const BookSessions = page(() => import('./pages/member/BookSessions'))
const MyProgress = page(() => import('./pages/member/MyProgress'))
const Challenges = page(() => import('./pages/member/Challenges'))
const Profile = page(() => import('./pages/member/Profile'))
const UserProfile = page(() => import('./pages/UserProfile'))
const AccountSettings = page(() => import('./pages/AccountSettings'))
const Leads = page(() => import('./pages/Leads'))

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
