import { apiRequest } from "@/lib/api"
import { db } from "@/lib/db/silangDatabase"
import { silangSyncEngine } from "@/lib/sync/silangSyncEngine"

export interface ClosedDateRecord {
  id: string
  facilityId: string
  date: string
  reason: string
  createdAt: string
}

const STORAGE_KEY_PREFIX = "silang.closed_dates."

function getStorageKey(facilityId?: string | null): string {
  return `${STORAGE_KEY_PREFIX}${facilityId || "default"}`
}

function getAuthToken(): string | null {
  if (typeof window === "undefined") return null
  try {
    for (const storage of [window.sessionStorage, window.localStorage]) {
      for (const key of ["silang.auth.session", "silang.auth.offline-session"]) {
        const saved = storage.getItem(key)
        if (saved) {
          const parsed = JSON.parse(saved)
          if (parsed?.token) return parsed.token
        }
      }
    }
  } catch {}
  return null
}

function isQueueItemForFacility(endpoint: string, payload: unknown, facilityId: string): boolean {
  const payloadFacility = payload && typeof payload === "object" ? (payload as Record<string, unknown>).facility_id : null
  return payloadFacility === facilityId || endpoint.includes(`/facility/${facilityId}/`)
}

async function clearPendingClosedDateMutations(facilityId: string, date?: string | null, id?: string | null): Promise<boolean> {
  const items = await db.offlineQueue.where("entity_type").equals("closed_date").toArray().catch(() => [])
  let cancelledPendingCreate = false
  for (const item of items) {
    if (!item.id || !isQueueItemForFacility(item.endpoint, item.payload, facilityId)) continue
    const payloadDate = item.payload && typeof item.payload === "object" ? String((item.payload as Record<string, unknown>).date || "") : ""
    const matchesDate = Boolean(date && payloadDate === date)
    const matchesId = Boolean(id && item.temp_id === id)
    if (matchesDate || matchesId) {
      if (item.action === "CREATE" && item.status !== "processing") {
        cancelledPendingCreate = true
      }
      await db.offlineQueue.delete(item.id).catch(() => {})
    }
  }
  if (items.length > 0) {
    await silangSyncEngine.notify().catch(() => {})
  }
  return cancelledPendingCreate
}

async function enqueueClosedDateCreate(facilityId: string, date: string, reason: string, tempId: string) {
  await clearPendingClosedDateMutations(facilityId, date, tempId)
  await silangSyncEngine.enqueue({
    client_mutation_id: crypto.randomUUID(),
    entity_type: "closed_date",
    action: "CREATE",
    endpoint: `/calendar/facility/${facilityId}/closed-dates`,
    method: "POST",
    payload: { facility_id: facilityId, date, reason },
    temp_id: tempId,
  })
}

async function enqueueClosedDateDelete(facilityId: string, id: string, date?: string) {
  const cancelledPendingCreate = await clearPendingClosedDateMutations(facilityId, date, id)
  if (cancelledPendingCreate && id.startsWith("temp-cd-")) {
    return
  }
  const deletePath = date
    ? `/calendar/facility/${facilityId}/closed-dates?date=${encodeURIComponent(date)}`
    : `/calendar/facility/${facilityId}/closed-dates/${encodeURIComponent(id)}`
  await silangSyncEngine.enqueue({
    client_mutation_id: crypto.randomUUID(),
    entity_type: "closed_date",
    action: "DELETE",
    endpoint: deletePath,
    method: "DELETE",
    payload: { facility_id: facilityId, date },
    temp_id: id,
  })
}

async function mergePendingClosedDates(facilityId: string, serverRecords: ClosedDateRecord[]): Promise<ClosedDateRecord[]> {
  const queued = await db.offlineQueue.where("entity_type").equals("closed_date").toArray().catch(() => [])
  const scoped = queued
    .filter((item) => isQueueItemForFacility(item.endpoint, item.payload, facilityId))
    .sort((a, b) => a.created_at - b.created_at)

  if (scoped.length === 0) return serverRecords

  const byDate = new Map<string, ClosedDateRecord>()
  for (const record of serverRecords) {
    if (record.date) byDate.set(record.date, record)
  }

  for (const item of scoped) {
    const payload = (item.payload && typeof item.payload === "object" ? item.payload : {}) as Record<string, unknown>
    const itemDate = typeof payload.date === "string" ? payload.date : ""
    if (item.action === "DELETE") {
      if (itemDate) {
        byDate.delete(itemDate)
      } else if (item.temp_id) {
        for (const [dateKey, rec] of byDate.entries()) {
          if (rec.id === item.temp_id) byDate.delete(dateKey)
        }
      }
    } else if (item.action === "CREATE" && itemDate) {
      byDate.set(itemDate, {
        id: item.temp_id || `temp-cd-${item.created_at}`,
        facilityId,
        date: itemDate,
        reason: typeof payload.reason === "string" && payload.reason.trim() ? payload.reason.trim() : "Clinic Closed",
        createdAt: new Date(item.created_at).toISOString(),
      })
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date))
}

