import { useEffect, useState } from 'react'
import { fetchAllGyms } from '../services/supabaseService'
import { isoDay } from '../utils/gyms'
import { daysUntil, todayISO } from '../utils/helpers'

const loadGyms = () => fetchAllGyms().then(({ gyms, error }) => ({
    // Clock comparison happens here, not during render
    gyms: gyms.map(g => ({
        ...g,
        on_trial: new Date(g.trial_ends_at).getTime() > Date.now(),
        trial_days_left: daysUntil(isoDay(g.trial_ends_at)),
        new_this_month: isoDay(g.created_at).slice(0, 7) === todayISO().slice(0, 7),
    })),
    error: error ? 'Could not load the gyms. Check your connection and reload the page.' : '',
}))

// Every gym on Forge, for the admin pages. gyms is null while loading and after an error.
export function useGyms() {
    const [data, setData] = useState(null) // { gyms, error }
    useEffect(() => { loadGyms().then(setData) }, [])
    return {
        gyms: data && !data.error ? data.gyms : null,
        error: data?.error || '',
        reload: () => loadGyms().then(setData),
    }
}
