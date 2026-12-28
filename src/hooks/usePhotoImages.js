import { useEffect, useState } from 'react'
import { useApp } from '../context/AppContext'
import { fetchPhotoImages } from '../services/supabaseService'

// The regular sync brings only photo details. This loads the images of the given photos, each one once per sign-in.
// Returns { images: { [photoId]: url }, failed, retry }.
export function usePhotoImages(photos) {
    const { state, dispatch } = useApp()
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)
    // Ten at a time: each load shortens the list, which starts the next one
    const next = photos.filter(p => !state.photoImages[p.id]).slice(0, 10).map(p => p.id).join()

    useEffect(() => {
        if (!next) return
        let cancelled = false
        fetchPhotoImages(next.split(','))
            .then(images => {
                if (cancelled) return
                setFailed(false)
                dispatch({ type: 'LOAD_PHOTO_IMAGES', payload: images })
            })
            .catch(err => {
                console.error('Failed to load progress photos:', err)
                if (!cancelled) setFailed(true)
            })
        return () => { cancelled = true }
    }, [next, attempt, dispatch])

    return {
        images: state.photoImages,
        failed: failed && next !== '',
        retry: () => { setFailed(false); setAttempt(a => a + 1) },
    }
}
