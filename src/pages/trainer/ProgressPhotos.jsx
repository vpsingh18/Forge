import { useState, useRef, useEffect } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { Camera, Upload, X, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { generateUuid, findCurrentTrainer, todayISO } from '../../utils/helpers'
import { isSupabaseConfigured } from '../../lib/supabase'
import PageContainer from '../../layouts/PageContainer'
import Modal from '../../components/Modal'
import { useUndoableDelete } from '../../hooks/useUndoableDelete'
import { usePhotoImages } from '../../hooks/usePhotoImages'
import { PageHeader, Card, Avatar, EmptyState } from '../../components/ui'
import './ProgressPhotos.css'

// Redraws a photo at most 1,280 px on its longer side as a JPEG (a few hundred KB instead of several MB).
// This also drops the hidden details phones add, such as where it was taken. Rejects if the browser can't read the file.
async function shrinkPhoto(file) {
    const src = URL.createObjectURL(file)
    try {
        const img = new Image()
        img.src = src
        await img.decode()
        const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.naturalWidth * scale)
        canvas.height = Math.round(img.naturalHeight * scale)
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
        return canvas.toDataURL('image/jpeg', 0.8)
    } finally {
        URL.revokeObjectURL(src)
    }
}

export default function ProgressPhotos() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const trainerData = findCurrentTrainer(state.trainers, user)
    const myClients = state.members.filter(m => m.trainerId === trainerData?.id)
    const ptClients = myClients.filter(c => c.membershipType === 'pt')

    const [confirmDelete, setConfirmDelete] = useState(null)
    const { pending: pendingDelete, schedule: scheduleDelete, undo: undoDelete } = useUndoableDelete(
        ({ clientId, photoId }) => dispatch({ type: 'DELETE_PROGRESS_PHOTO', payload: { memberId: clientId, photoId } })
    )
    const allPhotos = state.progressPhotos || {}
    // Hide a photo whose delete is waiting out its undo window
    const photos = pendingDelete
        ? { ...allPhotos, [pendingDelete.clientId]: (allPhotos[pendingDelete.clientId] ?? []).filter(p => p.id !== pendingDelete.photoId) }
        : allPhotos
    const [selectedId, setSelectedId] = useState(null)
    const selectedClientId = ptClients.some(c => c.id === selectedId) ? selectedId : (ptClients[0]?.id ?? null)
    const setSelectedClientId = setSelectedId
    const [lightbox, setLightbox] = useState(null)

    useEffect(() => {
        if (!lightbox) return
        const onKey = e => { if (e.key === 'Escape') setLightbox(null) }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
    }, [lightbox])
    const fileRef = useRef(null)

    const [uploading, setUploading] = useState(false)
    const [unreadable, setUnreadable] = useState([])

    async function handleUpload(e) {
        const files = Array.from(e.target.files)
        e.target.value = ''
        if (!files.length || !selectedClientId) return
        setUploading(true)
        setUnreadable([])
        const failed = []
        // One at a time, so several large photos don't fill a phone's memory
        for (const file of files) {
            try {
                const url = await shrinkPhoto(file)
                dispatch({
                    type: 'ADD_PROGRESS_PHOTO',
                    payload: { memberId: selectedClientId, photo: { id: generateUuid(), memberId: selectedClientId, url, caption: '', date: todayISO() } },
                })
            } catch {
                failed.push(file.name)
            }
        }
        setUnreadable(failed)
        setUploading(false)
    }

    const clientPhotos = photos[selectedClientId] ?? []
    const { images, failed: photosFailed, retry: retryPhotos } = usePhotoImages(clientPhotos)
    const selectedClient = ptClients.find(c => c.id === selectedClientId)

    // Demo mode keeps nothing between logins, so a member could never have allowed photos there
    const canUpload = !isSupabaseConfigured || selectedClient?.photosAllowed === true

    return (
        <PageContainer>
            <PageHeader
                title="Progress"
                accentTitle="Photos"
                subtitle={`Visual check-ins · ${ptClients.length} PT member${ptClients.length !== 1 ? 's' : ''}`}
            />

            {ptClients.length === 0 ? (
                <EmptyState
                    icon={<Camera size={40} strokeWidth={1.5} />}
                    title="No PT members assigned"
                />
            ) : (
                <div className="pp-layout">
                    <Card>
                        <p className="ui-form-label" style={{ marginBottom: 'var(--space-3)' }}>PT Members</p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
                            {ptClients.map(c => {
                                const count = (photos[c.id] ?? []).length
                                const isSelected = selectedClientId === c.id
                                return (
                                    <button
                                        key={c.id}
                                        onClick={() => setSelectedClientId(c.id)}
                                        style={{
                                            display: 'flex', alignItems: 'center', gap: 10,
                                            padding: 'var(--space-3)', borderRadius: 'var(--radius-md)',
                                            border: `1px solid ${isSelected ? 'var(--accent)' : 'transparent'}`,
                                            background: isSelected ? 'var(--accent-glow)' : 'transparent',
                                            cursor: 'pointer', width: '100%', textAlign: 'left',
                                            transition: 'all 0.15s',
                                        }}
                                    >
                                        <Avatar
                                            name={c.name}
                                            size="sm"
                                            shape="rounded"
                                            style={{
                                                background: isSelected ? 'var(--accent)' : 'var(--bg-input)',
                                                color: isSelected ? 'var(--text-inverse)' : 'var(--text-primary)',
                                            }}
                                        />
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <p style={{ fontWeight: 600, fontSize: 'var(--text-sm)', color: isSelected ? 'var(--accent)' : 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                {c.name}
                                            </p>
                                            <p style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                                                {count} photo{count !== 1 ? 's' : ''}
                                            </p>
                                        </div>
                                    </button>
                                )
                            })}
                        </div>
                    </Card>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                            <div>
                                <h2 style={{ fontWeight: 700, fontSize: 'var(--text-lg)', marginBottom: 0 }}>{selectedClient?.name}</h2>
                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 2 }}>
                                    {clientPhotos.length} photo{clientPhotos.length !== 1 ? 's' : ''}
                                </p>
                            </div>
                            <>
                                <input type="file" accept="image/*" multiple ref={fileRef} style={{ display: 'none' }} onChange={handleUpload} />
                                <button className="btn btn-primary btn-sm" onClick={() => fileRef.current?.click()} disabled={!canUpload || uploading}>
                                    <Upload size={15} /> {uploading ? 'Adding...' : 'Upload Photos'}
                                </button>
                            </>
                        </div>

                        {!canUpload && (
                            <p role="status" style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                                {selectedClient?.name} {selectedClient?.photosAllowed === false ? 'doesn’t allow' : 'hasn’t allowed'} new progress photos. They can turn them on in their Forge profile.
                            </p>
                        )}

                        {unreadable.length > 0 && (
                            <p role="alert" style={{ fontSize: 'var(--text-sm)', color: 'var(--danger)' }}>
                                Couldn’t open {unreadable.join(', ')}. Use a JPG or PNG photo.
                            </p>
                        )}

                        {photosFailed && (
                            <p role="alert" style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                                Some photos couldn’t be loaded. <button className="btn btn-secondary btn-sm" onClick={retryPhotos}>Try again</button>
                            </p>
                        )}

                        {clientPhotos.length === 0 ? (
                            <EmptyState
                                variant="dashed"
                                icon={<Camera size={40} strokeWidth={1.5} />}
                                title="No photos yet"
                                description={canUpload ? 'Use the Upload Photos button above to add progress photos' : undefined}
                            />
                        ) : (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 'var(--space-4)' }}>
                                {clientPhotos.map((photo, idx) => (
                                    <div
                                        key={photo.id}
                                        style={{ position: 'relative', aspectRatio: '3/4', borderRadius: 'var(--radius-lg)', overflow: 'hidden', border: '1px solid var(--border)', cursor: 'pointer', transition: 'transform 0.15s, box-shadow 0.15s' }}
                                        onClick={() => setLightbox({ clientId: selectedClientId, index: idx })}
                                        onMouseEnter={e => {
                                            e.currentTarget.style.transform = 'scale(1.02)'
                                            e.currentTarget.style.boxShadow = 'var(--shadow-md)'
                                            e.currentTarget.querySelector('.del-btn').style.opacity = '1'
                                        }}
                                        onMouseLeave={e => {
                                            e.currentTarget.style.transform = 'scale(1)'
                                            e.currentTarget.style.boxShadow = 'none'
                                            e.currentTarget.querySelector('.del-btn').style.opacity = '0'
                                        }}
                                    >
                                        <img src={images[photo.id]} alt={`Progress ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: 'var(--space-2) var(--space-3)', background: 'linear-gradient(to top, rgba(0,0,0,0.75), transparent)', fontSize: 10, color: '#fff', fontWeight: 600 }}>
                                            {new Date(photo.date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                                        </div>
                                        <button
                                            className="del-btn"
                                            onClick={e => { e.stopPropagation(); setConfirmDelete({ clientId: selectedClientId, photoId: photo.id }) }}
                                            aria-label="Delete photo"
                                            style={{ position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: '50%', background: 'rgba(239,68,68,0.85)', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0, transition: 'opacity 0.15s' }}
                                        >
                                            <X size={13} />
                                        </button>
                                    </div>
                                ))}

                                {canUpload && !uploading && <div
                                    onClick={() => fileRef.current?.click()}
                                    style={{ aspectRatio: '3/4', borderRadius: 'var(--radius-lg)', border: '2px dashed var(--border)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer', color: 'var(--text-muted)', transition: 'all 0.15s' }}
                                    onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)' }}
                                    onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-muted)' }}
                                >
                                    <Plus size={26} />
                                    <span style={{ fontSize: 11, fontWeight: 600 }}>Add Photo</span>
                                </div>}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {lightbox && (() => {
                const imgs = photos[lightbox.clientId] ?? []
                const photo = imgs[lightbox.index]
                if (!photo) return null
                const client = ptClients.find(c => c.id === lightbox.clientId)
                return (
                    <div
                        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 300, padding: 'var(--space-6)' }}
                        onClick={() => setLightbox(null)}
                    >
                        {lightbox.index > 0 && (
                            <button
                                onClick={e => { e.stopPropagation(); setLightbox(p => ({ ...p, index: p.index - 1 })) }}
                                style={{ position: 'absolute', left: 24, width: 44, height: 44, borderRadius: '50%', background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                            >
                                <ChevronLeft size={22} />
                            </button>
                        )}

                        <div onClick={e => e.stopPropagation()} style={{ maxWidth: 480, width: '100%', borderRadius: 'var(--radius-xl)', overflow: 'hidden', boxShadow: 'var(--shadow-lg)' }}>
                            <img src={images[photo.id]} alt="Progress" style={{ width: '100%', display: 'block', maxHeight: '80vh', objectFit: 'contain', background: '#000' }} />
                            <div style={{ background: 'var(--bg-card)', padding: 'var(--space-4) var(--space-5)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <div>
                                    <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{client?.name}</p>
                                    <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                        {new Date(photo.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                                    </p>
                                </div>
                                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{lightbox.index + 1} / {imgs.length}</span>
                            </div>
                        </div>

                        {lightbox.index < imgs.length - 1 && (
                            <button
                                onClick={e => { e.stopPropagation(); setLightbox(p => ({ ...p, index: p.index + 1 })) }}
                                style={{ position: 'absolute', right: 24, width: 44, height: 44, borderRadius: '50%', background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                            >
                                <ChevronRight size={22} />
                            </button>
                        )}

                        <button
                            onClick={() => setLightbox(null)}
                            style={{ position: 'absolute', top: 16, right: 16, width: 36, height: 36, borderRadius: '50%', background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                            <X size={18} />
                        </button>
                    </div>
                )
            })()}

            <Modal isOpen={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="Delete Photo">
                <div className="ui-form">
                    <p style={{ marginBottom: 'var(--space-4)', color: 'var(--text-secondary)' }}>
                        Delete this progress photo? You can undo for a few seconds afterwards.
                    </p>
                    <div className="ui-form-actions ui-form-actions--end ui-form-actions--bordered">
                        <button className="btn btn-secondary btn-sm" onClick={() => setConfirmDelete(null)}>Cancel</button>
                        <button className="btn btn-danger btn-sm" onClick={() => { scheduleDelete(confirmDelete); setConfirmDelete(null) }}>Delete Photo</button>
                    </div>
                </div>
            </Modal>

            {pendingDelete && (
                <div role="status" style={{ position: 'fixed', bottom: 'var(--space-6)', left: '50%', transform: 'translateX(-50%)', zIndex: 400, display: 'flex', alignItems: 'center', gap: 'var(--space-4)', padding: 'var(--space-3) var(--space-4)', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-lg)', fontSize: 'var(--text-sm)' }}>
                    Photo deleted
                    <button className="btn btn-secondary btn-sm" onClick={undoDelete}>Undo</button>
                </div>
            )}
        </PageContainer>
    )
}
