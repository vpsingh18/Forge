import { useApp } from '../context/AppContext'
import { goalForWeek, mondayOf, WEEKLY_GOAL_CHOICES } from '../utils/goals'
import { addDaysISO } from '../utils/reports'
import { todayISO } from '../utils/helpers'
import { Select } from './ui'

// Picks a member's weekly goal. It applies from next Monday, so a goal can't be lowered to fit the current week.
export default function WeeklyGoalSelect({ memberId, style }) {
    const { state, dispatch } = useApp()
    const nextMonday = addDaysISO(mondayOf(todayISO()), 7)
    return (
        <Select
            size="sm"
            style={style}
            value={String(goalForWeek(state.weeklyGoals, memberId, nextMonday))}
            onChange={e => dispatch({ type: 'SET_WEEKLY_GOAL', payload: { memberId, weekStart: nextMonday, goal: Number(e.target.value) } })}
        >
            {WEEKLY_GOAL_CHOICES.map(n => <option key={n} value={String(n)}>{n} sessions</option>)}
        </Select>
    )
}
