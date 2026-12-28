import { useState, useMemo, useRef, useEffect } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import ChatBubble from '../../components/ChatBubble'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, Avatar, EmptyState } from '../../components/ui'
import { generateUuid, findCurrentMember, isUuid, todayISO } from '../../utils/helpers'
import { Send } from 'lucide-react'

export default function Messages() {
    const { user } = useAuth()
    const { state, dispatch } = useApp()
    const [text, setText] = useState('')
    const messagesEndRef = useRef(null)

    const memberData = findCurrentMember(state.members, user)
    const myTrainer = memberData?.trainerId ? state.trainers.find(t => t.id === memberData.trainerId) : null
    const memberChatId = memberData?.profileId || user?.id || memberData?.id
    const trainerChatId = myTrainer?.profileId || (!isUuid(user?.id) ? myTrainer?.id : null)

    const conversation = useMemo(() => {
        if (!myTrainer) return []
        const memberIds = new Set([memberData?.profileId, memberData?.id, user?.id].filter(Boolean))
        const trainerIds = new Set([myTrainer.profileId, myTrainer.id].filter(Boolean))
        return state.messages.filter(
            m => (memberIds.has(m.senderId) && trainerIds.has(m.receiverId)) ||
                 (trainerIds.has(m.senderId) && memberIds.has(m.receiverId))
        )
    }, [state.messages, memberData, myTrainer, user?.id])

    const canSend = Boolean(text.trim() && memberChatId && trainerChatId)

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }, [conversation.length])

    const handleSend = () => {
        if (!canSend) return
        const content = text.trim()
        const msg = {
            id: generateUuid(),
            senderId: memberChatId,
            receiverId: trainerChatId,
            content,
            sentAt: todayISO()
        }
        dispatch({ type: 'ADD_MESSAGE', payload: msg }).then(ok => {
            // not sent: put it back in the box, before anything typed since
            if (!ok) setText(current => (current ? `${content}\n${current}` : content))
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
                title="Trainer"
                accentTitle="Messages"
                subtitle="Chat with your trainer"
            />

            {!myTrainer ? (
                <EmptyState title="No trainer assigned yet" description="You can send messages here once your gym assigns you a trainer." />
            ) : (<>
            <Card padding="compact" style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                <Avatar name={myTrainer?.name || 'Trainer'} size="md" />
                <div>
                    <p style={{ fontWeight: 700 }}>{myTrainer?.name || 'Assigned Trainer'}</p>
                    <p style={{ fontSize: 'var(--text-xs)', color: myTrainer?.status === 'active' ? 'var(--success)' : 'var(--text-muted)' }}>
                        ● {myTrainer?.status === 'active' ? 'Online' : 'Offline'} · {myTrainer?.specialization || 'Personal Trainer'}
                    </p>
                </div>
            </Card>

            <Card style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', padding: 'var(--space-2)', gap: 'var(--space-1)' }}>
                    {conversation.length === 0 ? (
                        <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
                            No messages yet. Say hello to {myTrainer?.name || 'your trainer'}!
                        </div>
                    ) : (
                        conversation.map(msg => (
                            <ChatBubble
                                key={msg.id}
                                message={msg}
                                isSender={msg.senderId === memberChatId || msg.senderId === memberData?.id}
                            />
                        ))
                    )}
                    <div ref={messagesEndRef} />
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 'var(--space-4)', display: 'flex', gap: 'var(--space-3)', alignItems: 'flex-end', marginTop: 'var(--space-2)' }}>
                    <textarea
                        className="input chat-input"
                        placeholder={trainerChatId ? 'Type a message...' : 'Assigned trainer has not activated their login yet'}
                        value={text}
                        onChange={e => setText(e.target.value)}
                        onKeyDown={handleKeyDown}
                        disabled={!trainerChatId}
                        rows={1}
                        style={{ flex: 1, resize: 'none' }}
                        id="message-input"
                    />
                    <button className="btn btn-primary" onClick={handleSend} disabled={!canSend} id="message-send">
                        <Send size={16} />
                    </button>
                </div>
            </Card>
            </>)}
        </PageContainer>
    )
}
