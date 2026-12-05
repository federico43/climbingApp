import AsyncStorage from "@react-native-async-storage/async-storage"
import { useCallback, useEffect, useState } from "react"

// One small value kept on this phone (AsyncStorage), e.g. "this intro was
// seen". undefined while it loads, null when there's none. Best effort: a
// failed read counts as none, a failed write is ignored.
export function useStoredValue(key: string): [string | null | undefined, (value: string) => void] {
  const [value, setValue] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    setValue(undefined)
    AsyncStorage.getItem(key)
      .then((v) => { if (alive) setValue(v) })
      .catch(() => { if (alive) setValue(null) })
    return () => { alive = false }
  }, [key])
  const save = useCallback((v: string) => {
    setValue(v)
    AsyncStorage.setItem(key, v).catch(() => {})
  }, [key])
  return [value, save]
}
