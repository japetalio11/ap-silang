import { useCallback, useEffect, useMemo, useState } from "react"
import { format, isValid } from "date-fns"
import { Activity, AlertTriangle, Moon, Search, Sun } from "lucide-react"
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { StatusBadge } from "@/components/ui/status-badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TableEmptyState } from "@/components/ui/table-empty-state"
import { getMotherSelfMonitoringLogs, type SelfMonitoringLog } from "../api"

type PeriodFilter = "all" | "morning" | "evening" | "high"

type DailyGroupedRow = {
  dateKey: string
  displayDate: string
  morning: SelfMonitoringLog | null
  evening: SelfMonitoringLog | null
  allLogs: SelfMonitoringLog[]
  hasHighBp: boolean
  hasElevatedBp: boolean
}

function classifyBp(systolic: number, diastolic: number): "High" | "Elevated" | "Low" | "Normal" {
  if (systolic >= 140 || diastolic >= 90) return "High"
  if (systolic >= 130 || diastolic >= 80) return "Elevated"
  if (systolic < 90 || diastolic < 60) return "Low"
  return "Normal"
}

function bpBadgeStatus(systolic: number, diastolic: number): { status: string; label: string } {
  const cls = classifyBp(systolic, diastolic)
  if (cls === "High") return { status: "High Risk", label: "High BP" }
  if (cls === "Elevated") return { status: "Moderate Risk", label: "Elevated" }
  if (cls === "Low") return { status: "Pending", label: "Low BP" }
  return { status: "Low Risk", label: "Normal" }
}

function toDateKey(raw?: string | null): string {
  if (!raw) return ""
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/)
  if (match) return match[1]
  const parsed = new Date(raw)
  return isValid(parsed) ? format(parsed, "yyyy-MM-dd") : ""
}

function formatDayHeading(dateKey: string): string {
  if (!dateKey) return "—"
  const parsed = new Date(`${dateKey}T00:00:00`)
  return isValid(parsed) ? format(parsed, "MMM d, yyyy (EEE)") : dateKey
}

function renderSlotSummary(log: SelfMonitoringLog | null) {
  if (!log) {
    return <span className="text-xs text-muted-foreground">Not logged</span>
  }
  const badge = bpBadgeStatus(log.bp_systolic, log.bp_diastolic)
  const extras = [
    log.pulse_rate_bpm != null ? `${log.pulse_rate_bpm} bpm` : null,
    log.temperature_celsius != null ? `${log.temperature_celsius} °C` : null,
    log.weight_kg != null ? `${log.weight_kg} kg` : null,
    log.fetal_movement_count != null ? `${log.fetal_movement_count} kicks` : null,
  ].filter(Boolean)

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-semibold text-foreground">
          {log.bp_systolic}/{log.bp_diastolic} mmHg
        </span>
        <StatusBadge status={badge.status} label={badge.label} />
      </div>
      {extras.length > 0 && (
        <span className="text-[11px] text-muted-foreground">{extras.join(" · ")}</span>
      )}
    </div>
  )
}

