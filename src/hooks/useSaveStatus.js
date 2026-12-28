import { useRef, useState } from 'react'

// Shows "Saving…" while a save is on its way and "Saved" only once it has worked.
// track(promise, onSaved, onHide): promise resolves true/false, as dispatch() does. onSaved runs when it
// worked, onHide when "Saved" goes away after `ms`. reset() makes an earlier save stop affecting the form.
export function useSaveStatus(ms = 2500) {
    const [status, setStatus] = useState('idle') // idle | saving | saved
    const latest = useRef(0)

    const track = (promise, onSaved, onHide) => {
        const id = ++latest.current
        setStatus('saving')
        promise.then(ok => {
            if (id !== latest.current) return
            if (!ok) return setStatus('idle')
            setStatus('saved')
            onSaved?.()
            setTimeout(() => {
                if (id !== latest.current) return
                setStatus('idle')
                onHide?.()
            }, ms)
        })
    }
    const reset = () => { latest.current++; setStatus('idle') }

    return { saving: status === 'saving', saved: status === 'saved', track, reset }
}
