import { fetchRemoteProgress, pushProgress, resetRemoteProgress } from '../lib/cloud'
import { clearLessonSteps } from '../lib/lessonAnalytics'
import { sendPendingAttempts } from './pendingAttempts'
import {
  newerSchedule,
  fullSignature,
  mergeProgress,
  heartsNow,
  type ProgressSnapshot,
} from '../lib/progress'
import { localAnswers, progressSnapshot, useProgress } from '../store/progressStore'

function hasLessonChanges(local: ProgressSnapshot, remote: ProgressSnapshot): boolean {
  return Object.values(local.lessons).some(({ lessonId, score, accuracy, material }) => {
    const saved = remote.lessons[lessonId]
    return (
      !saved ||
      score > saved.score ||
      accuracy > saved.accuracy ||
      (material?.exerciseVersion ?? 1) > (saved.material?.exerciseVersion ?? 1) ||
      (!!material && (!saved.material || material.words.some((id) => !saved.material!.words.includes(id))))
    )
  })
}

function needsUpload(local: ProgressSnapshot, remote: ProgressSnapshot): boolean {
  if (hasLessonChanges(local, remote) || heartsNow(local) > heartsNow(remote)) return true
  return Object.entries(local.wordStats).some(([id, word]) => {
    const saved = remote.wordStats[id]
    return (
      !saved ||
      word.seen > saved.seen ||
      word.errors > saved.errors ||
      word.lastErrorAt > saved.lastErrorAt ||
      ((word.schedule?.at !== saved.schedule?.at || word.schedule?.step !== saved.schedule?.step) &&
        newerSchedule(word.schedule, saved.schedule) === word.schedule)
    )
  })
}

export async function reconcileProgress(): Promise<boolean> {
  // Если во время запроса выдали награду или сбросили прогресс, читаем заново.
  for (;;) {
    if (useProgress.getState().resetPending) {
      if (!(await resetRemoteProgress())) return false
      useProgress.getState().markResetSynced()
      continue
    }

    const state = useProgress.getState()
    const answers = localAnswers(state)
    // Сохраняем идентификатор до запроса, чтобы повтор после обрыва был безопасным.
    if (!state.answers) useProgress.setState({ answers })
    const { pendingLessons, pendingReviews } = state
    const goal = state.dailyGoal
    const local = progressSnapshot(state)
    const changed = () => {
      const state = useProgress.getState()
      return (
        state.resetPending ||
        state.pendingLessons !== pendingLessons ||
        state.pendingReviews !== pendingReviews ||
        state.dailyXp !== local.dailyXp ||
        state.answers !== answers ||
        state.lessons !== local.lessons ||
        state.dailyGoal !== goal
      )
    }
    let remote = await fetchRemoteProgress(answers)
    if (changed()) continue
    if (!remote) return false

    // После исправления импорта старый снимок нельзя сливать по максимумам.
    if (remote.progressRevision && remote.progressRevision !== state.progressRevision) {
      clearLessonSteps()
      useProgress.setState({
        ...remote,
        answers: { ...answers, importedOk: 0, importedWrong: 0 },
        lessonAttempts: {},
        pendingLessons: [],
        pendingReviews: [],
        goalPending: false,
        lastAward: null,
        syncedSignature: fullSignature(remote),
      })
      return true
    }

    // Сначала начисляем каждую попытку. Иначе общий снимок импортирует новый урок
    // со второй наградой. До подтверждения снимка сохраняем очередь целиком.
    let lastAward = state.lastAward
    if (state.pendingLessons.length || state.pendingReviews.length) {
      const receipt = await sendPendingAttempts(state, remote.progressRevision, changed)
      if (changed()) continue
      if (!receipt) return false
      lastAward = receipt
      remote = await fetchRemoteProgress(answers)
      if (changed()) continue
      if (!remote) return false
      if (remote.progressRevision !== state.progressRevision) return false
    }

    const goalChange = state.goalPending && goal && goal !== remote.dailyGoal ? goal : undefined
    const confirmed =
      goalChange || needsUpload(local, remote)
        ? await pushProgress(mergeProgress(local, remote), remote.progressRevision, goalChange)
        : remote
    if (changed()) continue
    if (!confirmed || hasLessonChanges(local, confirmed)) return false

    // Учитываем ответы, сделанные во время запроса. XP за уроки и по дням
    // рассчитывает сервер, локальные оценки могут быть завышены.
    const current = progressSnapshot(useProgress.getState())
    const merged = mergeProgress(current, confirmed)
    const result = {
      ...merged,
      totalExercises: remote.totalExercises,
      totalMistakes: remote.totalMistakes,
      xp: confirmed.xp,
      dailyXp: confirmed.dailyXp,
      lessons: confirmed.lessons,
    }
    useProgress.setState({
      ...result,
      pendingLessons: [],
      pendingReviews: [],
      dailyGoal: goalChange ?? remote.dailyGoal,
      goalProgress: remote.goalProgress,
      goalPending: false,
      lastAward,
      syncedSignature: fullSignature(result),
    })
    return true
  }
}
