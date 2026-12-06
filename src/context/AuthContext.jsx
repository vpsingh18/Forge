import { createContext, useContext, useState, useEffect } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { linkOwnRoleRecord } from '../services/supabaseService'
import { isUuid } from '../utils/helpers'

const AuthContext = createContext(null)

const LOCAL_ACCOUNTS_KEY = 'forge_local_member_accounts'

export function getLocalMemberAccounts() {
    try {
        const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY)
        return raw ? JSON.parse(raw) : {}
    } catch {
        return {}
    }
}

export function saveLocalMemberAccount(email, account) {
    try {
        const current = getLocalMemberAccounts()
        current[email.trim().toLowerCase()] = account
        localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(current))
    } catch {
        // Ignore storage errors
    }
}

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

async function fetchProfileUser(authUser) {
    if (!authUser) return null
    const meta = authUser.user_metadata || {}
    const { data: profile } = await supabase
        .from('profiles')
        .select('id, role, name, email, gym_name, avatar_url')
        .eq('id', authUser.id)
        .maybeSingle()

    return {
        id: authUser.id,
        email: profile?.email || authUser.email,
        name: profile?.name || meta.name || authUser.email?.split('@')[0] || 'User',
        role: profile?.role || meta.role || 'member',
        gymName: profile?.gym_name || meta.gym_name || 'Forge Fitness Hub',
        avatar: profile?.avatar_url || null,
        mustResetPassword: Boolean(meta.must_reset_password),
    }
}

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null)
    const [isLoading, setIsLoading] = useState(isSupabaseConfigured)

    useEffect(() => {
        if (!isSupabaseConfigured || !supabase) {
            setIsLoading(false)
            return
        }

        let mounted = true
        supabase.auth.getSession().then(async ({ data: { session } }) => {
            if (!mounted) return
            if (session?.user) {
                await linkOwnRoleRecord()
                const profileUser = await fetchProfileUser(session.user)
                if (mounted) setUser(profileUser)
            }
            if (mounted) setIsLoading(false)
        })

        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
            if (!mounted) return
            if (session?.user) {
                if (event === 'SIGNED_IN') {
                    await linkOwnRoleRecord()
                }
                const profileUser = await fetchProfileUser(session.user)
                if (mounted) setUser(profileUser)
            } else {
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
        await linkOwnRoleRecord()
        const profileUser = await fetchProfileUser(data.user)
        setUser(profileUser)
        return { user: profileUser, error: null }
    }

    const signUp = async ({ email, password, name, role = 'member', gymName = 'Forge Fitness Hub' }) => {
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
                    gym_name: gymName.trim() || 'Forge Fitness Hub',
                },
            },
        })
        if (error) return { user: null, needsEmailConfirmation: false, error: error.message }
        if (!data.session) {
            return { user: null, needsEmailConfirmation: true, error: null }
        }

        // Link pre-existing member/trainer row (added by owner) or create one safely via RPC
        await linkOwnRoleRecord()

        const profileUser = await fetchProfileUser(data.user)
        setUser(profileUser)
        return { user: profileUser, needsEmailConfirmation: false, error: null }
    }

    const logout = async () => {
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

            await linkOwnRoleRecord()
            const updatedUser = data?.user
                ? await fetchProfileUser(data.user)
                : { ...user, mustResetPassword: false }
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
        <AuthContext.Provider value={{ user, isLoading, login, signIn, signUp, logout, updateUserProfile, completePasswordReset, isSupabaseConfigured }}>
            {children}
        </AuthContext.Provider>
    )
}

export function useAuth() {
    const context = useContext(AuthContext)
    if (!context) throw new Error('useAuth must be used within AuthProvider')
    return context
}
