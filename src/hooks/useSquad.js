import { useEffect, useMemo, useState, useCallback } from 'react'
import { useAuth } from '../context/AuthContext'
import { usePlantels } from '../context/PlantelsContext'
import { usePlayers } from '../context/PlayersContext'
import { api } from '../services/data'

/**
 * Carrega, em paralelo, os conjuntos de dados que uma tela precisa
 * para a categoria selecionada. Ex.: useSquad(['overview','wellness'])
 */
const LOADERS = {
  overview: ({ clubId, plantelId }) => api.overview(clubId, plantelId),
  events: ({ clubId, plantelId, days }) => api.events(clubId, { from: new Date(Date.now() - days * 864e5).toISOString() }).then((evs) => evs.filter((e) => !e.plantel_id || e.plantel_id === plantelId)),
  alerts: ({ clubId }) => api.alerts(clubId),
  wellness: ({ ids, days }) => api.byPlayers('wellness_checkins', ids, { dateCol: 'checkin_date', sinceDays: days, order: 'checkin_date' }),
  injuries: ({ ids }) => api.byPlayers('injuries', ids, { order: 'injury_date' }),
  treatments: ({ ids }) => api.byPlayers('treatments', ids, { order: 'treated_on' }),
  exams: ({ ids }) => api.byPlayers('medical_exams', ids, { order: 'scheduled_on' }),
  records: ({ ids }) => api.byPlayers('medical_records', ids, { order: 'recorded_on' }),
  plans: ({ ids }) => api.byPlayers('nutrition_plans', ids, { order: 'valid_from' }),
  nutritionDaily: ({ ids, days }) => api.byPlayers('nutrition_daily', ids, { dateCol: 'log_date', sinceDays: Math.min(days, 14), order: 'log_date' }),
  assessments: ({ ids }) => api.byPlayers('physical_assessments', ids, { order: 'assessed_on' }),
  evaluations: ({ ids }) => api.byPlayers('technical_evaluations', ids, { order: 'evaluated_on' }),
  matchStats: ({ ids }) => api.byPlayers('match_stats', ids, { order: 'created_at' }),
  psych: ({ ids }) => api.byPlayers('psych_sessions', ids, { order: 'session_date' }),
  nutritionAssessments: ({ ids }) => api.byPlayers('nutrition_assessments', ids, { order: 'assessed_on' }),
}

export function useSquad(need = [], { days = 35 } = {}) {
  const { clubId } = useAuth()
  const { selectedPlantel } = usePlantels()
  const { players, loading: playersLoading } = usePlayers()
  const [state, setState] = useState({ loading: true, error: null })
  const [tick, setTick] = useState(0)
  const ids = useMemo(() => players.map((p) => p.id), [players])
  const key = need.join(',')

  useEffect(() => {
    if (!clubId || playersLoading) return
    let alive = true
    setState((s) => ({ ...s, loading: true, error: null }))
    const ctx = { clubId, plantelId: selectedPlantel?.id, ids, days }
    const wantLoads = need.includes('loads') || need.includes('gps')
    const wanted = [...new Set([...need.filter((n) => n !== 'loads' && n !== 'gps'), ...(wantLoads ? ['events'] : [])])]
    Promise.all(wanted.map((n) => LOADERS[n](ctx).then((d) => [n, d])))
      .then(async (pairs) => {
        const out = Object.fromEntries(pairs)
        if (wantLoads) {
          const evIds = (out.events || []).map((e) => e.id)
          if (need.includes('loads')) out.loads = (await api.loads(evIds)).filter((l) => ids.includes(l.player_id))
          if (need.includes('gps')) out.gps = (await api.gps(evIds)).filter((l) => ids.includes(l.player_id))
        }
        if (alive) setState({ loading: false, error: null, ...out })
      })
      .catch((error) => alive && setState({ loading: false, error: error.message }))
    return () => { alive = false }
  }, [clubId, selectedPlantel?.id, ids.join(','), playersLoading, key, days, tick]) // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => setTick((t) => t + 1), [])
  const playerById = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players])
  return { ...state, players, playerById, plantel: selectedPlantel, reload }
}
