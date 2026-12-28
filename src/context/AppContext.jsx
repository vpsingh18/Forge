import { createContext, useContext, useReducer, useEffect, useCallback, useState, useRef } from 'react'
import { analytics } from '../data/analytics'
import { useAuth } from './AuthContext'
import { isSupabaseConfigured } from '../lib/supabase'
import { fetchAllData, subscribeToRealtimeChanges, db } from '../services/supabaseService'
import { DEFAULT_GYM_SETTINGS, computeMemberStatus, todayISO } from '../utils/helpers'

const AppContext = createContext(null)

const initialState = {
    members: [],
    trainers: [],
    workouts: [],
    workoutHistory: [], // archived workouts from previously assigned programs
    diets: [],
    analytics,
    programs: [],
    progressLogs: [],
    progressPhotos: {},
    photoImages: {}, // photo id -> image, loaded only on the photo pages (usePhotoImages)
    sessions: [],
    trainerAttendance: [],
    clientAttendance: [],
    notifications: [],
    messages: [],
    settings: DEFAULT_GYM_SETTINGS,
    leaderboards: [],
    myPoints: null, // { month, lifetime } from the database; null in demo mode, where localPoints() works it out
    weeklyGoals: [],
    renewalReminders: [],
    parentalConsents: [],
    memberLimit: null, // active members the gym's plan covers; going over only warns
    payments: [],
    trainerRatings: [],
    renewals: [],
    challenges: [],
    challengeParticipants: [],
    workoutLogs: [],
    leads: [],
}

// Member rates their trainer: replace their earlier rating and update that trainer's average and count
function applyTrainerRating(state, { trainerId, memberId, rating, comment }) {
    const previous = state.trainerRatings.find(r => r.trainerId === trainerId && r.memberId === memberId)
    const trainers = state.trainers.map(t => {
        if (t.id !== trainerId) return t
        const count = t.ratingCount || 0
        const total = (t.rating || 0) * count - (previous?.rating || 0) + rating
        const newCount = previous ? count : count + 1
        return { ...t, rating: Math.round(total / newCount * 10) / 10, ratingCount: newCount }
    })
    const entry = { ...previous, trainerId, memberId, rating, comment, updatedAt: new Date().toISOString() }
    return {
        ...state,
        trainers,
        trainerRatings: [entry, ...state.trainerRatings.filter(r => r !== previous)],
    }
}

// ADD_MEMBER / UPDATE_MEMBER may carry an optional action.payment (one new payment record)
function withPayment(payments, payment) {
    return payment ? [payment, ...payments] : payments
}

function recomputeTrainerClients(trainers, members) {
    return trainers.map(t => {
        const assigned = members.filter(m => m.trainerId === t.id)
        return { ...t, clientCount: assigned.length, activeClients: assigned.map(m => m.id) }
    })
}

function normalizeMemberStatus(member) {
    if (!member) return member
    return {
        ...member,
        status: computeMemberStatus(member.expiryDate, member.status),
    }
}

