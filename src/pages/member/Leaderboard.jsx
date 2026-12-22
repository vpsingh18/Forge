import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { findCurrentMember } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, Avatar, EmptyState } from '../../components/ui'

const BOARDS = {
    points: { label: 'Points', about: 'Points earned this month', unit: ' pts' },
    consistent: { label: 'Most Consistent', about: 'Weekly goals met over the last 4 weeks', unit: '%' },
    improved: { label: 'Most Improved', about: 'Points above the same days of last month', unit: ' pts', plus: true },
    newcomers: { label: 'Newcomers', about: 'Points this month among members who joined in the last 60 days', unit: ' pts' },
}

// "Arjun Mehta" -> "Arjun M."; the member's own name and "Hidden member" stay as they are
const shortName = r => {
    const parts = r.name.trim().split(/\s+/)
    return r.isMe || !r.memberId || parts.length < 2 ? r.name : `${parts[0]} ${parts[parts.length - 1][0]}.`
}

const MEDALS = { 1: '🥇', 2: '🥈', 3: '🥉' }

// What a member sees about their own place. Below the middle there is no rank, only the next step.
function ownMessage(me, board) {
    if (me.rank) return `You're in the top ${Math.max(1, Math.ceil(me.rank / me.total * 100))}% of ${me.total} members`
    if (board === 'consistent') return 'Meet your weekly goal to move up'
    if (!me.score) return board === 'improved' ? 'Beat your last month to appear here' : 'Your next check-in earns 20 points'
    return `${me.pointsToNext} points to move up a place`
}

export default function Leaderboard() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const memberData = findCurrentMember(state.members, user)
    const [board, setBoard] = useState('points')
    const { about, unit, plus } = BOARDS[board]

    // The database lists only the top half (10 at most) plus the member's own row
    const rows = state.leaderboards.filter(r => r.board === board)
    const listed = rows.filter(r => !r.isMe || r.rank)
    const me = rows.find(r => r.isMe)
    const month = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

    return (
        <PageContainer>
            <PageHeader
                title="Gym"
                accentTitle="Leaderboard"
                subtitle={`${month} · ${about}`}
                actions={Object.entries(BOARDS).map(([key, b]) => (
                    <button key={key} type="button" aria-pressed={board === key} className={`btn btn-sm ${board === key ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setBoard(key)}>{b.label}</button>
                ))}
            />

            {me && (
                <Card accentPosition="left" title={me.rank ? `#${me.rank}` : `${plus && me.score ? '+' : ''}${me.score}${unit}`} subtitle={ownMessage(me, board)} />
            )}

            {listed.length === 0 ? (
                <EmptyState title="No rankings yet" description="Members appear here as soon as they earn a place this month." />
            ) : (
                <Card>
                    {listed.map((r, i) => (
                        <div key={r.memberId || `hidden-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)', padding: 'var(--space-4) var(--space-2)', borderBottom: '1px solid var(--border)', background: r.isMe ? 'var(--accent-glow)' : 'transparent', borderRadius: r.isMe ? 'var(--radius-md)' : 0 }}>
                            <div className="font-mono" style={{ width: 32, textAlign: 'center', fontWeight: 700, color: r.rank <= 3 ? 'var(--accent)' : 'var(--text-muted)', fontSize: r.rank <= 3 ? 'var(--text-lg)' : 'var(--text-base)' }}>
                                {MEDALS[r.rank] || `#${r.rank}`}
                            </div>
                            <Avatar name={shortName(r)} size="sm" />
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <p style={{ fontWeight: r.isMe ? 700 : 600, fontSize: 'var(--text-sm)' }}>{shortName(r)} {r.isMe && <span style={{ color: 'var(--accent)', fontSize: 'var(--text-xs)' }}>← You</span>}</p>
                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>{r.activeDays} active day{r.activeDays === 1 ? '' : 's'} this month</p>
                            </div>
                            <div className="font-mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>{plus ? '+' : ''}{r.score.toLocaleString()}{unit}</div>
                        </div>
                    ))}
                </Card>
            )}

            {memberData && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                    <input
                        type="checkbox"
                        checked={Boolean(memberData.hideFromLeaderboard)}
                        onChange={e => dispatch({ type: 'UPDATE_MEMBER', payload: { id: memberData.id, hideFromLeaderboard: e.target.checked } })}
                    />
                    Hide my name from other members
                </label>
            )}
        </PageContainer>
    )
}
