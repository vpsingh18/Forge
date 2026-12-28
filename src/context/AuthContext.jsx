import { createContext, useCallback, useContext, useState, useEffect } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { linkOwnRoleRecord, checkOwnRoleRecordExists, fetchPendingConsents, fetchMemberAccess, recordConsents, db } from '../services/supabaseService'
import { isUuid } from '../utils/helpers'
import { getLocalMemberAccounts, saveLocalMemberAccount, isAccountDeletedLocally } from '../utils/localAccounts'

const AuthContext = createContext(null)

// Read at load, because Supabase signs the user in from an emailed reset link and then clears the hash
let recoveryPending = isSupabaseConfigured && window.location.hash.includes('type=recovery')

const DEMO_USERS = {
    owner: {
        id: 'owner-1',
        name: 'Rajesh Kumar',
        email: 'rajesh@forgegym.com',
        role: 'owner',
        avatar: null,
        gymName: 'Forge Fitness Hub',
        mustResetPassword: false,
    },
    trainer: {
        id: 'trainer-1',
        name: 'Priya Sharma',
        email: 'priya@forgegym.com',
        role: 'trainer',
        avatar: null,
        specialization: 'Strength & Conditioning',
        mustResetPassword: false,
    },
    member: {
        id: 'member-1',
        name: 'Arjun Mehta',
        email: 'arjun@email.com',
        role: 'member',
        avatar: null,
        membershipType: 'pt',
        trainerId: 'trainer-1',
        mustResetPassword: false,
    }
}

const LOAD_ERROR = 'Couldn’t load your account. Check your connection, then sign in again.'

async function fetchProfileUser(authUser) {
    if (!authUser) return null
    const meta = authUser.user_metadata || {}

    // Every login has a profile (handle_new_user), so none means it couldn't be read. Never guess the role from sign-up
    // details then: it would turn an owner into a member, or report the account as removed.
    const { data: profile, error } = await supabase
        .from('profiles')
        .select('id, role, name, email, gym_name, avatar_url, deleted_at, role_record_created, gym_id')
        .eq('id', authUser.id)
        .maybeSingle()
    if (error || !profile) throw error || new Error('No profile found')

    // The database decides (trial, paid subscription, grace period, exemption); it refuses all writes
    // for a read-only gym, so the app blocks them up front too.
    let gymReadOnly = false
    if (profile.gym_id) {
        const { data: gymActive, error: gymErr } = await supabase.rpc('current_gym_is_active')
        gymReadOnly = !gymErr && gymActive === false
    }

    const role = profile.role
    const pendingConsents = await fetchPendingConsents(role, authUser.id)

    return {
        id: authUser.id,
        email: profile.email || authUser.email,
        name: profile.name || meta.name || authUser.email?.split('@')[0] || 'User',
        role,
        gymName: profile.gym_name || meta.gym_name || 'Forge Fitness Hub',
        avatar: profile.avatar_url || null,
        phone: meta.phone || '',
        mustResetPassword: recoveryPending || Boolean(meta.must_reset_password),
        deletedAt: profile.deleted_at || null,
        roleRecordCreated: profile.role_record_created,
        gymReadOnly,
        pendingConsents,
    }
}

function isFirstTimeAuthSession(authUser) {
    if (!authUser?.created_at || !authUser?.last_sign_in_at) return true
    const createdMs = new Date(authUser.created_at).getTime()
    const lastSignInMs = new Date(authUser.last_sign_in_at).getTime()
    if (Number.isNaN(createdMs) || Number.isNaN(lastSignInMs)) return false
    return Math.abs(lastSignInMs - createdMs) < 60_000
}