function appReducer(state, action) {
    switch (action.type) {
        case 'LOAD_ALL_DATA': {
            const payload = action.payload || {}
            const normalizedMembers = Array.isArray(payload.members)
                ? payload.members.map(normalizeMemberStatus)
                : state.members
            return {
                ...state,
                ...payload,
                members: normalizedMembers,
            }
        }

        case 'RESET_DATA':
            return initialState

        // ── Members CRUD ────────────────────────
        case 'ADD_MEMBER': {
            const members = [...state.members, normalizeMemberStatus(action.payload)]
            return {
                ...state,
                members,
                trainers: recomputeTrainerClients(state.trainers, members),
                payments: withPayment(state.payments, action.payment),
            }
        }

        case 'CLAIM_MEMBER': // payload { id, trainerId }; same state change, persisted via claim_member RPC
        case 'UPDATE_MEMBER': {
            const members = state.members.map(m =>
                m.id === action.payload.id ? normalizeMemberStatus({ ...m, ...action.payload }) : m
            )
            return {
                ...state,
                members,
                trainers: recomputeTrainerClients(state.trainers, members),
                payments: withPayment(state.payments, action.payment),
                // Renew also carries one membership_renewals record
                renewals: action.renewal ? [action.renewal, ...state.renewals] : state.renewals,
            }
        }

        case 'DELETE_MEMBER': {
            const members = state.members.filter(m => m.id !== action.payload)
            return {
                ...state,
                members,
                trainers: recomputeTrainerClients(state.trainers, members),
            }
        }

        case 'SET_PHOTOS_ALLOWED': // payload: { memberId, allowed }; sent by the member themselves
            return {
                ...state,
                members: state.members.map(m => m.id === action.payload.memberId ? { ...m, photosAllowed: action.payload.allowed } : m),
            }

        case 'ADD_PARENTAL_CONSENT': // payload: { memberId, parentName, parentPhone, photosAllowed }
            return {
                ...state,
                parentalConsents: [...state.parentalConsents, { ...action.payload, confirmedAt: new Date().toISOString() }],
            }

        case 'DELETE_PARENTAL_CONSENT': // payload: member id
            return { ...state, parentalConsents: state.parentalConsents.filter(c => c.memberId !== action.payload) }

        // ── Trainers CRUD ───────────────────────
        case 'ADD_TRAINER': {
            const trainers = recomputeTrainerClients([...state.trainers, action.payload], state.members)
            return { ...state, trainers }
        }

        case 'UPDATE_TRAINER':
            return {
                ...state,
                trainers: state.trainers.map(t =>
                    t.id === action.payload.id ? { ...t, ...action.payload } : t
                ),
            }

        case 'DELETE_TRAINER':
            return {
                ...state,
                trainers: state.trainers.filter(t => t.id !== action.payload),
                members: state.members.map(m =>
                    m.trainerId === action.payload ? { ...m, trainerId: null } : m
                ),
            }

        // ── Programs & Member Workout Assignment ─────
        case 'ADD_PROGRAM':
            return {
                ...state,
                programs: [...state.programs, action.payload],
            }

        case 'DELETE_PROGRAM':
            return {
                ...state,
                programs: state.programs.filter(p => p.id !== action.payload),
            }

        case 'ASSIGN_PROGRAM_TO_MEMBER': {
            // workouts/archivedAt are built once by the caller so the saved rows match what's shown
            const { memberId, program, workouts: newWorkouts, archivedAt } = action.payload
            return {
                ...state,
                members: state.members.map(m =>
                    m.id === memberId ? { ...m, assignedProgramId: program.id } : m
                ),
                workouts: [
                    ...state.workouts.filter(w => w.memberId !== memberId),
                    ...newWorkouts,
                ],
                workoutHistory: [
                    ...state.workoutHistory,
                    ...state.workouts.filter(w => w.memberId === memberId).map(w => ({ ...w, archivedAt })),
                ],
            }
        }

        // ── Progress Logs & Photos ──────────────────
        case 'ADD_PROGRESS_LOG': {
            const { memberId, log } = action.payload
            const exists = state.progressLogs.find(e => e.memberId === memberId)
            // A back-dated check-in must not overwrite the member's current weight
            const nextMembers = log.weight != null && isLatestProgressLog(exists?.logs, log)
                ? state.members.map(m => m.id === memberId ? { ...m, weight: Number(log.weight) } : m)
                : state.members
            return {
                ...state,
                members: nextMembers,
                progressLogs: exists
                    ? state.progressLogs.map(e =>
                        e.memberId === memberId
                            // One check-in per day: a new one replaces that day's entry; keep logs in date order
                            ? { ...e, logs: [...e.logs.filter(l => l.date !== log.date), log].sort((a, b) => a.date.localeCompare(b.date)) }
                            : e
                    )
                    : [...state.progressLogs, { memberId, logs: [log] }],
            }
        }

        case 'ADD_PROGRESS_PHOTO': {
            const { memberId, photo } = action.payload
            const current = state.progressPhotos[memberId] || []
            return {
                ...state,
                progressPhotos: {
                    ...state.progressPhotos,
                    [memberId]: [...current, photo],
                },
                photoImages: { ...state.photoImages, [photo.id]: photo.url },
            }
        }

        case 'LOAD_PHOTO_IMAGES':
            return { ...state, photoImages: { ...state.photoImages, ...action.payload } }

        case 'DELETE_PROGRESS_PHOTO': {
            const { memberId, photoId } = action.payload
            return {
                ...state,
                progressPhotos: {
                    ...state.progressPhotos,
                    [memberId]: (state.progressPhotos[memberId] || []).filter(p => p.id !== photoId),
                },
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
                ),
            }

        case 'CONFIRM_SESSION':
            return {
                ...state,
                sessions: state.sessions.map(s =>
                    s.id === action.payload ? { ...s, status: 'Confirmed' } : s
                ),
            }

        // payload: { id, status?, checkIn?, checkOut? }
        case 'RATE_TRAINER':
            return applyTrainerRating(state, action.payload)

        case 'UPDATE_SESSION_ATTENDANCE': {
            const { id, ...changes } = action.payload
            return {
                ...state,
                sessions: state.sessions.map(s => s.id === id ? { ...s, ...changes } : s),
            }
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
                    : [...state.trainerAttendance, action.payload],
            }

        // ── Client Attendance ────────────────────
        case 'ADD_CLIENT_ATTENDANCE':
            return {
                ...state,
                clientAttendance: [...state.clientAttendance, action.payload],
            }

        // ── Workouts, Notifications, Messages, Diets, Settings ─
        case 'TOGGLE_WORKOUT_EXERCISE':
            return {
                ...state,
                workouts: state.workouts.map(w =>
                    w.id === action.payload.workoutId
                        ? {
                            ...w,
                            exercises: w.exercises.map(e =>
                                e.id === action.payload.exerciseId
                                    ? { ...e, completed: !e.completed, completedAt: e.completed ? null : action.payload.completedAt ?? null }
                                    : e
                            ),
                        }
                        : w
                ),
            }

        case 'ADD_NOTIFICATION': // payload: one broadcast, or a list of personal reminders
            return {
                ...state,
                notifications: [].concat(action.payload, state.notifications),
            }

        // A record shown before it was saved, and the save failed: put the earlier version back, or take it off
        case 'UNDO_UNSAVED': {
            const { list, id, previous } = action.payload
            const records = state[list].flatMap(r => (r.id !== id ? [r] : previous ? [previous] : []))
            return { ...state, [list]: records, ...(list === 'members' && { trainers: recomputeTrainerClients(state.trainers, records) }) }
        }

        case 'ADD_MESSAGE':
            return {
                ...state,
                messages: [...state.messages, action.payload],
            }

        case 'SAVE_DIET_PLAN': {
            const exists = state.diets.find(d => d.memberId === action.payload.memberId)
            return {
                ...state,
                diets: exists
                    ? state.diets.map(d => d.memberId === action.payload.memberId ? { ...d, ...action.payload } : d)
                    : [...state.diets, action.payload],
            }
        }

        case 'SAVE_SETTINGS':
            return {
                ...state,
                settings: { ...state.settings, ...action.payload },
            }

        // ── Bulk Data Migration ──────────────────
        case 'BULK_IMPORT_MEMBERS': {
            const { records, updateExisting } = action.payload
            let nextMembers = [...state.members]
            for (const rec of records) {
                const normalized = normalizeMemberStatus(rec)
                const idx = nextMembers.findIndex(m => m.id === normalized.id)
                if (idx >= 0) {
                    if (updateExisting) nextMembers[idx] = normalizeMemberStatus({ ...nextMembers[idx], ...normalized })
                } else {
                    nextMembers.push(normalized)
                }
            }
            return {
                ...state,
                members: nextMembers,
                trainers: recomputeTrainerClients(state.trainers, nextMembers),
            }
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
            return {
                ...state,
                trainers: recomputeTrainerClients(nextTrainers, state.members),
            }
        }

        // ── Challenges ───────────────────────────
        // payload: full challenge; adds or replaces by id
        case 'SAVE_CHALLENGE': {
            const exists = state.challenges.some(c => c.id === action.payload.id)
            return {
                ...state,
                challenges: exists
                    ? state.challenges.map(c => c.id === action.payload.id ? action.payload : c)
                    : [action.payload, ...state.challenges],
            }
        }

        case 'DELETE_CHALLENGE':
            return {
                ...state,
                challenges: state.challenges.filter(c => c.id !== action.payload),
                challengeParticipants: state.challengeParticipants.filter(p => p.challengeId !== action.payload),
            }

        case 'ARCHIVE_CHALLENGE': // payload: { id, archivedAt }
            return { ...state, challenges: state.challenges.map(c => c.id === action.payload.id ? { ...c, ...action.payload } : c) }

        case 'JOIN_CHALLENGE':
            return { ...state, challengeParticipants: [...state.challengeParticipants, action.payload] }

        case 'LEAVE_CHALLENGE':
            return {
                ...state,
                challengeParticipants: state.challengeParticipants.filter(p =>
                    !(p.challengeId === action.payload.challengeId && p.memberId === action.payload.memberId)
                ),
            }

        case 'COMPLETE_CHALLENGE': // tiers: { completedAt?, silverAt?, goldAt? }, the tiers newly claimed
            return {
                ...state,
                challengeParticipants: state.challengeParticipants.map(p =>
                    p.challengeId === action.payload.challengeId && p.memberId === action.payload.memberId
                        ? { ...p, ...action.payload.tiers }
                        : p
                ),
            }

        // ── Leads ────────────────────────────────
        case 'ADD_LEAD':
            return {
                ...state,
                leads: [{ email: '', goal: '', trialDate: '', notes: '', ...action.payload }, ...state.leads],
            }

        case 'REFER_FRIEND': // payload: { name, phone }; members never see leads, so nothing changes here
            return state

        case 'SET_WEEKLY_GOAL': // payload: { memberId, weekStart, goal }
            return {
                ...state,
                weeklyGoals: [action.payload, ...state.weeklyGoals.filter(g => g.memberId !== action.payload.memberId || g.weekStart !== action.payload.weekStart)],
            }

        case 'ADD_RENEWAL_REMINDERS': // payload: member ids just reminded
            return {
                ...state,
                renewalReminders: [...action.payload.map(memberId => ({ memberId, sentAt: new Date().toISOString() })), ...state.renewalReminders],
            }

        case 'UPDATE_LEAD': // payload: { id, ...changed fields }
            return { ...state, leads: state.leads.map(l => l.id === action.payload.id ? { ...l, ...action.payload } : l) }

        // payload: log; memberPatch: that member's workout count. Points follow from the log itself.
        case 'ADD_WORKOUT_LOG':
            return {
                ...state,
                workoutLogs: [action.payload, ...state.workoutLogs],
                members: action.memberPatch
                    ? state.members.map(m => m.id === action.memberPatch.id ? normalizeMemberStatus({ ...m, ...action.memberPatch }) : m)
                    : state.members,
            }

        case 'BULK_UPDATE_MEMBERSHIPS': {
            const updatesById = new Map(action.payload.records.map(r => [r.id, r]))
            return {
                ...state,
                members: state.members.map(m =>
                    updatesById.has(m.id) ? normalizeMemberStatus({ ...m, ...updatesById.get(m.id) }) : m
                ),
            }
        }

        default:
            return state
    }
}

