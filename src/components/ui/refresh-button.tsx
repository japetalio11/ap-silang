import { useState } from "react"
import { RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "./button"

export function RefreshButton({ onRefresh, label = "Refresh", disabled = false, busy = false }: { onRefresh?: () => unknown | Promise<unknown>; label?: string; disabled?: boolean; busy?: boolean }) {
  const [refreshing, setRefreshing] = useState(false)
  const refresh = async () => {
    if (refreshing || busy || disabled || !onRefresh) return
    setRefreshing(true)
    try {
      await onRefresh()
      toast.success(`${label.replace(/^Refresh\s*/i, "").replace(/^./, (letter) => letter.toUpperCase()) || "Data"} refreshed`)
    } catch (error) {
      toast.error("Unable to refresh", { description: error instanceof Error ? error.message : "Please try again." })
    } finally {
      setRefreshing(false)
    }
  }
  return <Button type="button" variant="outline" size="icon" className="size-8 border-sidebar-border" aria-label={label} disabled={disabled || busy || refreshing || !onRefresh} onClick={() => void refresh()}><RefreshCw className={`size-3.5 ${refreshing || busy ? "animate-spin" : ""}`} /></Button>
}