export function SelfMonitoringTab({
  token,
  motherId,
  refreshTrigger = 0,
  onCountChange,
}: {
  token?: string
  motherId: string
  refreshTrigger?: number
  onCountChange?: (count: number) => void
}) {
  const [logs, setLogs] = useState<SelfMonitoringLog[]>([])
  const [loading, setLoading] = useState(true)
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("all")
  const [search, setSearch] = useState("")

  const loadLogs = useCallback(async () => {
    if (!token || !motherId) {
      setLogs([])
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const result = await getMotherSelfMonitoringLogs(token, motherId)
      setLogs(result)
      onCountChange?.(result.length)
    } catch {
      setLogs([])
    } finally {
      setLoading(false)
    }
  }, [token, motherId, onCountChange])

  useEffect(() => {
    void loadLogs()
  }, [loadLogs, refreshTrigger])

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase()
    return logs.filter((log) => {
      if (periodFilter === "morning" && log.period !== "morning") return false
      if (periodFilter === "evening" && log.period !== "evening") return false
      if (periodFilter === "high" && classifyBp(log.bp_systolic, log.bp_diastolic) !== "High") return false
      if (!q) return true
      const text = [
        toDateKey(log.recorded_date),
        formatDayHeading(toDateKey(log.recorded_date)),
        log.period,
        `${log.bp_systolic}/${log.bp_diastolic}`,
        log.symptoms,
        log.notes,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      return text.includes(q)
    })
  }, [logs, periodFilter, search])

  const groupedRows = useMemo<DailyGroupedRow[]>(() => {
    const map = new Map<string, DailyGroupedRow>()
    for (const log of filteredLogs) {
      const dateKey = toDateKey(log.recorded_date) || "unknown"
      let entry = map.get(dateKey)
      if (!entry) {
        entry = {
          dateKey,
          displayDate: formatDayHeading(dateKey),
          morning: null,
          evening: null,
          allLogs: [],
          hasHighBp: false,
          hasElevatedBp: false,
        }
        map.set(dateKey, entry)
      }
      entry.allLogs.push(log)
      if (log.period === "morning" && !entry.morning) entry.morning = log
      if (log.period === "evening" && !entry.evening) entry.evening = log
      const cls = classifyBp(log.bp_systolic, log.bp_diastolic)
      if (cls === "High") entry.hasHighBp = true
      if (cls === "Elevated") entry.hasElevatedBp = true
    }
    return Array.from(map.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey))
  }, [filteredLogs])

  const summary = useMemo(() => {
    const latestMorning = logs.find((l) => l.period === "morning") ?? null
    const latestEvening = logs.find((l) => l.period === "evening") ?? null
    const highCount = logs.filter((l) => classifyBp(l.bp_systolic, l.bp_diastolic) === "High").length
    const cutoff = Date.now() - 7 * 86_400_000
    const recent = logs.filter((l) => {
      const t = new Date(l.recorded_date).getTime()
      return !Number.isNaN(t) && t >= cutoff
    })
    const avgSys = recent.length ? Math.round(recent.reduce((sum, l) => sum + l.bp_systolic, 0) / recent.length) : null
    const avgDia = recent.length ? Math.round(recent.reduce((sum, l) => sum + l.bp_diastolic, 0) / recent.length) : null
    return { latestMorning, latestEvening, highCount, avgSys, avgDia, recentCount: recent.length }
  }, [logs])

  const chartData = useMemo(() => {
    const byDate = new Map<string, { date: string; amSys?: number; amDia?: number; pmSys?: number; pmDia?: number }>()
    for (const log of logs) {
      const key = toDateKey(log.recorded_date)
      if (!key) continue
      const existing = byDate.get(key) ?? { date: format(new Date(`${key}T00:00:00`), "MMM d") }
      if (log.period === "morning" && existing.amSys === undefined) {
        existing.amSys = log.bp_systolic
        existing.amDia = log.bp_diastolic
      }
      if (log.period === "evening" && existing.pmSys === undefined) {
        existing.pmSys = log.bp_systolic
        existing.pmDia = log.bp_diastolic
      }
      byDate.set(key, existing)
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([, val]) => val)
  }, [logs])

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <Skeleton key={idx} className="h-20 w-full rounded-md" />
          ))}
        </div>
        <Skeleton className="h-52 w-full rounded-md" />
      </div>
    )
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <div className="flex items-start gap-2.5 rounded-md border border-sky-500/30 bg-sky-500/10 px-3 py-2.5 text-xs text-sky-900 dark:text-sky-200">
        <Activity className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400" />
        <div>
          <p className="font-semibold">Patient Self-Monitored Vitals (Separate from Clinical Staff Evaluations)</p>
          <p className="mt-0.5 text-[11px] opacity-90">
            Morning and evening blood pressure readings and daily notes recorded directly by the mother via the Silang mobile app.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="rounded-md border-sidebar-border shadow-none ring-0">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 px-3 pb-1 pt-3">
            <CardTitle className="text-[11px] font-medium text-muted-foreground">Latest Morning BP</CardTitle>
            <Sun className="size-3.5 text-amber-500" />
          </CardHeader>
          <CardContent className="px-3 pb-3">
            <p className="text-base font-semibold text-foreground">
              {summary.latestMorning ? `${summary.latestMorning.bp_systolic}/${summary.latestMorning.bp_diastolic}` : "—"}
              {summary.latestMorning && <span className="ml-1 text-[11px] font-normal text-muted-foreground">mmHg</span>}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {summary.latestMorning ? formatDayHeading(toDateKey(summary.latestMorning.recorded_date)) : "No AM entry yet"}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-md border-sidebar-border shadow-none ring-0">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 px-3 pb-1 pt-3">
            <CardTitle className="text-[11px] font-medium text-muted-foreground">Latest Evening BP</CardTitle>
            <Moon className="size-3.5 text-indigo-500" />
          </CardHeader>
          <CardContent className="px-3 pb-3">
            <p className="text-base font-semibold text-foreground">
              {summary.latestEvening ? `${summary.latestEvening.bp_systolic}/${summary.latestEvening.bp_diastolic}` : "—"}
              {summary.latestEvening && <span className="ml-1 text-[11px] font-normal text-muted-foreground">mmHg</span>}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {summary.latestEvening ? formatDayHeading(toDateKey(summary.latestEvening.recorded_date)) : "No PM entry yet"}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-md border-sidebar-border shadow-none ring-0">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 px-3 pb-1 pt-3">
            <CardTitle className="text-[11px] font-medium text-muted-foreground">7-Day Average BP</CardTitle>
            <Activity className="size-3.5 text-emerald-600" />
          </CardHeader>
          <CardContent className="px-3 pb-3">
            <p className="text-base font-semibold text-foreground">
              {summary.avgSys != null && summary.avgDia != null ? `${summary.avgSys}/${summary.avgDia}` : "—"}
              {summary.avgSys != null && <span className="ml-1 text-[11px] font-normal text-muted-foreground">mmHg</span>}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {summary.recentCount} reading{summary.recentCount === 1 ? "" : "s"} in last 7 days
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-md border-sidebar-border shadow-none ring-0">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 px-3 pb-1 pt-3">
            <CardTitle className="text-[11px] font-medium text-muted-foreground">High BP Alerts</CardTitle>
            <AlertTriangle className={`size-3.5 ${summary.highCount > 0 ? "text-rose-500" : "text-muted-foreground"}`} />
          </CardHeader>
          <CardContent className="px-3 pb-3">
            <p className={`text-base font-semibold ${summary.highCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-foreground"}`}>
              {summary.highCount}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Readings ≥ 140/90 mmHg</p>
          </CardContent>
        </Card>
      </div>

      {chartData.length > 0 && (
        <Card className="rounded-md border-sidebar-border shadow-none ring-0">
          <CardHeader className="px-4 pb-2 pt-3">
            <CardTitle className="text-xs font-semibold">Morning vs Evening Blood Pressure Trend (Last 14 Days)</CardTitle>
          </CardHeader>
          <CardContent className="px-2 pb-3">
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis domain={[50, 180]} tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ fontSize: "12px", borderRadius: "8px" }} />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <ReferenceLine y={140} stroke="#ef4444" strokeDasharray="4 4" />
                  <Line type="monotone" dataKey="amSys" name="Morning Systolic" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} connectNulls />
                  <Line type="monotone" dataKey="pmSys" name="Evening Systolic" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} connectNulls />
                  <Line type="monotone" dataKey="amDia" name="Morning Diastolic" stroke="#fbbf24" strokeDasharray="3 3" strokeWidth={1.5} dot={{ r: 2 }} connectNulls />
                  <Line type="monotone" dataKey="pmDia" name="Evening Diastolic" stroke="#818cf8" strokeDasharray="3 3" strokeWidth={1.5} dot={{ r: 2 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by date, BP, or symptoms..."
            className="h-8 bg-muted/70 pl-8 text-xs dark:bg-muted/60"
          />
        </div>
        <Select value={periodFilter} onValueChange={(value) => setPeriodFilter(value as PeriodFilter)}>
          <SelectTrigger aria-label="Filter monitoring logs" className="h-8 w-auto min-w-[150px] text-xs border-sidebar-border">
            <SelectValue placeholder="Filter period" />
          </SelectTrigger>
          <SelectContent align="start">
            <SelectItem value="all">All Readings</SelectItem>
            <SelectItem value="morning">Morning (AM) Only</SelectItem>
            <SelectItem value="evening">Evening (PM) Only</SelectItem>
            <SelectItem value="high">High BP Alerts (≥140/90)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="hidden overflow-x-auto rounded-md border border-sidebar-border bg-background dark:bg-black md:block">
        <Table className="text-xs">
          <TableHeader className="bg-muted/50 dark:bg-muted/30">
            <TableRow className="border-sidebar-border hover:bg-transparent">
              <TableHead className="w-40 text-xs font-medium">Date</TableHead>
              <TableHead className="text-xs font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <Sun className="size-3.5 text-amber-500" />
                  Morning (AM)
                </span>
              </TableHead>
              <TableHead className="text-xs font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <Moon className="size-3.5 text-indigo-500" />
                  Evening (PM)
                </span>
              </TableHead>
              <TableHead className="text-xs font-medium">Symptoms &amp; Notes</TableHead>
              <TableHead className="w-28 text-xs font-medium">Daily Flag</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groupedRows.length > 0 ? (
              groupedRows.map((row) => {
                const symptomsNotes = row.allLogs
                  .map((l) => {
                    const tag = l.period === "morning" ? "AM" : "PM"
                    const parts = [l.symptoms, l.notes].filter(Boolean).join(" — ")
                    return parts ? `${tag}: ${parts}` : null
                  })
                  .filter(Boolean)
                  .join(" | ")

                return (
                  <TableRow key={row.dateKey} className="border-sidebar-border align-top">
                    <TableCell className="font-medium text-foreground">{row.displayDate}</TableCell>
                    <TableCell>{renderSlotSummary(row.morning)}</TableCell>
                    <TableCell>{renderSlotSummary(row.evening)}</TableCell>
                    <TableCell className="max-w-xs text-xs text-muted-foreground">
                      {symptomsNotes || "No symptoms or notes reported"}
                    </TableCell>
                    <TableCell>
                      {row.hasHighBp ? (
                        <StatusBadge status="High Risk" label="Review Needed" />
                      ) : row.hasElevatedBp ? (
                        <StatusBadge status="Moderate Risk" label="Elevated" />
                      ) : (
                        <StatusBadge status="Low Risk" label="Stable" />
                      )}
                    </TableCell>
                  </TableRow>
                )
              })
            ) : (
              <TableEmptyState
                colSpan={5}
                icon={Activity}
                title="No self-monitoring entries yet"
                description="Morning and evening blood pressure logs submitted by the mother in the mobile app will appear here."
              />
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-col gap-2.5 md:hidden">
        {groupedRows.length > 0 ? (
          groupedRows.map((row) => (
            <div key={row.dateKey} className="rounded-md border border-sidebar-border bg-background p-3 space-y-2.5 dark:bg-black">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">{row.displayDate}</span>
                {row.hasHighBp ? (
                  <StatusBadge status="High Risk" label="Review Needed" />
                ) : row.hasElevatedBp ? (
                  <StatusBadge status="Moderate Risk" label="Elevated" />
                ) : (
                  <StatusBadge status="Low Risk" label="Stable" />
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded border border-sidebar-border/70 bg-muted/20 p-2">
                  <p className="mb-1 flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                    <Sun className="size-3 text-amber-500" /> Morning (AM)
                  </p>
                  {renderSlotSummary(row.morning)}
                </div>
                <div className="rounded border border-sidebar-border/70 bg-muted/20 p-2">
                  <p className="mb-1 flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                    <Moon className="size-3 text-indigo-500" /> Evening (PM)
                  </p>
                  {renderSlotSummary(row.evening)}
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="rounded-md border border-sidebar-border p-6 text-center text-xs text-muted-foreground">
            No self-monitoring entries recorded yet.
          </div>
        )}
      </div>
    </div>
  )
}