// Throws if the account couldn't be loaded, which says nothing about whether it still exists
async function resolveActiveSessionUser(authUser, { allowLink = false } = {}) {
    if (!authUser) return { user: null, error: null }

    const profileUser = await fetchProfileUser(authUser)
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
                await supabase.auth.signOut()
                return { user: null, error: 'This account has been removed by the gym owner.' }
            }
        }
    }

    // Checked only now, because the member record may just have been linked
    if (profileUser.role === 'member') {
        Object.assign(profileUser, await fetchMemberAccess(authUser.id, profileUser.gymReadOnly))
    }

    return { user: profileUser, error: null }
}

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null)
    const [isLoading, setIsLoading] = useState(isSupabaseConfigured)
    const [loadError, setLoadError] = useState(null)

    // The session saved on this device, at start and when the user tries again
    const loadSession = useCallback(async () => {
        try {
            const { data: { session }, error } = await supabase.auth.getSession()
            // An expired session that couldn't be renewed because of the network is still valid
            if (error?.name === 'AuthRetryableFetchError') throw error
            const { user: activeUser } = await resolveActiveSessionUser(session?.user)
            setUser(activeUser)
            setLoadError(null)
        } catch (err) {
            console.error('Failed to load the account:', err)
            setLoadError(err)
        }
        setIsLoading(false)
    }, [])

    const retrySession = () => {
        // After a failed renewal Supabase refuses to try again for a minute, unless the page is reloaded
        if (loadError?.name === 'AuthRetryableFetchError' && navigator.onLine) return window.location.reload()
        setIsLoading(true)
        loadSession()
    }

    useEffect(() => {
        if (!isSupabaseConfigured || !supabase) {
            return
        }

        let mounted = true
        loadSession()

        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
            // loadSession reads the first session itself; here it would arrive empty when the network fails
            if (!mounted || event === 'INITIAL_SESSION') return
            if (event === 'USER_UPDATED' || event === 'SIGNED_OUT') recoveryPending = false
            if (session?.user) {
                try {
                    const { user: activeUser } = await resolveActiveSessionUser(session.user, {
                        allowLink: event === 'USER_UPDATED',
                    })
                    if (!mounted) return
                    setUser(activeUser)
                    setLoadError(null)
                } catch (err) {
                    console.error('Failed to reload the account:', err)
                    if (!mounted) return
                    // Whoever is signed in stays signed in; it is read again at the next session event
                    setUser(prev => (prev?.id === session.user.id ? prev : null))
                    setLoadError(err)
                }
            } else {
                setUser(null)
                setLoadError(null)
            }
            if (mounted) setIsLoading(false)
        })

        return () => {
            mounted = false
            subscription.unsubscribe()
        }
    }, [loadSession])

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
        try {
            const { user: activeUser, error: accessErr } = await resolveActiveSessionUser(data.user)
            setUser(activeUser)
            return { user: activeUser, error: accessErr }
        } catch {
            return { user: null, error: LOAD_ERROR }
        }
    }

    const signUp = async ({ email, password, name, role = 'member' }) => {
        if (!isSupabaseConfigured || !supabase) {
            return { user: null, needsEmailConfirmation: false, error: 'Supabase is not configured.' }
        }
        const { data, error } = await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
                data: {
                    name: name.trim(),
                    role,
                },
            },
        })
        if (error) return { user: null, needsEmailConfirmation: false, error: error.message }
        if (!data.session) {
            return { user: null, needsEmailConfirmation: true, error: null }
        }

        try {
            const { user: activeUser, error: accessErr } = await resolveActiveSessionUser(data.user, { allowLink: true })
            setUser(activeUser)
            return { user: activeUser, needsEmailConfirmation: false, error: accessErr }
        } catch {
            return { user: null, needsEmailConfirmation: false, error: LOAD_ERROR }
        }
    }

    const logout = async () => {
        if (isSupabaseConfigured && supabase) {
            await supabase.auth.signOut()
        }
        setUser(null)
        setLoadError(null)
    }

    // Resolves true once saved, false if it failed (the name shown then stays as it was)
    const updateUserProfile = async (patch) => {
        if (isSupabaseConfigured && supabase && isUuid(user?.id)) {
            const dbPatch = {}
            if (patch.name !== undefined) dbPatch.name = patch.name
            if (patch.gymName !== undefined) dbPatch.gym_name = patch.gymName
            if (patch.avatar !== undefined) dbPatch.avatar_url = patch.avatar
            if (Object.keys(dbPatch).length > 0) {
                const { error } = await supabase.from('profiles').update(dbPatch).eq('id', user.id)
                if (error) {
                    console.error('Supabase updateProfile error:', error.message)
                    return false
                }
            }
            // phone has no profiles column; kept in the user's own auth metadata
            if (patch.phone !== undefined) {
                const { error } = await supabase.auth.updateUser({ data: { phone: patch.phone } })
                if (error) {
                    console.error('Supabase update phone error:', error.message)
                    return false
                }
            }
        }
        setUser(prev => (prev ? { ...prev, ...patch } : prev))
        return true
    }

    // Reads the account again, e.g. after the gym recorded a parent's consent. Throws if it couldn't be loaded.
    const refreshUser = async () => {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) return
        const { user: activeUser } = await resolveActiveSessionUser(session.user)
        setUser(activeUser)
        return activeUser
    }

    // A member also says whether progress photos may be taken
    const acceptConsents = async ({ photosAllowed } = {}) => {
        if (user.memberId) {
            try {
                await db.setPhotosAllowed(user.memberId, Boolean(photosAllowed))
            } catch (error) {
                return { error }
            }
        }
        const { error } = await recordConsents(user.pendingConsents)
        if (!error) setUser(prev => (prev ? { ...prev, pendingConsents: [] } : prev))
        return { error }
    }

    const completePasswordReset = async (newPassword) => {
        if (!user) return { error: 'No active session.' }

        if (isSupabaseConfigured && supabase) {
            const { data, error } = await supabase.auth.updateUser({
                password: newPassword,
                data: { must_reset_password: false },
            })
            if (error) return { error: error.message }

            // The new password is saved by now, so failing to reload the account must not look like a failed reset
            const { user: activeUser, error: accessErr } = await resolveActiveSessionUser(data?.user).catch(() => ({ user: null, error: null }))
            if (accessErr) return { error: accessErr }
            const updatedUser = activeUser || { ...user, mustResetPassword: false }
            setUser({ ...updatedUser, mustResetPassword: false })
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
        setUser(prev => (prev ? { ...prev, mustResetPassword: false } : prev))
        return { error: null }
    }

    return (
        <AuthContext.Provider value={{ user, isLoading, sessionFailed: Boolean(loadError) && !user, retrySession, login, signIn, signUp, logout, updateUserProfile, completePasswordReset, acceptConsents, refreshUser, isSupabaseConfigured }}>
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
