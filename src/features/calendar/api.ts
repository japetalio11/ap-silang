import { apiRequest } from "@/lib/api"
import { db, type LocalAppointment } from "@/lib/db/silangDatabase"
import { silangSyncEngine } from "@/lib/sync/silangSyncEngine"
import { getActiveFacilityId } from "@/features/auth/auth-session"

function filterFacilityAppointments(list: LocalAppointment[]): LocalAppointment[] {
  const facilityId = getActiveFacilityId()
  return list.filter((a) => {
    if (a.sync_status === "pending_delete") return false
    if (!facilityId) return true
    if (a.facility_id === facilityId || a.facility?.facility_id === facilityId) return true
    return (
      !a.facility_id &&
      !a.facility?.facility_id &&
      (a.sync_status === "pending_create" || a.sync_status === "pending_update")
    )
  })
}
import type { MaternalRecord } from "@/features/maternal-records/api"
import type { AppEvent } from "./components/types"

export type AppointmentRecord = {
  appointment_id: string
  mother_id?: string | null
  user_id?: string | null
  facility_id?: string | null
  appointment_date?: string | null
  appointment_time?: string | null
  appointment_type?: string | null
  reason?: string | null
  status?: string | null
  queue_number?: number | null
  slot_queue_number?: number | null
  slot_total?: number | null
  daily_total?: number | null
  daily_warning_limit?: number | null
  version?: number
  user?: { user_id?: string; first_name?: string; middle_name?: string; last_name?: string; phone_number?: string }
  facility?: { facility_id?: string; facility_name?: string; address?: string; city?: string; daily_appointment_warning_limit?: number | null }
  sync_status?: string
}

export type DailyAppointmentStatus = {
  facility_id: string
  facility_name?: string | null
  date: string
  total_scheduled_today: number
  warning_limit: number
  is_warning_reached: boolean
  next_queue_number: number
  time_slot?: string | null
  time_slot_count: number
  next_slot_queue_number?: number | null
}

function mapLocalAppointments(list: LocalAppointment[]): AppointmentRecord[] {
  return list.map((a) => ({
    appointment_id: a.appointment_id,
    mother_id: a.mother_id,
    user_id: a.user_id,
    facility_id: a.facility_id,
    appointment_date: a.appointment_date,
    appointment_time: a.appointment_time,
    appointment_type: a.appointment_type,
    reason: a.reason,
    status: a.status,
    queue_number: a.queue_number ?? null,
    slot_queue_number: a.slot_queue_number ?? null,
    slot_total: a.slot_total ?? null,
    daily_total: a.daily_total ?? null,
    daily_warning_limit: a.daily_warning_limit ?? null,
    version: a.version,
    user: a.user,
    facility: a.facility,
    sync_status: a.sync_status,
  }))
}

export async function persistAppointmentsBatch(appointments: AppointmentRecord[], facilityIdOverride?: string | null) {
  if (!Array.isArray(appointments) || appointments.length === 0) return
  const existingAll = await db.appointments.toArray().catch(() => [])
  const protectedIds = new Set(
    existingAll
      .filter((a) => a.sync_status === "pending_create" || a.sync_status === "pending_update" || a.sync_status === "pending_delete")
      .map((a) => a.appointment_id || a.id)
  )
  const fallbackFacilityId = facilityIdOverride ?? getActiveFacilityId()
  const toPut: LocalAppointment[] = []
  for (const a of appointments) {
    if (!a.appointment_id || protectedIds.has(a.appointment_id)) continue
    toPut.push({
      ...a,
      id: a.appointment_id,
      facility_id: a.facility_id ?? a.facility?.facility_id ?? fallbackFacilityId ?? null,
      sync_status: "synced",
      updated_at: Date.now(),
    })
  }
  if (toPut.length > 0) {
    await db.appointments.bulkPut(toPut).catch(() => {})
  }
}

async function saveOfflineAppointment(input: CreateAppointmentInput): Promise<{ message?: string; data: AppointmentRecord; offline?: boolean }> {
  const tempId = `temp-appt-${crypto.randomUUID()}`
  const mother = await db.mothers.get(input.mother_id).catch(() => null)
  const facilityId = getActiveFacilityId() ?? mother?.facility_id ?? null
  let cachedFacility: { facility_id?: string; facility_name?: string; address?: string } | undefined
  if (typeof window !== "undefined") {
    try {
      const rawFacility = window.localStorage.getItem("silang.facility.profile")
      if (rawFacility) cachedFacility = JSON.parse(rawFacility)
    } catch {}
  }
  const localAppt: LocalAppointment = {
    id: tempId,
    appointment_id: tempId,
    mother_id: input.mother_id,
    user_id: mother?.user_id ?? mother?.user?.user_id ?? null,
    facility_id: facilityId,
    appointment_date: input.appointment_date,
    appointment_time: input.appointment_time,
    appointment_type: input.appointment_type,
    status: "Scheduled",
    user: mother?.user || { first_name: mother?.first_name, middle_name: mother?.middle_name, last_name: mother?.last_name },
    facility: cachedFacility,
    sync_status: "pending_create",
    updated_at: Date.now(),
  }
  await db.appointments.put(localAppt)
  await silangSyncEngine.enqueue({
    client_mutation_id: crypto.randomUUID(),
    entity_type: "appointment",
    action: "CREATE",
    endpoint: "/appointment/register",
    method: "POST",
    payload: input,
    temp_id: tempId,
  })
  return { message: "Appointment saved offline", data: localAppt as any, offline: true }
}

