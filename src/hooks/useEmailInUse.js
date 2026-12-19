import { useEffect, useState } from 'react'
import { fetchEmailsInUse } from '../services/supabaseService'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Debounced server check: is this email already used by any Forge account/record (any gym or role)?
// Returns { taken, pending }. Pass enabled=false to skip (e.g. the email is unchanged while editing).
export function useEmailInUse(email, enabled = true) {
    const normalized = (email || '').trim().toLowerCase()
    const active = enabled && EMAIL_RE.test(normalized)
    const [result, setResult] = useState({ email: '', taken: false })

    useEffect(() => {
        if (!active) return
        let cancelled = false
        const timer = setTimeout(async () => {
            const taken = (await fetchEmailsInUse([normalized])).has(normalized)
            if (!cancelled) setResult({ email: normalized, taken })
        }, 400)
        return () => { cancelled = true; clearTimeout(timer) }
    }, [normalized, active])

    const checked = result.email === normalized
    return { taken: active && checked && result.taken, pending: active && !checked }
}
