import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import ChatBubble from '../../components/ChatBubble'
import { getInitials, generateUuid, findCurrentMember, isUuid } from '../../utils/helpers'
import { Send } from 'lucide-react'

export default function Messages() {
    const { user } = useAuth()
    const { state, dispatch } = useApp()
    const [text, setText] = useState('')

    const memberData = findCurrentMember(state.members, user)
    const myTrainer = (memberData?.trainerId && state.trainers.find(t => t.id === memberData.trainerId)) || state.trainers[0]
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

    const handleSend = () => {
        if (!canSend) return
        const msg = {
            id: generateUuid(),
            senderId: memberChatId,
            receiverId: trainerChatId,
            content: text.trim(),
            sentAt: new Date().toISOString().split('T')[0]
        }
        dispatch({ type: 'ADD_MESSAGE', payload: msg })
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
                <h1>Messages</h1>
                <p>Chat with your trainer</p>
            </div>

            {/* Trainer info bar */}
            <div className="card-flat" style={{ marginBottom: 'var(--space-4)', display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--gradient-accent)', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>
                    {getInitials(myTrainer?.name || 'Trainer')}
                </div>
                <div>
                    <p style={{ fontWeight: 700 }}>{myTrainer?.name || 'Assigned Trainer'}</p>
                    <p style={{ fontSize: 'var(--text-xs)', color: myTrainer?.status === 'active' ? 'var(--success)' : 'var(--text-muted)' }}>
                        ● {myTrainer?.status === 'active' ? 'Online' : 'Offline'} · {myTrainer?.specialization || 'Personal Trainer'}
                    </p>
                </div>
            </div>

            {/* Messages */}
            <div className="card-flat" style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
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
                </div>

                {/* Input */}
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 'var(--space-4)', display: 'flex', gap: 'var(--space-3)', alignItems: 'flex-end', marginTop: 'var(--space-2)' }}>
                    <textarea
                        className="input"
                        placeholder={trainerChatId ? 'Type a message...' : 'Assigned trainer has not activated their login yet'}
                        value={text}
                        onChange={e => setText(e.target.value)}
                        onKeyDown={handleKeyDown}
                        disabled={!trainerChatId}
                        rows={2}
                        style={{ flex: 1, resize: 'none' }}
                        id="message-input"
                    />
                    <button className="btn btn-primary" onClick={handleSend} disabled={!canSend} id="message-send">
                        <Send size={16} />
                    </button>
                </div>
            </div>
        </div>
    )
}
