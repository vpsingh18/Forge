import { useState, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import ChatBubble from '../../components/ChatBubble'
import { getInitials, generateUuid, findCurrentTrainer, isUuid } from '../../utils/helpers'
import { Send } from 'lucide-react'

export default function TrainerMessages() {
    const { user } = useAuth()
    const { state, dispatch } = useApp()
    const [text, setText] = useState('')

    const trainerData = findCurrentTrainer(state.trainers, user)
    const myClients = useMemo(
        () => state.members.filter(m => m.trainerId === trainerData?.id),
        [state.members, trainerData?.id]
    )

    const [searchParams] = useSearchParams()
    const [selectedId, setSelectedId] = useState(() => searchParams.get('clientId') || '')
    const selectedMemberId = myClients.some(c => c.id === selectedId) ? selectedId : (myClients[0]?.id || '')
    const setSelectedMemberId = setSelectedId

    const selectedClient = myClients.find(c => c.id === selectedMemberId)
    const trainerChatId = trainerData?.profileId || user?.id || trainerData?.id
    const clientChatId = selectedClient?.profileId || (!isUuid(user?.id) ? selectedClient?.id : null)

    const conversation = useMemo(() => {
        if (!selectedClient) return []
        const trainerIds = new Set([trainerData?.profileId, trainerData?.id, user?.id].filter(Boolean))
        const clientIds = new Set([selectedClient.profileId, selectedClient.id].filter(Boolean))
        return state.messages.filter(
            m =>
                (trainerIds.has(m.senderId) && clientIds.has(m.receiverId)) ||
                (clientIds.has(m.senderId) && trainerIds.has(m.receiverId))
        )
    }, [state.messages, selectedClient, trainerData, user?.id])

    const canSend = Boolean(text.trim() && trainerChatId && clientChatId)

    const handleSend = () => {
        if (!canSend) return
        dispatch({
            type: 'ADD_MESSAGE',
            payload: {
                id: generateUuid(),
                senderId: trainerChatId,
                receiverId: clientChatId,
                content: text.trim(),
                sentAt: new Date().toISOString().split('T')[0],
            },
        })
        setText('')
    }

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            handleSend()
        }
    }

    return (
        <div className="animate-fade-in-up" style={{ height: 'calc(100vh - var(--topbar-height) - var(--space-16))', display: 'flex', flexDirection: 'column' }}>
            <div className="page-header" style={{ marginBottom: 'var(--space-4)' }}>
                <div>
                    <h1>Messages</h1>
                    <p>Chat directly with your assigned clients</p>
                </div>
            </div>

            {myClients.length === 0 ? (
                <div className="card-flat" style={{ textAlign: 'center', padding: 'var(--space-16)', color: 'var(--text-muted)' }}>
                    No clients assigned to you yet.
                </div>
            ) : (
                <div className="split-pane-240">
                    {/* Client List */}
                    <div className="card-flat" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                        <p style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 4 }}>
                            Clients ({myClients.length})
                        </p>
                        {myClients.map(c => {
                            const active = c.id === selectedMemberId
                            return (
                                <button
                                    key={c.id}
                                    onClick={() => setSelectedMemberId(c.id)}
                                    style={{
                                        display: 'flex', alignItems: 'center', gap: 10,
                                        padding: 'var(--space-3)', borderRadius: 'var(--radius-md)',
                                        border: `1px solid ${active ? 'var(--accent)' : 'transparent'}`,
                                        background: active ? 'var(--accent-glow)' : 'transparent',
                                        cursor: 'pointer', textAlign: 'left', width: '100%',
                                    }}
                                >
                                    <div style={{
                                        width: 34, height: 34, borderRadius: 8,
                                        background: active ? 'var(--accent)' : 'var(--bg-input)',
                                        color: active ? '#000' : 'var(--text-primary)',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        fontWeight: 700, fontSize: 12, flexShrink: 0,
                                    }}>
                                        {getInitials(c.name)}
                                    </div>
                                    <div style={{ minWidth: 0 }}>
                                        <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--text-primary)' }}>{c.name}</p>
                                        <p style={{ fontSize: 10, color: 'var(--text-muted)' }}>{c.membershipType === 'pt' ? 'PT Member' : 'Regular'}</p>
                                    </div>
                                </button>
                            )
                        })}
                    </div>

                    {/* Chat Pane */}
                    <div className="card-flat" style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                        <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: 'var(--space-3)', marginBottom: 'var(--space-3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div>
                                <p style={{ fontWeight: 700 }}>{selectedClient?.name}</p>
                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{selectedClient?.goal}</p>
                            </div>
                            {!clientChatId && (
                                <span className="tag tag-warning" style={{ fontSize: 11 }}>
                                    Client hasn&apos;t signed up yet
                                </span>
                            )}
                        </div>

                        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', padding: 'var(--space-2)', gap: 'var(--space-1)' }}>
                            {conversation.length === 0 ? (
                                <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
                                    No messages with {selectedClient?.name} yet.
                                </div>
                            ) : (
                                conversation.map(msg => (
                                    <ChatBubble
                                        key={msg.id}
                                        message={msg}
                                        isSender={msg.senderId === trainerChatId || msg.senderId === trainerData?.id}
                                    />
                                ))
                            )}
                        </div>

                        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 'var(--space-4)', display: 'flex', gap: 'var(--space-3)', alignItems: 'flex-end', marginTop: 'var(--space-2)' }}>
                            <textarea
                                className="input"
                                placeholder={clientChatId ? `Message ${selectedClient?.name}...` : 'Client must sign up to receive messages'}
                                value={text}
                                onChange={e => setText(e.target.value)}
                                onKeyDown={handleKeyDown}
                                disabled={!clientChatId}
                                rows={2}
                                style={{ flex: 1, resize: 'none' }}
                            />
                            <button className="btn btn-primary" onClick={handleSend} disabled={!canSend}>
                                <Send size={16} />
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
