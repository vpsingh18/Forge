import { useEffect, useRef, useState } from 'react'

// Defers a delete so it can be undone: schedule(item) hides it now and calls commit(item) after `delay` ms.
// A newer schedule() or leaving the page commits the pending one immediately; undo() drops it.
export function useUndoableDelete(commit, delay = 6000) {
    const [pending, setPending] = useState(null)
    const pendingRef = useRef(null)
    const timerRef = useRef(null)
    const commitRef = useRef(commit)

    useEffect(() => { commitRef.current = commit })

    function flush() {
        clearTimeout(timerRef.current)
        if (pendingRef.current) commitRef.current(pendingRef.current)
        pendingRef.current = null
    }

    function schedule(item) {
        flush()
        pendingRef.current = item
        setPending(item)
        timerRef.current = setTimeout(() => { flush(); setPending(null) }, delay)
    }

    function undo() {
        clearTimeout(timerRef.current)
        pendingRef.current = null
        setPending(null)
    }

    useEffect(() => () => {
        clearTimeout(timerRef.current)
        if (pendingRef.current) commitRef.current(pendingRef.current)
    }, [])

    return { pending, schedule, undo }
}