function isLatestProgressLog(logs, log) {
    return (logs || []).every(l => !l.date || l.date <= log.date)
}

// Reducer-only actions that load server data; everything else is a user change that gets persisted
// Actions undone on screen when their save fails, so trying again isn't refused as a clash or "already checked in"
const UNDO_LISTS = {
    ADD_SESSION: 'sessions',
    ADD_CLIENT_ATTENDANCE: 'clientAttendance',
    ADD_TRAINER_ATTENDANCE: 'trainerAttendance',
    ADD_MESSAGE: 'messages',
    ADD_PROGRAM: 'programs',
    UPDATE_SESSION_ATTENDANCE: 'sessions',
}

// [list, id] of every record to put back after a failed save
function unsavedRecords({ type, payload, payment, renewal }) {
    // Otherwise adding the member again is refused as a duplicate, and renewing again extends the unsaved expiry date
    if (type === 'ADD_MEMBER' || (type === 'UPDATE_MEMBER' && (payment || renewal))) {
        return [['members', payload.id], ['payments', payment?.id], ['renewals', renewal?.id]].filter(([, id]) => id)
    }
    // Not the automatic closing of past sessions (no checkIn): undoing that would start it again, endlessly
    if (type === 'UPDATE_SESSION_ATTENDANCE' && !payload.checkIn) return []
    return UNDO_LISTS[type] ? [[UNDO_LISTS[type], payload.id]] : []
}