export type CreateAppointmentInput = {
  mother_id: string
  appointment_date: string
  appointment_time: string
  appointment_type: string
}

function localDate(dateValue?: string | null, timeValue?: string | null) {
  if (!dateValue) return null
  const datePart = dateValue.slice(0, 10)
  const [year, month, day] = datePart.split("-").map(Number)
  if (!year || !month || !day) return null
  const time = timeValue?.match(/^(\d{1,2}):(\d{2})/)
  const date = new Date(year, month - 1, day, time ? Number(time[1]) : 9, time ? Number(time[2]) : 0)
  return Number.isNaN(date.getTime()) ? null : date
}

export function appointmentToEvent(appointment: AppointmentRecord): AppEvent {
  const start = localDate(appointment.appointment_date, appointment.appointment_time) ?? new Date()
  const end = new Date(start.getTime() + 30 * 60_000)
  const patient = [appointment.user?.first_name, appointment.user?.middle_name, appointment.user?.last_name].filter(Boolean).join(" ") || "Maternal appointment"
  return {
    id: appointment.appointment_id,
    appointmentId: appointment.appointment_id,
    recordVersion: appointment.version,
    patient,
    title: patient,
    appointmentType: appointment.appointment_type || "Appointment",
    notes: appointment.reason || "",
    venue: appointment.facility?.facility_name || "Rural Health Unit 1",
    location: appointment.facility?.address || appointment.facility?.city || "Pili, Camarines Sur",
    status: appointment.status || "Scheduled",
    type: "appointment",
    start,
    end,
    allDay: false,
    queueNumber: appointment.queue_number ?? null,
    slotQueueNumber: appointment.slot_queue_number ?? null,
    slotTotal: appointment.slot_total ?? null,
    dailyTotal: appointment.daily_total ?? null,
    dailyWarningLimit: appointment.daily_warning_limit ?? null,
  }
}

export async function getDailyAppointmentStatus(
  token: string | undefined,
  params: { facilityId?: string | null; date: string; time?: string }
): Promise<DailyAppointmentStatus> {
  const facilityId = params.facilityId || getActiveFacilityId() || ""
  let cachedLimit = 10
  if (typeof window !== "undefined") {
    try {
      const rawFacility = window.localStorage.getItem("silang.facility.profile")
      if (rawFacility) {
        const parsed = JSON.parse(rawFacility)
        if (parsed?.daily_appointment_warning_limit) {
          cachedLimit = Number(parsed.daily_appointment_warning_limit) || 10
        }
      }
    } catch {}
  }

  const computeLocalFallback = async (): Promise<DailyAppointmentStatus> => {
    const allLocal = await db.appointments.toArray().catch(() => [])
    const activeForDay = filterFacilityAppointments(allLocal).filter((item) => {
      const itemDate = String(item.appointment_date || "").slice(0, 10)
      const status = String(item.status || "scheduled").toLowerCase()
      return itemDate === params.date && !["cancelled", "canceled", "rejected"].includes(status)
    })
    const timeNorm = (params.time || "").trim().slice(0, 5)
    const slotCount = timeNorm
      ? activeForDay.filter((item) => String(item.appointment_time || "").trim().startsWith(timeNorm)).length
      : 0
    return {
      facility_id: facilityId,
      date: params.date,
      total_scheduled_today: activeForDay.length,
      warning_limit: cachedLimit,
      is_warning_reached: activeForDay.length >= cachedLimit,
      next_queue_number: activeForDay.length + 1,
      time_slot: params.time || null,
      time_slot_count: slotCount,
      next_slot_queue_number: params.time ? slotCount + 1 : null,
    }
  }

  if (!token || !facilityId || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return computeLocalFallback()
  }

  try {
    const query = new URLSearchParams({
      facility_id: facilityId,
      date: params.date,
      ...(params.time ? { time: params.time } : {}),
    })
    return await apiRequest<DailyAppointmentStatus>(`/appointment/daily-status?${query.toString()}`, { token })
  } catch {
    return computeLocalFallback()
  }
}

