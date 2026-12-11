import { createContext, useContext, useState, useEffect, useRef } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { linkOwnRoleRecord, checkOwnRoleRecordExists } from '../services/supabaseService'
import { isUuid } from '../utils/helpers'
import { getLocalMemberAccounts, saveLocalMemberAccount, isAccountDeletedLocally } from '../utils/localAccounts'

const AuthContext = createContext(null)

const DEMO_USERS = {
    owner: {
        id: 'owner-1',
        gymId: 'demo-gym-1',
        gymCode: 'FORGE-DEMO01',
        name: 'Rajesh Kumar',
        email: 'rajesh@forgegym.com',
        role: 'owner',
        avatar: null,
        gymName: 'Forge Fitness Hub',
        mustResetPassword: false,
    },
    trainer: {
        id: 'trainer-1',
        gymId: 'demo-gym-1',
        gymCode: 'FORGE-DEMO01',
        name: 'Priya Sharma',
        email: 'priya@forgegym.com',
        role: 'trainer',
        avatar: null,
        specialization: 'Strength & Conditioning',
        mustResetPassword: false,
    },
    member: {
        id: 'member-1',
        gymId: 'demo-gym-1',
        gymCode: 'FORGE-DEMO01',
        name: 'Arjun Mehta',
        email: 'arjun@email.com',
        role: 'member',
        avatar: null,
        membershipType: 'pt',
        trainerId: 'trainer-1',
        mustResetPassword: false,
    }
}

function urlHasRecoveryParam() {
    if (typeof window === 'undefined') return false
    const hash = window.location.hash || ''
    const search = window.location.search || ''
    return hash.includes('type=recovery') || search.includes('type=recovery')
}

async function fetchProfileUser(authUser, isRecoverySession = false) {
    if (!authUser) return null
    const meta = authUser.user_metadata || {}

    let profile = null
    const primary = await supabase
        .from('profiles')
        .select('id, gym_id, role, name, email, gym_name, avatar_url, deleted_at, role_record_created')
        .eq('id', authUser.id)
        .maybeSingle()

    if (!primary.error) {
        profile = primary.data
    } else {
        const fallback = await supabase
            .from('profiles')
            .select('id, role, name, email, gym_name, avatar_url')
            .eq('id', authUser.id)
            .maybeSingle()
        profile = fallback.data
    }

    const gymId = profile?.gym_id || meta.gym_id || null
    let gymCode = null
    let resolvedGymName = profile?.gym_name || meta.gym_name || 'Forge Fitness Hub'
    if (gymId && isUuid(gymId)) {
        const { data: gymRow } = await supabase
            .from('gyms')
            .select('name, join_code')
            .eq('id', gymId)
            .maybeSingle()
        if (gymRow) {
            gymCode = gymRow.join_code || null
            if (gymRow.name) resolvedGymName = gymRow.name
        }
    }

    return {
        id: authUser.id,
        gymId,
        gymCode,
        email: profile?.email || authUser.email,
        name: profile?.name || meta.name || authUser.email?.split('@')[0] || 'User',
        role: profile?.role || meta.role || 'member',
        gymName: resolvedGymName,
        avatar: profile?.avatar_url || null,
        mustResetPassword: Boolean(meta.must_reset_password) || isRecoverySession,
        isRecovery: isRecoverySession,
        deletedAt: profile?.deleted_at || null,
        roleRecordCreated: profile?.role_record_created,
    }
}

function isFirstTimeAuthSession(authUser) {
    if (!authUser?.created_at || !authUser?.last_sign_in_at) return true
    const createdMs = new Date(authUser.created_at).getTime()
    const lastSignInMs = new Date(authUser.last_sign_in_at).getTime()
    if (Number.isNaN(createdMs) || Number.isNaN(lastSignInMs)) return false
    return Math.abs(lastSignInMs - createdMs) < 60_000
}