const SYNC_ACTIONS = new Set(['LOAD_ALL_DATA', 'RESET_DATA', 'LOAD_PHOTO_IMAGES'])

function persistActionToDb(action, currentState, currentUser) {
    switch (action.type) {
        case 'ADD_MEMBER':
            return action.payment
                ? db.saveMemberWithPayment(action.payload, { payment: action.payment, isNew: true, createdBy: currentUser?.id })
                : db.addMember(action.payload)
        case 'UPDATE_MEMBER':
            return action.payment || action.renewal
                ? db.saveMemberWithPayment(action.payload, { payment: action.payment, renewal: action.renewal, createdBy: currentUser?.id })
                : db.updateMember(action.payload)
        case 'CLAIM_MEMBER':
            return db.claimMember(action.payload.id)
        case 'DELETE_MEMBER': {
            const target = currentState.members.find(m => m.id === action.payload)
            return db.deleteMember(target || { id: action.payload })
        }
        case 'BULK_IMPORT_MEMBERS': {
            const toPersist = action.payload.updateExisting
                ? action.payload.records
                : action.payload.records.filter(r => !currentState.members.some(m => m.id === r.id))
            return db.bulkImportMembers(toPersist)
        }
        case 'BULK_UPDATE_MEMBERSHIPS':
            return db.bulkImportMembers(action.payload.records)
        case 'ADD_TRAINER':
            return db.addTrainer(action.payload)
        case 'UPDATE_TRAINER':
            return db.updateTrainer(action.payload)
        case 'DELETE_TRAINER': {
            const target = currentState.trainers.find(t => t.id === action.payload)
            return db.deleteTrainer(target || { id: action.payload })
        }
        case 'BULK_IMPORT_TRAINERS': {
            const toPersist = action.payload.updateExisting
                ? action.payload.records
                : action.payload.records.filter(r => !currentState.trainers.some(t => t.id === r.id))
            return db.bulkImportTrainers(toPersist)
        }
        case 'ADD_PROGRAM':
            return db.addProgram(action.payload)
        case 'DELETE_PROGRAM':
            return db.deleteProgram(action.payload)
        case 'ASSIGN_PROGRAM_TO_MEMBER': {
            const { memberId, program, workouts, archivedAt } = action.payload
            // Link the member to the program only once its workouts are saved
            return db.swapMemberProgramWorkouts(memberId, workouts, archivedAt)
                .then(() => db.updateMember({ id: memberId, assignedProgramId: program.id }))
        }
        case 'ADD_PROGRESS_LOG': {
            const tasks = [db.addProgressLog(action.payload.memberId, action.payload.log)]
            const prevLogs = currentState.progressLogs.find(e => e.memberId === action.payload.memberId)?.logs
            if (action.payload.log?.weight != null && isLatestProgressLog(prevLogs, action.payload.log)) {
                tasks.push(db.updateMember({ id: action.payload.memberId, weight: Number(action.payload.log.weight) }))
            }
            return Promise.all(tasks)
        }
        case 'ADD_PROGRESS_PHOTO':
            return db.addProgressPhoto(action.payload.memberId, action.payload.photo)
        case 'DELETE_PROGRESS_PHOTO':
            return db.deleteProgressPhoto(action.payload.photoId)
        case 'SAVE_DIET_PLAN':
            return db.saveDietPlan(action.payload)
        case 'ADD_SESSION':
            return db.addSession(action.payload)
        case 'CANCEL_SESSION':
            return db.updateSessionStatus(action.payload, 'Cancelled')
        case 'CONFIRM_SESSION':
            return db.updateSessionStatus(action.payload, 'Confirmed')
        case 'UPDATE_SESSION_ATTENDANCE':
            return db.updateSessionAttendance(action.payload)
        case 'RATE_TRAINER':
            return db.upsertTrainerRating(action.payload)
        case 'ADD_CLIENT_ATTENDANCE':
            return db.addClientAttendance(action.payload)
        case 'ADD_TRAINER_ATTENDANCE':
            return db.upsertTrainerAttendance(action.payload)
        case 'TOGGLE_WORKOUT_EXERCISE': {
            const workout = currentState.workouts.find(w => w.id === action.payload.workoutId)
            if (!workout) return Promise.resolve()
            const updated = workout.exercises.map(e =>
                e.id === action.payload.exerciseId
                    ? { ...e, completed: !e.completed, completedAt: e.completed ? null : action.payload.completedAt ?? null }
                    : e
            )
            return db.updateWorkoutExercises(workout.id, updated)
        }
        case 'ADD_NOTIFICATION':
            return db.addNotification(action.payload)
        case 'ADD_MESSAGE':
            return db.addMessage(action.payload)
        case 'SAVE_SETTINGS':
            return db.saveGymSettings(action.payload, currentUser?.id)
        case 'SAVE_CHALLENGE':
            return db.saveChallenge(action.payload, currentUser?.id)
        case 'DELETE_CHALLENGE':
            return db.deleteChallenge(action.payload)
        case 'ARCHIVE_CHALLENGE':
            return db.archiveChallenge(action.payload)
        case 'SET_PHOTOS_ALLOWED':
            return db.setPhotosAllowed(action.payload.memberId, action.payload.allowed)
        case 'ADD_PARENTAL_CONSENT':
            return db.addParentalConsent(action.payload)
        case 'DELETE_PARENTAL_CONSENT':
            return db.deleteParentalConsent(action.payload)
        case 'JOIN_CHALLENGE':
            return db.joinChallenge(action.payload)
        case 'LEAVE_CHALLENGE':
            return db.leaveChallenge(action.payload)
        case 'COMPLETE_CHALLENGE':
            return db.completeChallenge(action.payload)
        case 'ADD_LEAD':
            return db.addLead(action.payload)
        case 'REFER_FRIEND':
            return db.referFriend(action.payload)
        case 'SET_WEEKLY_GOAL':
            return db.setWeeklyGoal(action.payload)
        case 'ADD_RENEWAL_REMINDERS':
            return db.addRenewalReminders(action.payload)
        case 'UPDATE_LEAD':
            return db.updateLead(action.payload)
        case 'ADD_WORKOUT_LOG':
            // The count is saved only if the database accepted the log; otherwise the
            // follow-up sync replaces the optimistic value with the stored one
            return db.addWorkoutLog(action.payload).then(saved => saved && action.memberPatch && db.updateMember(action.memberPatch))
        default:
            return null
    }
}

