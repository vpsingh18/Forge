export const analytics = {
    revenue: {
        thisMonth: 0,
        lastMonth: 0,
        target: 0,
        trend: '0%',
        collected: 0,
        breakdown: []
    },
    members: {
        total: 0,
        active: 0,
        expiring: 0,
        expired: 0,
        newThisMonth: 0,
        trend: '0%',
        breakdown: []
    },
    attendance: {
        today: 0,
        avgDaily: 0,
        peakHour: '—',
        slotUtilization: 0,
        slotPeak: '—',
        slotTrend: '0%',
        weeklyBreakdown: []
    },
    payments: {
        collected: 0,
        pending: 0,
        overdue: 0,
        overdueCount: 0,
        recentPayments: []
    },
    renewals: [],
    alerts: [],
    trainerPerformance: [],
    trainers: {
        total: 0,
        totalSessions: 0,
        avgRating: 0,
        topPerformer: '—'
    }
}