export async function getAppointments(token: string, options?: { scope?: string }): Promise<{ message?: string; data: AppointmentRecord[] }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const allLocal = await db.appointments.toArray().catch(() => [])
    const local = filterFacilityAppointments(allLocal)
    if (local.length > 0 || allLocal.length > 0) {
      return { data: mapLocalAppointments(local) }
    }
  }

  try {
    const query = options?.scope ? `?scope=${encodeURIComponent(options.scope)}` : ""
    const res = await apiRequest<{ message?: string; data: AppointmentRecord[] }>(`/appointment/getAll${query}`, { token })
    if (Array.isArray(res.data)) {
      await persistAppointmentsBatch(res.data)
    }
    const allLocal = await db.appointments.toArray().catch(() => [])
    const deletedIds = new Set(allLocal.filter((a) => a.sync_status === "pending_delete").map((a) => a.appointment_id))
    const pending = filterFacilityAppointments(allLocal.filter((a) => a.sync_status === "pending_create" || a.sync_status === "pending_update"))
    const pendingIds = new Set(pending.map((a) => a.appointment_id))
    const onlineFiltered = (res.data || []).filter((a) => !deletedIds.has(a.appointment_id) && !pendingIds.has(a.appointment_id))
    return { data: [...mapLocalAppointments(pending), ...onlineFiltered] }
  } catch (error) {
    const allLocal = await db.appointments.toArray().catch(() => [])
    const local = filterFacilityAppointments(allLocal)
    if (local.length > 0 || allLocal.length > 0) {
      return { data: mapLocalAppointments(local) }
    }
    throw error
  }
}

export async function createAppointment(token: string, input: CreateAppointmentInput): Promise<{ message?: string; data: AppointmentRecord; offline?: boolean }> {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine

  if (isOffline) {
    return saveOfflineAppointment(input)
  }

  try {
    const res = await apiRequest<{ message?: string; data: AppointmentRecord }>("/appointment/register", {
      method: "POST",
      token,
      body: JSON.stringify(input),
    })
    if (res.data) {
      await db.appointments.put({
        ...res.data,
        id: res.data.appointment_id,
        mother_id: input.mother_id,
        facility_id: res.data.facility_id ?? getActiveFacilityId() ?? null,
        sync_status: "synced",
        updated_at: Date.now(),
      }).catch(() => {})
    }
    return res
  } catch (error: any) {
    if (error instanceof TypeError || !navigator.onLine) {
      return saveOfflineAppointment(input)
    }
    throw error
  }
}

export async function cancelAppointment(token: string, appointmentId: string, version?: number) {
  await db.appointments.update(appointmentId, { status: "Cancelled", sync_status: "pending_update" }).catch(() => {})
  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "appointment",
      action: "UPDATE",
      endpoint: `/appointment/cancel/${encodeURIComponent(appointmentId)}`,
      method: "PUT",
      payload: { ...(version === undefined ? {} : { version }) },
      temp_id: appointmentId,
    })
    return { message: "Appointment cancelled offline" }
  }
  return apiRequest<{ message?: string; data?: AppointmentRecord }>(`/appointment/cancel/${encodeURIComponent(appointmentId)}`, {
    method: "PUT",
    token,
    body: JSON.stringify({ ...(version === undefined ? {} : { version }) }),
  })
}

export type UpdateAppointmentPayload = {
  appointment_date?: string
  appointment_time?: string
  appointment_type?: string
  reason?: string | null
  status?: string
  version?: number
}

export async function updateAppointment(token: string, appointmentId: string, input: UpdateAppointmentPayload) {
  await db.appointments.update(appointmentId, { ...input, sync_status: "pending_update" }).catch(() => {})
  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "appointment",
      action: "UPDATE",
      endpoint: `/appointment/update/${encodeURIComponent(appointmentId)}`,
      method: "PUT",
      payload: input,
      temp_id: appointmentId,
    })
    return { message: "Appointment updated offline" }
  }
  return apiRequest<{ message?: string; data?: AppointmentRecord }>(`/appointment/update/${encodeURIComponent(appointmentId)}`, {
    method: "PUT",
    token,
    body: JSON.stringify(input),
  })
}

export async function deleteAppointment(token: string, appointmentId: string) {
  await db.appointments.delete(appointmentId).catch(() => {})
  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "appointment",
      action: "DELETE",
      endpoint: `/appointment/delete/${encodeURIComponent(appointmentId)}`,
      method: "DELETE",
      payload: {},
      temp_id: appointmentId,
    })
    return { message: "Appointment deleted offline" }
  }
  return apiRequest<{ message?: string }>(`/appointment/delete/${encodeURIComponent(appointmentId)}`, {
    method: "DELETE",
    token,
  })
}

export function maternalRecordToAppointmentOption(mother: MaternalRecord) {
  const name = [mother.user?.first_name, mother.user?.middle_name, mother.user?.last_name].filter(Boolean).join(" ") || "Unnamed mother"
  return {
    id: mother.mother_id,
    userId: mother.user?.user_id ?? undefined,
    name,
    serial: mother.family_serial_no || "No family serial number",
    age: `${mother.age ?? "—"} years`,
  }
}