export function AppProvider({ children }) {
    const [state, rawDispatch] = useReducer(appReducer, initialState)
    const [isSyncing, setIsSyncing] = useState(false)
    const [saveError, setSaveError] = useState(false)
    const [loadedUserId, setLoadedUserId] = useState(null)
    const [loadFailed, setLoadFailed] = useState(false)
    const { user } = useAuth()
    // Derived in render so the first paint after sign-in already counts as loading (no empty-state flash).
    const isDataLoading = Boolean(isSupabaseConfigured && user && loadedUserId !== user.id)
    const stateRef = useRef(state)
    stateRef.current = state
    const userRef = useRef(user)
    userRef.current = user
    const pendingWritesRef = useRef(0)
    const isRefreshingRef = useRef(false)
    const queuedRefreshRef = useRef(false)
    const syncTimerRef = useRef(null)

    const refreshData = useCallback(async ({ silent = true } = {}) => {
        if (!userRef.current || !isSupabaseConfigured) return
        if (pendingWritesRef.current > 0 || isRefreshingRef.current) {
            queuedRefreshRef.current = true
            return
        }
        isRefreshingRef.current = true
        const userId = userRef.current.id
        if (!silent) setIsSyncing(true)
        try {
            const data = await fetchAllData()
            // Someone else may have signed in while this was loading
            if (data && pendingWritesRef.current === 0 && userRef.current?.id === userId) {
                rawDispatch({ type: 'LOAD_ALL_DATA', payload: data })
                setLoadedUserId(userId)
                setLoadFailed(false)
            }
        } catch (err) {
            // Keep the data already on screen; before the first load, the loading screen offers a retry
            console.error('Failed to sync Supabase data:', err)
            if (userRef.current?.id === userId) setLoadFailed(true)
        } finally {
            isRefreshingRef.current = false
            if (!silent) setIsSyncing(false)
            if (queuedRefreshRef.current && pendingWritesRef.current === 0) {
                queuedRefreshRef.current = false
                refreshData({ silent: true })
            }
        }
    }, [])

    const scheduleSync = useCallback((delayMs = 200) => {
        if (!userRef.current || !isSupabaseConfigured) return
        if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
        syncTimerRef.current = setTimeout(() => {
            syncTimerRef.current = null
            refreshData({ silent: true })
        }, delayMs)
    }, [refreshData])

    useEffect(() => {
        if (!saveError) return
        const timer = setTimeout(() => setSaveError(false), 5000)
        return () => clearTimeout(timer)
    }, [saveError])

    // Initial load + Realtime cross-device sync + focus/interval fallback
    useEffect(() => {
        if (!user) {
            if (syncTimerRef.current) {
                clearTimeout(syncTimerRef.current)
                syncTimerRef.current = null
            }
            rawDispatch({ type: 'RESET_DATA' })
            setSaveError(false)
            setLoadedUserId(null)
            setLoadFailed(false)
            return
        }
        if (!isSupabaseConfigured || user.role === 'admin') return // the Forge admin belongs to no gym

        let mounted = true
        refreshData({ silent: false })

        const unsubscribeRealtime = subscribeToRealtimeChanges(() => {
            if (mounted) scheduleSync(350)
        })

        const handleFocus = () => refreshData({ silent: true })
        const handleVisibility = () => {
            if (document.visibilityState === 'visible') refreshData({ silent: true })
        }
        window.addEventListener('focus', handleFocus)
        document.addEventListener('visibilitychange', handleVisibility)

        const pollInterval = setInterval(() => {
            if (document.visibilityState === 'visible') refreshData({ silent: true })
        }, 5 * 60 * 1000) // only a safety net: live updates bring in changes, and each reload is 27+ requests

        return () => {
            mounted = false
            if (syncTimerRef.current) {
                clearTimeout(syncTimerRef.current)
                syncTimerRef.current = null
            }
            unsubscribeRealtime()
            window.removeEventListener('focus', handleFocus)
            document.removeEventListener('visibilitychange', handleVisibility)
            clearInterval(pollInterval)
        }
    }, [user, refreshData, scheduleSync])

    // Optimistic dispatch + automatic Supabase persistence & sync on every change.
    // Returns a promise that resolves true once the change is stored (or needs no storing), false if it was refused or failed.
    const dispatch = useCallback((action) => {
        // Read-only gym (trial over and unpaid, or payment grace over): refuse every user change up front
        // instead of showing it and having the database reject it. Data loading still goes through.
        if (isSupabaseConfigured && userRef.current?.gymReadOnly && !SYNC_ACTIONS.has(action.type)) return Promise.resolve(false)
        const currentState = stateRef.current
        rawDispatch(action)
        if (!isSupabaseConfigured) {
            if (action.type === 'DELETE_MEMBER') {
                const target = currentState.members.find(m => m.id === action.payload)
                db.deleteMember(target || { id: action.payload })
            } else if (action.type === 'DELETE_TRAINER') {
                const target = currentState.trainers.find(t => t.id === action.payload)
                db.deleteTrainer(target || { id: action.payload })
            } else if (action.type === 'ADD_MEMBER') {
                db.restoreLocalAccess?.(action.payload?.email)
            } else if (action.type === 'ADD_TRAINER') {
                db.restoreLocalAccess?.(action.payload?.email)
            }
            return Promise.resolve(true)
        }

        const writePromise = persistActionToDb(action, currentState, userRef.current)
        if (!writePromise) return Promise.resolve(true)

        pendingWritesRef.current += 1
        return Promise.resolve(writePromise)
            .then(() => true)
            .catch(err => {
                console.error(`Failed to persist ${action.type}:`, err)
                setSaveError(true)
                for (const [list, id] of unsavedRecords(action)) {
                    rawDispatch({ type: 'UNDO_UNSAVED', payload: { list, id, previous: currentState[list].find(r => r.id === id) } })
                }
                return false
            })
            .finally(() => {
                pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1)
                if (pendingWritesRef.current === 0) {
                    scheduleSync(150)
                }
            })
    }, [scheduleSync])

    // Close sessions from past days that were never resolved: attended -> Completed, Confirmed -> No-show, Pending -> Cancelled
    useEffect(() => {
        if (isDataLoading) return
        const today = todayISO()
        for (const s of state.sessions) {
            if (s.date >= today || (s.status !== 'Confirmed' && s.status !== 'Pending')) continue
            const status = s.checkIn ? 'Completed' : s.status === 'Confirmed' ? 'No-show' : 'Cancelled'
            dispatch({ type: 'UPDATE_SESSION_ATTENDANCE', payload: { id: s.id, status } })
        }
    }, [state.sessions, isDataLoading, dispatch])

    return (
        <AppContext.Provider value={{ state, dispatch, isSyncing, isDataLoading, loadFailed, refreshData, saveError, showSaveError: () => setSaveError(true), clearSaveError: () => setSaveError(false) }}>
            {children}
        </AppContext.Provider>
    )
}

export function useApp() {
    const context = useContext(AppContext)
    if (!context) throw new Error('useApp must be used within AppProvider')
    return context
}