export function getClosedDates(facilityId?: string | null): ClosedDateRecord[] {
  if (typeof window === "undefined") return []
  try {
    if (facilityId) {
      const scopedRaw = window.localStorage.getItem(getStorageKey(facilityId))
      if (scopedRaw !== null) {
        const parsed = JSON.parse(scopedRaw)
        if (Array.isArray(parsed)) return parsed
      }
    }
    const defaultRaw = window.localStorage.getItem(getStorageKey(null))
    if (!defaultRaw) return []
    const parsedDefault = JSON.parse(defaultRaw)
    return Array.isArray(parsedDefault) ? parsedDefault : []
  } catch {
    return []
  }
}

export async function fetchClosedDates(
  facilityId?: string | null,
  token?: string | null
): Promise<ClosedDateRecord[]> {
  const currentLocal = getClosedDates(facilityId)
  if (!facilityId) return currentLocal
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return currentLocal
  }

  const authToken = token || getAuthToken()
  if (!authToken) return currentLocal

  try {
    const res = await apiRequest<{ data: any[] }>(
      `/calendar/facility/${facilityId}/closed-dates`,
      { token: authToken, cache: "no-store" }
    )
    if (Array.isArray(res?.data)) {
      const mapped: ClosedDateRecord[] = res.data.map((item) => ({
        id: item.id || item.schedule_id,
        facilityId: item.facilityId || item.facility_id || facilityId,
        date: item.date,
        reason: item.reason || "Clinic Closed",
        createdAt: item.createdAt || new Date().toISOString(),
      }))
      const merged = await mergePendingClosedDates(facilityId, mapped)
      window.localStorage.setItem(getStorageKey(facilityId), JSON.stringify(merged))
      window.dispatchEvent(new Event("silang:closed-dates-updated"))
      return merged
    }
  } catch {}

  return currentLocal
}

export function saveClosedDate(
  date: string,
  reason: string,
  facilityId?: string | null,
  token?: string | null
): ClosedDateRecord {
  const existing = getClosedDates(facilityId)
  const normalizedReason = reason.trim() || "Clinic Closed"
  const tempId = `temp-cd-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())}`
  const newRecord: ClosedDateRecord = {
    id: tempId,
    facilityId: facilityId || "default",
    date,
    reason: normalizedReason,
    createdAt: new Date().toISOString(),
  }
  const filtered = existing.filter((item) => item.date !== date)
  const updated = [...filtered, newRecord].sort((a, b) => a.date.localeCompare(b.date))
  window.localStorage.setItem(getStorageKey(facilityId), JSON.stringify(updated))
  window.dispatchEvent(new Event("silang:closed-dates-updated"))

  if (facilityId) {
    const authToken = token || getAuthToken()
    const isOffline = typeof navigator !== "undefined" && !navigator.onLine
    if (isOffline || !authToken) {
      void enqueueClosedDateCreate(facilityId, date, normalizedReason, tempId)
    } else {
      apiRequest<{ data: any }>(`/calendar/facility/${facilityId}/closed-dates`, {
        method: "POST",
        token: authToken,
        body: JSON.stringify({ date, reason: normalizedReason }),
      })
        .then((res) => {
          if (res?.data?.id || res?.data?.schedule_id) {
            const serverId = res.data.id || res.data.schedule_id
            const current = getClosedDates(facilityId).map((item) =>
              item.date === date ? { ...item, id: serverId } : item
            )
            window.localStorage.setItem(getStorageKey(facilityId), JSON.stringify(current))
            window.dispatchEvent(new Event("silang:closed-dates-updated"))
          }
        })
        .catch((error) => {
          if (error instanceof TypeError || (typeof navigator !== "undefined" && !navigator.onLine)) {
            void enqueueClosedDateCreate(facilityId, date, normalizedReason, tempId)
          }
        })
    }
  }

  return newRecord
}

export function removeClosedDate(
  id: string,
  facilityId?: string | null,
  token?: string | null
): void {
  const existing = getClosedDates(facilityId)
  const toDelete = existing.find((item) => item.id === id)
  const updated = existing.filter((item) => item.id !== id)
  window.localStorage.setItem(getStorageKey(facilityId), JSON.stringify(updated))
  window.dispatchEvent(new Event("silang:closed-dates-updated"))

  if (facilityId) {
    const authToken = token || getAuthToken()
    const isOffline = typeof navigator !== "undefined" && !navigator.onLine
    if (isOffline || !authToken || id.startsWith("temp-cd-")) {
      void enqueueClosedDateDelete(facilityId, id, toDelete?.date)
    } else {
      const deletePath = toDelete?.date
        ? `/calendar/facility/${facilityId}/closed-dates?date=${encodeURIComponent(toDelete.date)}`
        : `/calendar/facility/${facilityId}/closed-dates/${encodeURIComponent(id)}`
      apiRequest(deletePath, {
        method: "DELETE",
        token: authToken,
      }).catch((error) => {
        if (error instanceof TypeError || (typeof navigator !== "undefined" && !navigator.onLine)) {
          void enqueueClosedDateDelete(facilityId, id, toDelete?.date)
        }
      })
    }
  }
}

export function isDateClosed(dateStr: string, facilityId?: string | null): boolean {
  const existing = getClosedDates(facilityId)
  return existing.some((item) => item.date === dateStr)
}
