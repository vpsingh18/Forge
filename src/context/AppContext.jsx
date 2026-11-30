import { createContext, useContext, useReducer, useEffect, useCallback, useState } from 'react'
import { analytics } from '../data/analytics'
import { useAuth } from './AuthContext'
import { isSupabaseConfigured } from '../lib/supabase'
import { fetchAllData, db } from '../services/supabaseService'

const AppContext = createContext(null)

const initialState = {
    members: [],
    trainers: [],
    workouts: [],
    diets: [],
    analytics,
    programs: [],
    progressLogs: [],
    sessions: [],
    trainerAttendance: [],
    clientAttendance: [],
    notifications: [],
    messages: []
}

function appReducer(state, action) {
    switch (action.type) {
        case 'LOAD_ALL_DATA':
            return {
                ...state,
                ...action.payload,
            }

        case 'RESET_DATA':
            return initialState

        // ── Members CRUD ────────────────────────
        case 'ADD_MEMBER':
            return { ...state, members: [...state.members, action.payload] }

        case 'UPDATE_MEMBER':
            return {
                ...state,
                members: state.members.map(m =>
                    m.id === action.payload.id ? { ...m, ...action.payload } : m
                )
            }

        case 'DELETE_MEMBER':
            return {
                ...state,
                members: state.members.filter(m => m.id !== action.payload)
            }

        // ── Trainers CRUD ───────────────────────
        case 'ADD_TRAINER':
            return { ...state, trainers: [...state.trainers, action.payload] }

        case 'UPDATE_TRAINER':
            return {
                ...state,
                trainers: state.trainers.map(t =>
                    t.id === action.payload.id ? { ...t, ...action.payload } : t
                )
            }

        case 'DELETE_TRAINER':
            return {
                ...state,
                trainers: state.trainers.filter(t => t.id !== action.payload)
            }

        // ── Programs (multi-day workout programs) ─────
        case 'ADD_PROGRAM':
            return {
                ...state,
                programs: [...state.programs, action.payload]
            }

        case 'DELETE_PROGRAM':
            return {
                ...state,
                programs: state.programs.filter(p => p.id !== action.payload)
            }

        // ── Progress Logs ────────────────────────
        case 'ADD_PROGRESS_LOG': {
            const { memberId, log } = action.payload
            const exists = state.progressLogs.find(e => e.memberId === memberId)
            return {
                ...state,
                progressLogs: exists
                    ? state.progressLogs.map(e =>
                        e.memberId === memberId
                            ? { ...e, logs: [...e.logs, log] }
                            : e
                    )
                    : [...state.progressLogs, { memberId, logs: [log] }]
            }
        }

        // ── Sessions ─────────────────────────────
        case 'ADD_SESSION':
            return { ...state, sessions: [...state.sessions, action.payload] }

        case 'CANCEL_SESSION':
            return {
                ...state,
                sessions: state.sessions.map(s =>
                    s.id === action.payload ? { ...s, status: 'Cancelled' } : s
                )
            }

        case 'CONFIRM_SESSION':
            return {
                ...state,
                sessions: state.sessions.map(s =>
                    s.id === action.payload ? { ...s, status: 'Confirmed' } : s
                )
            }

        // ── Trainer Attendance ───────────────────
        case 'ADD_TRAINER_ATTENDANCE':
            return {
                ...state,
                trainerAttendance: state.trainerAttendance.find(
                    r => r.trainerId === action.payload.trainerId && r.date === action.payload.date
                )
                    ? state.trainerAttendance.map(r =>
                        r.trainerId === action.payload.trainerId && r.date === action.payload.date
                            ? { ...r, ...action.payload }
                            : r
                    )
                    : [...state.trainerAttendance, action.payload]
            }

        // ── Client Attendance ────────────────────
        case 'ADD_CLIENT_ATTENDANCE':
            return {
                ...state,
                clientAttendance: [...state.clientAttendance, action.payload]
            }

        // ── Workouts, Notifications, Messages, Diets ─
        case 'TOGGLE_WORKOUT_EXERCISE':
            return {
                ...state,
                workouts: state.workouts.map(w =>
                    w.id === action.payload.workoutId
                        ? {
                            ...w,
                            exercises: w.exercises.map(e =>
                                e.id === action.payload.exerciseId
                                    ? { ...e, completed: !e.completed }
                                    : e
                            )
                        }
                        : w
                )
            }

        case 'ADD_NOTIFICATION':
            return {
                ...state,
                notifications: [action.payload, ...state.notifications]
            }

        case 'ADD_MESSAGE':
            return {
                ...state,
                messages: [...state.messages, action.payload]
            }

        case 'SAVE_DIET_PLAN': {
            const exists = state.diets.find(d => d.memberId === action.payload.memberId)
            return {
                ...state,
                diets: exists
                    ? state.diets.map(d => d.memberId === action.payload.memberId ? { ...d, ...action.payload } : d)
                    : [...state.diets, action.payload]
            }
        }

        // ── Bulk Data Migration ──────────────────
        case 'BULK_IMPORT_MEMBERS': {
            const { records, updateExisting } = action.payload
            let nextMembers = [...state.members]
            for (const rec of records) {
                const idx = nextMembers.findIndex(m => m.id === rec.id)
                if (idx >= 0) {
                    if (updateExisting) nextMembers[idx] = { ...nextMembers[idx], ...rec }
                } else {
                    nextMembers.push(rec)
                }
            }
            return { ...state, members: nextMembers }
        }

        case 'BULK_IMPORT_TRAINERS': {
            const { records, updateExisting } = action.payload
            let nextTrainers = [...state.trainers]
            for (const rec of records) {
                const idx = nextTrainers.findIndex(t => t.id === rec.id)
                if (idx >= 0) {
                    if (updateExisting) nextTrainers[idx] = { ...nextTrainers[idx], ...rec }
                } else {
                    nextTrainers.push(rec)
                }
            }
            return { ...state, trainers: nextTrainers }
        }

        case 'BULK_UPDATE_MEMBERSHIPS': {
            const updatesById = new Map(action.payload.records.map(r => [r.id, r]))
            return {
                ...state,
                members: state.members.map(m =>
                    updatesById.has(m.id) ? { ...m, ...updatesById.get(m.id) } : m
                )
            }
        }

        default:
            return state
    }
}