async function resolveActiveSessionUser(authUser, { allowLink = false, isRecoverySession = false } = {}) {
    if (!authUser) return { user: null, error: null }

    const profileUser = await fetchProfileUser(authUser, isRecoverySession)
    if (!profileUser) return { user: null, error: null }

    if (profileUser.deletedAt || isAccountDeletedLocally(profileUser.email)) {
        await supabase.auth.signOut()
        return { user: null, error: 'This account has been removed by the gym owner.' }
    }

    if (profileUser.role === 'member' || profileUser.role === 'trainer') {
        const { exists, error: checkErr } = await checkOwnRoleRecordExists(profileUser.role, authUser.id)
        if (!checkErr && !exists) {
            const canAttemptLink =
                allowLink ||
                profileUser.roleRecordCreated === false ||
                (profileUser.roleRecordCreated === undefined && isFirstTimeAuthSession(authUser))

            if (!canAttemptLink) {
                await supabase.auth.signOut()
                return { user: null, error: 'This account has been removed by the gym owner.' }
            }

            await linkOwnRoleRecord()
            const recheck = await checkOwnRoleRecordExists(profileUser.role, authUser.id)
            if (!recheck.error && !recheck.exists) {
                if (profileUser.role === 'member' && !profileUser.gymId) {
                    return { user: profileUser, error: null }
                }
                await supabase.auth.signOut()
                return { user: null, error: 'This account has been removed by the gym owner.' }
            }
        }
    }

    return { user: profileUser, error: null }
}

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null)
    const [isLoading, setIsLoading] = useState(isSupabaseConfigured)
    const recoveryRef = useRef(urlHasRecoveryParam())

    useEffect(() => {
        if (!isSupabaseConfigured || !supabase) {
            return
        }

        let mounted = true
        supabase.auth.getSession().then(async ({ data: { session } }) => {
            if (!mounted) return
            if (session?.user) {
                const { user: activeUser } = await resolveActiveSessionUser(session.user, {
                    isRecoverySession: recoveryRef.current,
                })
                if (mounted) setUser(activeUser)
            }
            if (mounted) setIsLoading(false)
        })

        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
            if (!mounted) return
            if (event === 'PASSWORD_RECOVERY') {
                recoveryRef.current = true
            }
            if (session?.user) {
                const { user: activeUser } = await resolveActiveSessionUser(session.user, {
                    allowLink: event === 'USER_UPDATED',
                    isRecoverySession: recoveryRef.current,
                })
                if (mounted) setUser(activeUser)
            } else {
                recoveryRef.current = false
                setUser(null)
            }
            if (mounted) setIsLoading(false)
        })

        return () => {
            mounted = false
            subscription.unsubscribe()
        }
    }, [])

    // Local demo login fallback when Supabase is not configured
    const login = (role, customUser = null) => {
        setIsLoading(true)
        setTimeout(() => {
            if (customUser) {
                setUser(customUser)
            } else {
                setUser(DEMO_USERS[role])
            }
            setIsLoading(false)
        }, 600)
    }

    const signIn = async (email, password) => {
        if (!isSupabaseConfigured || !supabase) {
            return { user: null, error: 'Supabase is not configured.' }
        }
        const { data, error } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
        })
        if (error) return { user: null, error: error.message }
        recoveryRef.current = false
        const { user: activeUser, error: accessErr } = await resolveActiveSessionUser(data.user)
        setUser(activeUser)
        return { user: activeUser, error: accessErr }
    }

    const signUp = async ({ email, password, name, role = 'member', gymName = 'Forge Fitness Hub', gymCode = '' }) => {
        if (!isSupabaseConfigured || !supabase) {
            return { user: null, needsEmailConfirmation: false, error: 'Supabase is not configured.' }
        }
        // Only 'owner' (creating a brand-new isolated gym) or 'member' (joining via pre-added email or Gym Code) allowed
        const safeRole = role === 'owner' ? 'owner' : 'member'
        const { data, error } = await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
                data: {
                    name: name.trim(),
                    role: safeRole,
                    gym_name: gymName.trim() || 'Forge Fitness Hub',
                    gym_code: gymCode.trim().toUpperCase(),
                },
            },
        })
        if (error) return { user: null, needsEmailConfirmation: false, error: error.message }
        if (!data.session) {
            return { user: null, needsEmailConfirmation: true, error: null }
        }

        const { user: activeUser, error: accessErr } = await resolveActiveSessionUser(data.user, { allowLink: true })
        setUser(activeUser)
        return { user: activeUser, needsEmailConfirmation: false, error: accessErr }
    }

    const sendPasswordReset = async (email) => {
        const cleanEmail = email?.trim()
        if (!cleanEmail) return { error: 'Please enter your email address.' }
        if (!isSupabaseConfigured || !supabase) {
            return { error: 'Supabase is not configured.' }
        }
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
            redirectTo: `${window.location.origin}/reset-password`,
        })
        if (error) return { error: error.message }
        return { error: null }
    }

    const joinGymByCode = async (code) => {
        if (!isSupabaseConfigured || !supabase || !code?.trim()) {
            return { gymId: null, error: 'Please enter a valid gym code.' }
        }
        const { data, error } = await supabase.rpc('join_gym_by_code', {
            p_join_code: code.trim().toUpperCase(),
        })
        if (error || !data) {
            return { gymId: null, error: error?.message || 'Invalid gym invite code.' }
        }
        const { data: authData } = await supabase.auth.getUser()
        if (authData?.user) {
            const refreshed = await fetchProfileUser(authData.user, false)
            setUser(refreshed)
        }
        return { gymId: data, error: null }
    }

    const logout = async () => {
        recoveryRef.current = false
        if (isSupabaseConfigured && supabase) {
            await supabase.auth.signOut()
        }
        setUser(null)
    }

    const updateUserProfile = async (patch) => {
        if (!patch) return
        setUser(prev => (prev ? { ...prev, ...patch } : prev))
        if (isSupabaseConfigured && supabase && isUuid(user?.id)) {
            const dbPatch = {}
            if (patch.name !== undefined) dbPatch.name = patch.name
            if (patch.gymName !== undefined) dbPatch.gym_name = patch.gymName
            if (patch.avatar !== undefined) dbPatch.avatar_url = patch.avatar
            if (Object.keys(dbPatch).length > 0) {
                const { error } = await supabase.from('profiles').update(dbPatch).eq('id', user.id)
                if (error) console.error('Supabase updateProfile error:', error.message)
            }
            if (patch.gymName !== undefined && isUuid(user?.gymId) && user?.role === 'owner') {
                await supabase.from('gyms').update({ name: patch.gymName }).eq('id', user.gymId)
            }
        }
    }

    const completePasswordReset = async (newPassword) => {
        if (!user) return { error: 'No active session.' }

        if (isSupabaseConfigured && supabase) {
            const { data, error } = await supabase.auth.updateUser({
                password: newPassword,
                data: { must_reset_password: false },
            })
            if (error) return { error: error.message }

            recoveryRef.current = false
            const { user: activeUser, error: accessErr } = await resolveActiveSessionUser(data?.user, { isRecoverySession: false })
            if (accessErr) return { error: accessErr }
            const updatedUser = activeUser || { ...user, mustResetPassword: false, isRecovery: false }
            setUser({ ...updatedUser, mustResetPassword: false, isRecovery: false })
            return { error: null }
        }

        // Local demo mode fallback
        const emailLower = user.email?.toLowerCase()
        if (emailLower) {
            const accounts = getLocalMemberAccounts()
            if (accounts[emailLower]) {
                saveLocalMemberAccount(emailLower, {
                    ...accounts[emailLower],
                    pass: newPassword,
                    mustResetPassword: false,
                })
            }
        }
        recoveryRef.current = false
        setUser(prev => (prev ? { ...prev, mustResetPassword: false, isRecovery: false } : prev))
        return { error: null }
    }

    return (
        <AuthContext.Provider value={{
            user,
            isLoading,
            login,
            signIn,
            signUp,
            logout,
            updateUserProfile,
            completePasswordReset,
            sendPasswordReset,
            joinGymByCode,
            isSupabaseConfigured,
        }}>
            {children}
        </AuthContext.Provider>
    )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
    const context = useContext(AuthContext)
    if (!context) throw new Error('useAuth must be used within AuthProvider')
    return context
}
