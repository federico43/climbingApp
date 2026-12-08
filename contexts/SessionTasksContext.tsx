import { useAuth } from "@/components/auth-context"
import { loadLocalSessionTasks, loadSessionTasks, saveAthleteTasks, saveLocalSessionTasks, saveSessionTasks } from "@/services/sessionTasks"
import { EMPTY_TASKS, newerList, parseSessionTasks, type SessionTaskList } from "@/utils/sessionTasks"
import AsyncStorage from "@react-native-async-storage/async-storage"
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"

// The athlete's next-session tasks (docs/session-tasks.md), shared by the
// workout (adds their blocks, drops closed ones once saved), the summary's
// "Next session" card and the card on Plan / Home. Loaded once per sign-in:
// the phone copy first, then the server's if it's newer. The coach can
// change the list too (AthleteTasksScope below): Home hands over its fresh
// user row (takeServerTasks), and a save keeps the coach's edit.

interface SessionTasksValue {
  list: SessionTaskList
  // The list right now, for callbacks that can't wait for a render.
  current: () => SessionTaskList
  update: (fn: (l: SessionTaskList) => SessionTaskList) => void
  // The list on a freshly read user row (Home reads it on focus): taken when
  // it's newer, e.g. the coach changed it.
  takeServerTasks: (raw: unknown) => void
  // The first-time intro block (utils/sessionTasks.ts introTaskBlock), once
  // per phone. Seen until the phone's flag has been read.
  introSeen: boolean
  isIntroSeen: () => boolean
  markIntroSeen: () => void
  resetIntro: () => void   // dev builds: show the intro block again
}

// feature-intro-seen:<id>, like the other intros (components/schedule/FeatureIntro.tsx).
// v2: the in-workout intro; the earlier Plan pop-up version may have set v1.
const INTRO_SEEN_KEY = "feature-intro-seen:session-tasks-v2"

const SessionTasksContext = createContext<SessionTasksValue | null>(null)

export function SessionTasksProvider({ children }: { children: React.ReactNode }) {
  const userId = useAuth().User?.$id ?? null
  const [list, setList] = useState<SessionTaskList>(EMPTY_TASKS)
  const ref = useRef(list)

  const take = useCallback((loaded: SessionTaskList) => {
    const best = newerList(ref.current, loaded)
    if (best === ref.current) return
    ref.current = best
    setList(best)
  }, [])

  useEffect(() => {
    ref.current = EMPTY_TASKS
    setList(EMPTY_TASKS)
    if (!userId) return
    let alive = true
    loadLocalSessionTasks(userId).then((l) => { if (alive) take(l) })
    loadSessionTasks(userId).then((l) => { if (alive) take(l) })
    return () => { alive = false }
  }, [userId, take])

  const update = useCallback((fn: (l: SessionTaskList) => SessionTaskList) => {
    const base = ref.current
    const next = fn(base)
    if (next === base) return
    ref.current = next
    setList(next)
    // The saved list can be the change made on the coach's newer copy.
    if (userId) saveSessionTasks(userId, next, { base, change: fn }).then(take).catch(() => {})
  }, [userId, take])

  const takeServerTasks = useCallback((raw: unknown) => {
    if (!userId || raw == null) return
    const server = parseSessionTasks(raw)
    if (server.updatedAt <= ref.current.updatedAt) return
    ref.current = server
    setList(server)
    saveLocalSessionTasks(userId, server)
  }, [userId])

  const current = useCallback(() => ref.current, [])

  const [introSeen, setIntroSeen] = useState(true)
  const introRef = useRef(true)
  const marked = useRef(false)   // seen in this run, whatever the read says
  useEffect(() => {
    AsyncStorage.getItem(INTRO_SEEN_KEY).then((v) => {
      if (v === "1" || marked.current) return
      introRef.current = false
      setIntroSeen(false)
    }).catch(() => {})
  }, [])
  const isIntroSeen = useCallback(() => introRef.current, [])
  const markIntroSeen = useCallback(() => {
    marked.current = true
    introRef.current = true
    setIntroSeen(true)
    AsyncStorage.setItem(INTRO_SEEN_KEY, "1").catch(() => {})
  }, [])

  const resetIntro = useCallback(() => {
    marked.current = false
    introRef.current = false
    setIntroSeen(false)
    AsyncStorage.removeItem(INTRO_SEEN_KEY).catch(() => {})
  }, [])

  const value = useMemo(
    () => ({ list, current, update, takeServerTasks, introSeen, isIntroSeen, markIntroSeen, resetIntro }),
    [list, current, update, takeServerTasks, introSeen, isIntroSeen, markIntroSeen, resetIntro],
  )
  return <SessionTasksContext.Provider value={value}>{children}</SessionTasksContext.Provider>
}

// Outside the provider (e.g. a coach screen rendered elsewhere): an empty,
// read-only list.
const NONE: SessionTasksValue = {
  list: EMPTY_TASKS, current: () => EMPTY_TASKS, update: () => {}, takeServerTasks: () => {},
  introSeen: true, isIntroSeen: () => true, markIntroSeen: () => {}, resetIntro: () => {},
}

export function useSessionTasks(): SessionTasksValue {
  return useContext(SessionTasksContext) ?? NONE
}

// One athlete's list, for the coach (components/coach/AthleteTasksCard.tsx;
// Federico 2026-12-08: the coach sets and changes them too). The same card
// rows and sheet work inside it. `raw`: the athlete's users.nextTasks as the
// coach's screen read it. A change shows at once; the save reads the
// athlete's row first (services/sessionTasks.ts saveAthleteTasks). A failed
// save puts the list back and calls `onError`.
export function AthleteTasksScope({ athleteId, raw, onError, children }: {
  athleteId: string
  raw: unknown
  onError?: () => void
  children: React.ReactNode
}) {
  const [list, setList] = useState<SessionTaskList>(() => parseSessionTasks(raw))
  const ref = useRef(list)
  const errorRef = useRef(onError)
  errorRef.current = onError

  // A newer copy from the screen (pull to refresh).
  useEffect(() => {
    const loaded = parseSessionTasks(raw)
    if (loaded.updatedAt <= ref.current.updatedAt) return
    ref.current = loaded
    setList(loaded)
  }, [raw])

  const update = useCallback((fn: (l: SessionTaskList) => SessionTaskList) => {
    const base = ref.current
    const next = fn(base)
    if (next === base) return
    ref.current = next
    setList(next)
    saveAthleteTasks(athleteId, base, fn).then((saved) => {
      if (saved) {
        if (saved.updatedAt >= ref.current.updatedAt) { ref.current = saved; setList(saved) }
        return
      }
      // Not saved: back to what the athlete has, unless another change came since.
      if (ref.current === next) { ref.current = base; setList(base) }
      errorRef.current?.()
    })
  }, [athleteId])

  const current = useCallback(() => ref.current, [])
  const value = useMemo<SessionTasksValue>(
    () => ({ ...NONE, list, current, update }),
    [list, current, update],
  )
  return <SessionTasksContext.Provider value={value}>{children}</SessionTasksContext.Provider>
}