export function AppProvider({ children }) {
    const [state, rawDispatch] = useReducer(appReducer, initialState)
    const [isSyncing, setIsSyncing] = useState(false)
    const { user } = useAuth()

    // Load live data from Supabase whenever user signs in
    useEffect(() => {
        if (!user) {
            rawDispatch({ type: 'RESET_DATA' })
            return
        }
        if (!isSupabaseConfigured) return

        let mounted = true
        setIsSyncing(true)
        fetchAllData()
            .then(data => {
                if (mounted && data) {
                    rawDispatch({ type: 'LOAD_ALL_DATA', payload: data })
                }
            })
            .catch(err => console.error('Failed to load Supabase data:', err))
            .finally(() => {
                if (mounted) setIsSyncing(false)
            })

        return () => { mounted = false }
    }, [user])

    // Optimistic dispatch + background Supabase persistence
    const dispatch = useCallback((action) => {
        rawDispatch(action)
        if (!isSupabaseConfigured) return

        switch (action.type) {
            case 'ADD_MEMBER':
                db.addMember(action.payload)
                break
            case 'UPDATE_MEMBER':
                db.updateMember(action.payload)
                break
            case 'DELETE_MEMBER':
                db.deleteMember(action.payload)
                break
            case 'BULK_IMPORT_MEMBERS': {
                const toPersist = action.payload.updateExisting
                    ? action.payload.records
                    : action.payload.records.filter(r => !state.members.some(m => m.id === r.id))
                db.bulkImportMembers(toPersist)
                break
            }
            case 'BULK_UPDATE_MEMBERSHIPS':
                db.bulkImportMembers(action.payload.records)
                break
            case 'ADD_TRAINER':
                db.addTrainer(action.payload)
                break
            case 'UPDATE_TRAINER':
                db.updateTrainer(action.payload)
                break
            case 'DELETE_TRAINER':
                db.deleteTrainer(action.payload)
                break
            case 'BULK_IMPORT_TRAINERS': {
                const toPersist = action.payload.updateExisting
                    ? action.payload.records
                    : action.payload.records.filter(r => !state.trainers.some(t => t.id === r.id))
                db.bulkImportTrainers(toPersist)
                break
            }
            case 'ADD_PROGRAM':
                db.addProgram(action.payload)
                break
            case 'DELETE_PROGRAM':
                db.deleteProgram(action.payload)
                break
            case 'ADD_PROGRESS_LOG':
                db.addProgressLog(action.payload.memberId, action.payload.log)
                break
            case 'SAVE_DIET_PLAN':
                db.saveDietPlan(action.payload)
                break
            case 'ADD_SESSION':
                db.addSession(action.payload)
                break
            case 'CANCEL_SESSION':
                db.updateSessionStatus(action.payload, 'Cancelled')
                break
            case 'CONFIRM_SESSION':
                db.updateSessionStatus(action.payload, 'Confirmed')
                break
            case 'ADD_CLIENT_ATTENDANCE':
                db.addClientAttendance(action.payload)
                break
            case 'ADD_TRAINER_ATTENDANCE':
                db.upsertTrainerAttendance(action.payload)
                break
            case 'TOGGLE_WORKOUT_EXERCISE': {
                const workout = state.workouts.find(w => w.id === action.payload.workoutId)
                if (workout) {
                    const updated = workout.exercises.map(e =>
                        e.id === action.payload.exerciseId ? { ...e, completed: !e.completed } : e
                    )
                    db.updateWorkoutExercises(workout.id, updated)
                }
                break
            }
            case 'ADD_NOTIFICATION':
                db.addNotification(action.payload)
                break
            case 'ADD_MESSAGE':
                db.addMessage(action.payload)
                break
            default:
                break
        }
    }, [state.members, state.trainers, state.workouts])

    return (
        <AppContext.Provider value={{ state, dispatch, isSyncing }}>
            {children}
        </AppContext.Provider>
    )
}

export function useApp() {
    const context = useContext(AppContext)
    if (!context) throw new Error('useApp must be used within AppProvider')
    return context
}
