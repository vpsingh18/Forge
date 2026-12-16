import { useState, useMemo, useRef, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import ChatBubble from '../../components/ChatBubble'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, Avatar, EmptyState } from '../../components/ui'
import { generateUuid, findCurrentTrainer, isUuid } from '../../utils/helpers'
import { Send } from 'lucide-react'
import './Messages.css'

export default function TrainerMessages() {
    const { user } = useAuth()
    const { state, dispatch } = useApp()
    const [text, setText] = useState('')
    const messagesEndRef = useRef(null)

    const trainerData = findCurrentTrainer(state.trainers, user)
    // Most recent chat first (state.messages is oldest→newest); clients with no chat follow, PT first
    const myClients = useMemo(() => {
        const lastIdx = new Map()
        state.messages.forEach((m, i) => { lastIdx.set(m.senderId, i); lastIdx.set(m.receiverId, i) })
        const recency = c => Math.max(lastIdx.get(c.id) ?? -1, lastIdx.get(c.profileId) ?? -1)
        return state.members
            .filter(m => m.trainerId === trainerData?.id)
            .sort((a, b) => (recency(b) - recency(a)) || ((b.membershipType === 'pt') - (a.membershipType === 'pt')))
    }, [state.members, state.messages, trainerData?.id])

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

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }, [conversation.length, selectedMemberId])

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
        <PageContainer variant="fullHeight">
            <PageHeader
                title="Client"
                accentTitle="Messages"
                subtitle="Chat directly with your assigned clients"
            />

            {myClients.length === 0 ? (
                <EmptyState title="No clients assigned to you yet." />
            ) : (
                <div className="tm-layout">
                    <Card style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                        <p className="ui-form-label" style={{ marginBottom: 4 }}>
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
                                    <Avatar
                                        name={c.name}
                                        size="sm"
                                        shape="rounded"
                                        style={{
                                            background: active ? 'var(--accent)' : 'var(--bg-input)',
                                            color: active ? 'var(--text-inverse)' : 'var(--text-primary)',
                                        }}
                                    />
                                    <div style={{ minWidth: 0 }}>
                                        <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--text-primary)' }}>{c.name}</p>
                                        <p style={{ fontSize: 10, color: 'var(--text-muted)' }}>{c.membershipType === 'pt' ? 'PT Member' : 'Regular'}</p>
                                    </div>
                                </button>
                            )
                        })}
                    </Card>

                    <Card style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                        <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: 'var(--space-3)', marginBottom: 'var(--space-3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                            <div>
                                <p style={{ fontWeight: 700 }}>{selectedClient?.name}</p>
                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{selectedClient?.goal}</p>
                            </div>
                            {!clientChatId && (
                                <span className="tag tag-warning">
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
                            <div ref={messagesEndRef} />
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
                    </Card>
                </div>
            )}
        </PageContainer>
    )
}
