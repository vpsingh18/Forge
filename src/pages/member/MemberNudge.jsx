import { useEffect, useState } from 'react'
import { useApp } from '../../context/AppContext'
import { generateUuid, todayISO } from '../../utils/helpers'
import { pickNudge } from '../../utils/goals'
import { addDaysISO } from '../../utils/reports'
import { Card } from '../../components/ui'

const readLast = key => {
    try { return JSON.parse(localStorage.getItem(key)) || {} } catch { return {} }
}

// At most one nudge every 3 days on this device; a nudge stays up for the rest of the day it appeared.
export default function MemberNudge({ memberId, daysAway, done, goal }) {
    const { state, dispatch } = useApp()
    const today = todayISO()
    const storageKey = `forge_nudge_${memberId}`
    const [last] = useState(() => readLast(storageKey))
    const due = !last.date || last.date === today || addDaysISO(last.date, 3) <= today
    const nudge = due ? pickNudge({ daysAway, done, goal }) : null
    const shown = Boolean(nudge)

    useEffect(() => {
        if (!shown) return
        try { localStorage.setItem(storageKey, JSON.stringify({ date: today })) } catch { /* storage unavailable: it may show again */ }
    }, [shown, storageKey, today])

    if (!nudge) return null

    // After a long break, offer the easiest running check-in challenge that can still be finished
    const offer = nudge.key !== 'comeback' ? null : state.challenges
        .filter(c => !c.archivedAt && c.metric === 'checkins' && !c.personalIncrease && c.startDate <= today && addDaysISO(today, c.target - 1) <= c.endDate
            && !state.challengeParticipants.some(p => p.challengeId === c.id && p.memberId === memberId))
        .sort((a, b) => a.target - b.target)[0]

    return (
        <Card
            accentPosition="left"
            title={nudge.title}
            subtitle={nudge.text}
            headerActions={offer && (
                <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => dispatch({ type: 'JOIN_CHALLENGE', payload: { id: generateUuid(), challengeId: offer.id, memberId, joinedAt: new Date().toISOString(), completedAt: null } })}
                >
                    Join {offer.title}: {offer.target} check-ins
                </button>
            )}
        />
    )
}
