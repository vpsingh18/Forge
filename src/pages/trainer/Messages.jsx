import { useState, useMemo, useRef, useEffect } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import ChatBubble from '../../components/ChatBubble'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, Avatar, EmptyState } from '../../components/ui'
import { generateUuid, findCurrentTrainer, isUuid, formatDate, todayISO } from '../../utils/helpers'
import { Send, ArrowLeft } from 'lucide-react'
import './Messages.css'

export default function TrainerMessages() {
    const { user } = useAuth()
    const { state, dispatch } = useApp()
    const { state: navState } = useLocation()
    const [text, setText] = useState(navState?.draft || '') // text prepared by the page that opened the chat
    const messagesEndRef = useRef(null)
    const [unsent, setUnsent] = useState({}) // client id -> a message that failed to send while another chat was open
    const openClient = useRef('')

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
    const [selectedId, setSelectedId] = useState(() => searchParams.get('memberId') || '')
    const selectedMemberId = myClients.some(c => c.id === selectedId) ? selectedId : (myClients[0]?.id || '')
    // Phones show the client list or one chat, like a messaging app; desktop shows both
    const [mobileChatOpen, setMobileChatOpen] = useState(() => Boolean(searchParams.get('memberId')))
    const clientParam = searchParams.get('memberId') || ''
    const [lastClientParam, setLastClientParam] = useState(clientParam)
    if (clientParam !== lastClientParam) {
        setLastClientParam(clientParam)
        if (clientParam) {
            setSelectedId(clientParam)
            setMobileChatOpen(true)
        }
    }
    const isPhone = typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches
    const openChatId = mobileChatOpen || !isPhone ? selectedMemberId : ''

    // Per-client unread dots: incoming message ids seen in an opened chat, kept per device
    const trainerIdSet = useMemo(
        () => new Set([trainerData?.profileId, trainerData?.id, user?.id].filter(Boolean)),
        [trainerData?.profileId, trainerData?.id, user?.id]
    )
    const incomingByClient = useMemo(() => {
        const map = new Map()
        myClients.forEach(c => {
            const ids = new Set([c.profileId, c.id].filter(Boolean))
            map.set(c.id, state.messages.filter(m => m.id && ids.has(m.senderId) && trainerIdSet.has(m.receiverId)).map(m => m.id))
        })
        return map
    }, [myClients, state.messages, trainerIdSet])
    const seenKey = `forge_seen_chat_${user?.id || 'guest'}`
    const readSeen = () => {
        try {
            // First use: start from what the sidebar already counts as seen, so old chats aren't all flagged
            const raw = localStorage.getItem(seenKey) ?? localStorage.getItem(`forge_seen_msgs_${user?.id || user?.role || 'guest'}`)
            const parsed = raw ? JSON.parse(raw) : []
            return new Set(Array.isArray(parsed) ? parsed : [])
        } catch {
            return new Set()
        }
    }
    const [seenIds, setSeenIds] = useState(readSeen)
    const markSeen = (...clientIds) => {
        const seen = readSeen()
        clientIds.forEach(id => (incomingByClient.get(id) || []).forEach(mid => seen.add(mid)))
        try { localStorage.setItem(seenKey, JSON.stringify([...seen])) } catch { /* ignore storage errors */ }
        setSeenIds(seen)
    }
    // The open chat counts as read while it is on screen (storage only; its dot is hidden anyway)
    useEffect(() => {
        const ids = incomingByClient.get(openChatId)
        if (!ids?.length) return
        try {
            const raw = localStorage.getItem(seenKey)
            const seen = new Set(raw ? JSON.parse(raw) : [])
            ids.forEach(id => seen.add(id))
            localStorage.setItem(seenKey, JSON.stringify([...seen]))
        } catch { /* ignore storage errors */ }
    }, [openChatId, incomingByClient, seenKey])
    const hasUnread = c => c.id !== openChatId && (incomingByClient.get(c.id) || []).some(id => !seenIds.has(id))

    useEffect(() => { openClient.current = selectedMemberId }, [selectedMemberId])
    const putBack = content => setText(current => (current ? `${content}\n${current}` : content))
    const setSelectedMemberId = id => {
        markSeen(openChatId, id)
        if (text === navState?.draft) setText('') // the draft greets one client by name
        if (unsent[id]) {
            putBack(unsent[id])
            setUnsent(current => ({ ...current, [id]: '' }))
        }
        setSelectedId(id)
        setMobileChatOpen(true)
    }

    // Last message per client for the list preview
    const lastMessageFor = useMemo(() => {
        const map = new Map()
        state.messages.forEach(m => { map.set(m.senderId, m); map.set(m.receiverId, m) })
        return c => {
            const a = map.get(c.id), b = map.get(c.profileId)
            if (!a) return b
            if (!b) return a
            return state.messages.indexOf(a) > state.messages.indexOf(b) ? a : b
        }
    }, [state.messages])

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
        const content = text.trim()
        const clientId = selectedMemberId
        dispatch({
            type: 'ADD_MESSAGE',
            payload: {
                id: generateUuid(),
                senderId: trainerChatId,
                receiverId: clientChatId,
                content,
                sentAt: todayISO(),
            },
        }).then(ok => {
            if (ok) return
            // not sent: put it back in the box, but never into another client's chat
            if (openClient.current === clientId) putBack(content)
            else setUnsent(current => ({ ...current, [clientId]: content }))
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
        <PageContainer variant="fullHeight" className={mobileChatOpen ? 'tm-chat-open' : ''}>
            <PageHeader
                title="Member"
                accentTitle="Messages"
                subtitle="Chat directly with your assigned members"
            />

            {myClients.length === 0 ? (
                <EmptyState title="No members assigned to you yet." />
            ) : (
                <div className={`tm-layout ${mobileChatOpen ? 'tm-show-chat' : 'tm-show-list'}`}>
                    <Card className="tm-list" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                        <p className="ui-form-label" style={{ marginBottom: 4 }}>
                            Members ({myClients.length})
                        </p>
                        {myClients.map(c => {
                            const active = c.id === selectedMemberId
                            const last = lastMessageFor(c)
                            return (
                                <button
                                    key={c.id}
                                    onClick={() => setSelectedMemberId(c.id)}
                                    className={`tm-row${active ? ' tm-row--active' : ''}`}
                                >
                                    <Avatar name={c.name} size="sm" shape="rounded" className="tm-row-avatar" />
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 'var(--space-2)' }}>
                                            <p style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, fontWeight: 700, fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>
                                                {hasUnread(c) && <span className="tm-unread-dot" aria-label="New message" />}
                                                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
                                            </p>
                                            {last && <span className="font-mono" style={{ fontSize: 10, color: 'var(--text-muted)', flexShrink: 0 }}>{formatDate(last.sentAt).replace(/ \d{4}$/, '')}</span>}
                                        </div>
                                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            {last ? last.content : (c.membershipType === 'pt' ? 'PT Member' : 'Regular')}
                                        </p>
                                    </div>
                                </button>
                            )
                        })}
                    </Card>

                    <Card className="tm-chat" style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                        <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: 'var(--space-3)', marginBottom: 'var(--space-3)', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
                            <button type="button" className="tm-back" aria-label="Back to members" onClick={() => { markSeen(selectedMemberId); setMobileChatOpen(false) }}>
                                <ArrowLeft size={18} />
                            </button>
                            {selectedClient && <Avatar name={selectedClient.name} size="sm" />}
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <p style={{ fontWeight: 700 }}>{selectedClient?.name}</p>
                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{selectedClient?.goal}</p>
                            </div>
                            {!clientChatId && (
                                <span className="tag tag-warning">
                                    Member hasn&apos;t signed up yet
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
                                placeholder={clientChatId ? `Message ${selectedClient?.name}...` : 'Member must sign up to receive messages'}
                                value={text}
                                onChange={e => setText(e.target.value)}
                                onKeyDown={handleKeyDown}
                                disabled={!clientChatId}
                                rows={1}
                                className="input chat-input"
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
