import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'
import { getUserThemePref, setUserThemePref } from '../utils/helpers'

const listeners = new Set()
const subscribe = listener => {
    listeners.add(listener)
    return () => listeners.delete(listener)
}

const POINTS = 360
const MIN_EDGE = 0.75 // the wobble never pulls the edge in further than this

// Outline of the ink blot at progress t (0 = nothing, 1 = past every corner of the screen)
function inkShape(x, y, reach, t) {
    const points = Array.from({ length: POINTS }, (_, i) => {
        const a = (i / POINTS) * Math.PI * 2
        const wobble = 0.12 * Math.sin(7 * a + t * 3) + 0.08 * Math.sin(13 * a - t * 4) + 0.05 * Math.sin(19 * a + t * 2)
        const r = (reach / MIN_EDGE) * 1.02 * t * (1 + wobble)
        return `${(x + r * Math.cos(a)).toFixed(1)}px ${(y + r * Math.sin(a)).toFixed(1)}px`
    })
    return `polygon(${points.join(',')})`
}

// Dark floods out of the origin element; going light, it drains back into it
function inkWipe(origin, toDark, update) {
    if (!origin || !document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        update()
        return
    }
    const rect = origin.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    const reach = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))

    const transition = document.startViewTransition(() => flushSync(update))
    transition.ready.then(() => {
        const ink = document.documentElement.animate(
            { clipPath: [0, 0.25, 0.5, 0.75, 1].map(t => inkShape(x, y, reach, t)) },
            {
                duration: 700,
                easing: 'ease-in-out',
                fill: 'both',
                direction: toDark ? 'normal' : 'reverse',
                pseudoElement: `::view-transition-${toDark ? 'new' : 'old'}(root)`,
            }
        )
        // left in place, its end state would also clip the next wipe
        return transition.finished.finally(() => ink.cancel())
    }).catch(() => { /* wipe skipped (e.g. toggled again mid-way): the theme itself has still changed */ })
}

/* Theme on this device: the user's own choice ('' = follow the gym theme), else the gym theme. */
export function useTheme() {
    const { user } = useAuth()
    const { state } = useApp()
    const gymTheme = state.settings?.theme || 'dark'
    const themePref = useSyncExternalStore(subscribe, () => getUserThemePref(user?.id))
    const theme = themePref || gymTheme

    // origin: the element the ink spreads from; leave it out to switch instantly
    const setThemePref = (value, origin) => {
        const next = value || gymTheme
        const update = () => {
            setUserThemePref(user?.id, value)
            listeners.forEach(listener => listener())
        }
        if (next === theme) update()
        else inkWipe(origin, next === 'dark', update)
    }

    return { theme, themePref, setThemePref }
}
