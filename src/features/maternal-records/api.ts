import { apiRequest, backendAssetUrl } from "@/lib/api"
import { getActiveFacilityId } from "@/features/auth/auth-session"
import { db, type LocalMother, type LocalPregnancy, type LocalPrenatalVisit, type LocalLabScreening, type LocalDeliveryOutcome, type SyncStatus } from "@/lib/db/silangDatabase"
import { silangSyncEngine } from "@/lib/sync/silangSyncEngine"
import { getPendingMotherUpdates, isNetworkFailure, enqueueMotherProfileUpdate } from "@/features/dashboard/offline-maternal-sync"
import { evaluateLocalVisitRisk } from "@/lib/cdss/cdssEngine"

export type MaternalPrenatalVisit = {
  visit_id?: string
  pregnancy_id?: string
  visit_date?: string | null
  visit_number?: number | null
  trimester?: number | null
  age_of_gestation_weeks?: number | null
  risk_level_assessed?: string | null
  tews_score?: number | null
  bp_systolic?: number | null
  bp_diastolic?: number | null
  weight_kg?: number | string | null
  temperature_celsius?: number | string | null
  pulse_rate_bpm?: number | null
  fundic_height_cm?: number | string | null
  fetal_heart_tone_bpm?: number | null
  fetal_presentation?: string | null
  chief_complaint?: string | null
  danger_signs_observed?: string | null
  has_vaginal_bleeding?: boolean
  has_pallor?: boolean
  has_edema?: boolean
  has_fever?: boolean
  version?: number
  healthWorker?: { first_name?: string; last_name?: string; role?: string }
}

export type MaternalPregnancy = {
  pregnancy_id: string
  mother_id?: string
  date_of_registration?: string | null
  lmp_date?: string | null
  edd_date?: string | null
  gravida?: number | null
  parity?: number | null
  pregnancy_status?: string | null
  age_group?: string | null
  height_cm?: number | string | null
  bmi_1st_trimester?: number | string | null
  bmi_category?: string | null
  completed_8anc?: boolean
  prev_caesarean?: boolean
  consecutive_miscarriages?: boolean
  stillbirth_history?: boolean
  pph_history?: boolean
  previous_delivery_history?: string | null
  has_heart_disease?: boolean
  has_diabetes?: boolean
  has_tb?: boolean
  has_asthma?: boolean
  has_goiter?: boolean
  co_morbidities?: string | null
  deworming_given?: boolean
  deworming_date?: string | null
  version?: number
  updated_at?: string | number
  sync_status?: string
  risk_level?: string | null
  prenatalVisits?: MaternalPrenatalVisit[]
  labScreenings?: Array<MaternalLabRecord>
  deliveryOutcomes?: Array<MaternalDelivery>
}

export type MaternalLabRecord = {
  screening_id: string
  screening_type?: string | null
  result?: string | null
  file_url?: string | null
  date_of_screening?: string | null
  remarks?: string | null
}

export type MaternalDelivery = {
  delivery_id: string
  pregnancy_id?: string
  version?: number
  delivery_date?: string | null
  place_of_delivery?: string | null
  mode_of_delivery?: string | null
  birth_attendant?: string | null
  maternal_outcome?: string | null
  immediate_breastfeeding?: boolean
  duration_of_labor_hours?: number | string | null
  blood_loss_ml?: number | null
  delivery_complications?: string | null
  postpartumVisits?: Array<Record<string, unknown>>
  newbornRecords?: Array<{ newborn_id?: string; sex?: string; birth_weight_kg?: number | string; status_at_birth?: string; apgar_score?: number }>
}

export type RegisterDeliveryOutcomeInput = {
  pregnancy_id: string
  delivery_date: string
  place_of_delivery: string
  mode_of_delivery: string
  birth_attendant?: string
  maternal_outcome?: string
  immediate_breastfeeding?: boolean
  duration_of_labor_hours?: number
  blood_loss_ml?: number
  delivery_complications?: string
  newborns?: Array<{
    sex: string
    birth_weight_kg: number
    status_at_birth: string
    apgar_score: number
  }>
}

export type MaternalAppointment = {
  appointment_id: string
  appointment_date?: string | null
  appointment_time?: string | null
  appointment_type?: string | null
  reason?: string | null
  status?: string | null
  version?: number
  facility_id?: string | null
  facility?: {
    facility_id?: string
    facility_name?: string
  } | null
}

export type MaternalSupplement = {
  supplement_id: string
  pregnancy_id?: string
  visit_id?: string
  supplement_type?: string
  tablets_given_count?: number
  date_given?: string
  is_completed?: boolean
  version?: number
  healthWorker?: { first_name?: string; last_name?: string; role?: string } | null
}

export type MaternalStaff = {
  user_id: string
  facility_id?: string | null
  first_name: string
  middle_name?: string | null
  last_name: string
  role: string
  email?: string | null
  is_active?: boolean
}

export type MaternalRecord = {
  mother_id: string
  version?: number
  family_serial_no?: string | null
  birth_date?: string | null
  age?: number | null
  civil_status?: string | null
  blood_type?: string | null
  assigned_worker_id?: string | null
  created_by_id?: string | null
  facility_id?: string | null
  assignedWorker?: MaternalStaff | null
  facility?: {
    facility_id?: string
    facility_name?: string
    address?: string
  } | null
  facilityEnrollments?: Array<{
    enrollment_id?: string
    mother_id?: string
    facility_id?: string
    status?: string
    facility?: {
      facility_id: string
      facility_name: string
      address?: string
    }
    enrolled_at?: string
    created_at?: string
  }>
  user?: {
    user_id?: string | null
    facility_id?: string | null
    version?: number
    first_name?: string | null
    middle_name?: string | null
    last_name?: string | null
    phone_number?: string | null
    email?: string | null
    address?: string | null
    profile_url?: string | null
    photo_url?: string | null
  } | null
  profile_url?: string | null
  photo_url?: string | null
  pregnancies?: MaternalPregnancy[]
  risk_level?: string | null
  sync_status?: string
}

export type MaternalCompositeRecord = MaternalRecord & {
  prenatalVisits?: MaternalPregnancy["prenatalVisits"]
  labRecords?: MaternalLabRecord[]
  appointments?: MaternalAppointment[]
  deliveries?: MaternalDelivery[]
  supplements?: MaternalSupplement[]
}

export function getLatestMaternalPregnancy(pregnancies?: MaternalPregnancy[]) {
  return [...(pregnancies ?? [])].sort((a, b) =>
    new Date(b.lmp_date ?? 0).getTime() - new Date(a.lmp_date ?? 0).getTime()
  )[0]
}

export function getLatestPrenatalVisit(pregnancy?: MaternalPregnancy) {
  return [...(pregnancy?.prenatalVisits ?? [])].sort((a, b) => {
    const dateDiff = new Date(b.visit_date ?? 0).getTime() - new Date(a.visit_date ?? 0).getTime()
    if (dateDiff !== 0) return dateDiff
    return (Number(b.visit_number) || 0) - (Number(a.visit_number) || 0)
  })[0]
}

export function getLatestMotherVisit(
  record?: Pick<MaternalCompositeRecord, "pregnancies" | "prenatalVisits"> | null
): MaternalPrenatalVisit | undefined {
  if (!record) return undefined
  const latestPregnancy = getLatestMaternalPregnancy(record.pregnancies)
  const visitFromLatestPregnancy = getLatestPrenatalVisit(latestPregnancy)
  if (visitFromLatestPregnancy) return visitFromLatestPregnancy

  const allVisits: MaternalPrenatalVisit[] = []
  const seen = new Set<string>()
  for (const pregnancy of record.pregnancies ?? []) {
    for (const visit of pregnancy.prenatalVisits ?? []) {
      const key = visit.visit_id || `${visit.visit_date}-${visit.visit_number}`
      if (key && seen.has(key)) continue
      if (key) seen.add(key)
      allVisits.push(visit)
    }
  }
  for (const visit of record.prenatalVisits ?? []) {
    const key = visit.visit_id || `${visit.visit_date}-${visit.visit_number}`
    if (key && seen.has(key)) continue
    if (key) seen.add(key)
    allVisits.push(visit)
  }

  return allVisits.sort((a, b) => {
    const dateDiff = new Date(b.visit_date ?? 0).getTime() - new Date(a.visit_date ?? 0).getTime()
    if (dateDiff !== 0) return dateDiff
    return (Number(b.visit_number) || 0) - (Number(a.visit_number) || 0)
  })[0]
}

export type MaternalRiskLabel = "High Risk" | "Moderate Risk" | "Low Risk" | "Not assessed"

export function normalizeMaternalRisk(value?: string | null): MaternalRiskLabel {
  const normalized = value?.trim().toLowerCase() ?? ""
  if (normalized.includes("high")) return "High Risk"
  if (normalized.includes("moderate")) return "Moderate Risk"
  if (normalized.includes("low")) return "Low Risk"
  return "Not assessed"
}

export type MaternalListResponse = { result: MaternalRecord[] }
export type RegisterMotherResponse = {
  message?: string
  already_exists?: boolean
  result?: { user?: { user_id?: string }; mother?: MaternalRecord }
  mother?: MaternalRecord
  offline?: boolean
}

export type RegisterMaternalRecordInput = {
  first_name: string
  middle_name?: string
  last_name: string
  address: string
  phone_number: string
  email?: string
  facility_id?: string
  assigned_worker_id?: string
  family_serial_no?: string
  birth_date: string
  civil_status: string
  blood_type: string
  profile_url?: string
  photo_url?: string
}

export type RegisterPregnancyInput = {
  motherId: string
  lmp_date: string
  edd_date?: string
  gravida: number
  parity: number
  age_group: string
  pregnancy_status: string
  height_cm?: number
  bmi_1st_trimester?: number
  bmi_category?: string
  completed_8anc: boolean
  prev_caesarean: boolean
  consecutive_miscarriages: boolean
  stillbirth_history: boolean
  pph_history: boolean
  has_heart_disease: boolean
  has_diabetes: boolean
  has_tb: boolean
  has_asthma: boolean
  has_goiter: boolean
  co_morbidities?: string
  previous_delivery_history?: string
}

function applyMotherProfileChanges<T extends MaternalRecord>(record: T, changes: Partial<RegisterMaternalRecordInput>): T {
  const next = { ...record, user: { ...record.user } }
  const userKeys = ["first_name", "middle_name", "last_name", "address", "phone_number", "email"] as const
  for (const key of userKeys) {
    const value = changes[key]
    if (value !== undefined) next.user![key] = value
  }
  for (const key of ["birth_date", "family_serial_no", "civil_status", "blood_type"] as const) {
    const value = changes[key]
    if (value !== undefined) next[key] = value
  }
  return next
}

export async function persistActiveMothersBatch(mothers: MaternalRecord[], facilityIdOverride?: string | null) {
  const mothersToPut: any[] = []
  const pregsToPut: any[] = []
  const visitsToPut: any[] = []
  const deliveriesToPut: any[] = []
  const labsToPut: any[] = []

  const now = Date.now()
  const activeFacilityId = facilityIdOverride ?? getActiveFacilityId()
  for (const mother of mothers) {
    mothersToPut.push({
      ...mother,
      id: mother.mother_id,
      user_id: mother.user?.user_id ?? (mother as any).user_id ?? null,
      facility_id: activeFacilityId ?? (mother as any).facility_id ?? (mother.user as any)?.facility_id ?? null,
      first_name: mother.user?.first_name,
      middle_name: mother.user?.middle_name,
      last_name: mother.user?.last_name,
      phone_number: mother.user?.phone_number,
      email: mother.user?.email,
      address: mother.user?.address,
      sync_status: "synced",
      updated_at: now,
    })

    if (Array.isArray(mother.pregnancies)) {
      for (const p of mother.pregnancies) {
        pregsToPut.push({
          ...p,
          id: p.pregnancy_id,
          mother_id: mother.mother_id,
          sync_status: "synced",
          updated_at: now,
        })

        if (Array.isArray(p.prenatalVisits)) {
          for (const v of p.prenatalVisits) {
            if (v.visit_id) {
              visitsToPut.push({
                ...v,
                id: v.visit_id,
                visit_id: v.visit_id,
                pregnancy_id: p.pregnancy_id,
                mother_id: mother.mother_id,
                sync_status: "synced",
                updated_at: now,
              })
            }
          }
        }

        if (Array.isArray(p.deliveryOutcomes)) {
          for (const d of p.deliveryOutcomes) {
            if (d.delivery_id) {
              deliveriesToPut.push({
                ...d,
                id: d.delivery_id,
                delivery_id: d.delivery_id,
                pregnancy_id: p.pregnancy_id,
                mother_id: mother.mother_id,
                sync_status: "synced",
                updated_at: now,
              })
            }
          }
        }

        if (Array.isArray(p.labScreenings)) {
          for (const l of p.labScreenings) {
            if (l.screening_id) {
              labsToPut.push({
                ...l,
                id: l.screening_id,
                screening_id: l.screening_id,
                pregnancy_id: p.pregnancy_id,
                mother_id: mother.mother_id,
                screening_type: l.screening_type || "Lab Screening",
                date_of_screening: l.date_of_screening || new Date().toISOString(),
                sync_status: "synced",
                updated_at: now,
              })
            }
          }
        }
      }
    }
  }

  await db.transaction("rw", [db.mothers, db.pregnancies, db.prenatalVisits, db.deliveryOutcomes, db.labScreenings], async () => {
    if (mothersToPut.length > 0) await db.mothers.bulkPut(mothersToPut)
    if (pregsToPut.length > 0) await db.pregnancies.bulkPut(pregsToPut)
    if (visitsToPut.length > 0) await db.prenatalVisits.bulkPut(visitsToPut)
    if (deliveriesToPut.length > 0) await db.deliveryOutcomes.bulkPut(deliveriesToPut)
    if (labsToPut.length > 0) await db.labScreenings.bulkPut(labsToPut)
  }).catch(() => {})
}

async function persistCompositeProfileBatch(result: MaternalCompositeRecord) {
  const now = Date.now()
  const existing = await db.mothers.get(result.mother_id).catch(() => null)
  const resolvedFacilityId = existing?.facility_id ?? getActiveFacilityId() ?? (result as any).facility_id ?? (result.user as any)?.facility_id ?? null
  const motherRecord: LocalMother = {
    ...result,
    id: result.mother_id,
    facility_id: resolvedFacilityId,
    first_name: result.user?.first_name,
    middle_name: result.user?.middle_name,
    last_name: result.user?.last_name,
    phone_number: result.user?.phone_number,
    email: result.user?.email,
    address: result.user?.address,
    profile_url: result.user?.profile_url || result.profile_url,
    photo_url: result.user?.profile_url || result.photo_url || result.profile_url,
    sync_status: (result.sync_status as SyncStatus) || "synced",
    updated_at: now,
  }

  const pregsToPut: any[] = []
  const visitsToPut: any[] = []
  const deliveriesToPut: any[] = []
  const labsToPut: any[] = []
  const apptsToPut: any[] = []
  const prescsToPut: any[] = []

  if (Array.isArray(result.pregnancies)) {
    for (const p of result.pregnancies) {
      pregsToPut.push({
        ...p,
        id: p.pregnancy_id,
        mother_id: result.mother_id,
        sync_status: "synced",
        updated_at: now,
      })
      if (Array.isArray(p.prenatalVisits)) {
        for (const v of p.prenatalVisits) {
          if (v.visit_id) {
            visitsToPut.push({
              ...v,
              id: v.visit_id,
              visit_id: v.visit_id,
              pregnancy_id: p.pregnancy_id,
              mother_id: result.mother_id,
              sync_status: "synced",
              updated_at: now,
            })
          }
        }
      }
      if (Array.isArray(p.deliveryOutcomes)) {
        for (const d of p.deliveryOutcomes) {
          if (d.delivery_id) {
            deliveriesToPut.push({
              ...d,
              id: d.delivery_id,
              pregnancy_id: p.pregnancy_id,
              mother_id: result.mother_id,
              sync_status: "synced",
              updated_at: now,
            })
          }
        }
      }
      if (Array.isArray(p.labScreenings)) {
        for (const l of p.labScreenings) {
          if (l.screening_id) {
            labsToPut.push({
              ...l,
              id: l.screening_id,
              screening_type: l.screening_type || "Lab screening",
              date_of_screening: l.date_of_screening || new Date().toISOString(),
              pregnancy_id: p.pregnancy_id,
              mother_id: result.mother_id,
              sync_status: "synced",
              updated_at: now,
            })
          }
        }
      }
    }
  }

  if (Array.isArray(result.appointments)) {
    for (const a of result.appointments) {
      if (a.appointment_id) {
        apptsToPut.push({
          ...a,
          id: a.appointment_id,
          mother_id: result.mother_id,
          sync_status: "synced",
          updated_at: now,
        })
      }
    }
  }

  if (Array.isArray(result.labRecords)) {
    for (const l of result.labRecords) {
      if (l.screening_id) {
        labsToPut.push({
          ...l,
          id: l.screening_id,
          screening_type: l.screening_type || "Lab screening",
          date_of_screening: l.date_of_screening || new Date().toISOString(),
          mother_id: result.mother_id,
          sync_status: "synced",
          updated_at: now,
        })
        if (typeof navigator !== "undefined" && navigator.onLine && l.file_url && !l.file_url.startsWith("blob-")) {
          const fileUrl = l.file_url
          void db.blobs.get(fileUrl).then(async (existing) => {
            if (existing) return
            const res = await fetch(backendAssetUrl(fileUrl)).catch(() => null)
            if (!res || !res.ok) return
            const blob = await res.blob().catch(() => null)
            if (!blob) return
            await db.blobs.put({
              id: fileUrl,
              data: blob,
              filename: (l as any).file_name || l.screening_type || "health-record",
              mime_type: blob.type,
            }).catch(() => {})
          }).catch(() => {})
        }
      }
    }
  }

  if (Array.isArray(result.deliveries)) {
    for (const d of result.deliveries) {
      if (d.delivery_id) {
        deliveriesToPut.push({
          ...d,
          id: d.delivery_id,
          mother_id: result.mother_id,
          pregnancy_id: (d as any).pregnancy_id || "",
          sync_status: "synced",
          updated_at: now,
        })
      }
    }
  }

  if (Array.isArray(result.supplements)) {
    for (const pr of result.supplements) {
      const supId = pr.supplement_id || (pr as any).prescription_id
      if (supId) {
        prescsToPut.push({
          id: supId,
          prescription_id: supId,
          supplement_id: supId,
          mother_id: result.mother_id,
          pregnancy_id: pr.pregnancy_id,
          visit_id: pr.visit_id,
          supplement_type: pr.supplement_type,
          tablets_given_count: pr.tablets_given_count,
          date_given: pr.date_given,
          medication_name: pr.supplement_type || "Supplement",
          dosage: `${pr.tablets_given_count ?? 1} tablets`,
          frequency: "Daily",
          prescribed_date: pr.date_given || new Date().toISOString(),
          sync_status: "synced",
          updated_at: now,
        })
      }
    }
  }

  const pendingVisitsExisting = await db.prenatalVisits
    .where("sync_status")
    .anyOf("pending_create", "pending_update")
    .toArray()
    .catch(() => [] as LocalPrenatalVisit[])
  const pendingVisitIds = new Set(pendingVisitsExisting.map((v) => v.visit_id || v.id))
  const safeVisitsToPut = visitsToPut.filter((v) => !pendingVisitIds.has(v.visit_id || v.id))

  await db.transaction("rw", [db.mothers, db.pregnancies, db.prenatalVisits, db.deliveryOutcomes, db.labScreenings, db.appointments, db.prescriptions], async () => {
    await db.mothers.put(motherRecord)
    if (pregsToPut.length > 0) await db.pregnancies.bulkPut(pregsToPut)
    if (safeVisitsToPut.length > 0) await db.prenatalVisits.bulkPut(safeVisitsToPut)
    if (deliveriesToPut.length > 0) await db.deliveryOutcomes.bulkPut(deliveriesToPut)
    if (labsToPut.length > 0) await db.labScreenings.bulkPut(labsToPut)
    if (apptsToPut.length > 0) await db.appointments.bulkPut(apptsToPut)
    if (prescsToPut.length > 0) await db.prescriptions.bulkPut(prescsToPut)
  }).catch(() => {})
}

async function hydrateLocalMothersWithDexie(mothers: LocalMother[]): Promise<MaternalRecord[]> {
  if (mothers.length === 0) return []
  const motherIds = mothers.map((m) => m.mother_id).filter(Boolean)
  const [pregs, visitsByMother] = motherIds.length
    ? await Promise.all([
        db.pregnancies.where("mother_id").anyOf(motherIds).toArray().catch(() => [] as LocalPregnancy[]),
        db.prenatalVisits.where("mother_id").anyOf(motherIds).toArray().catch(() => [] as LocalPrenatalVisit[]),
      ])
    : [[] as LocalPregnancy[], [] as LocalPrenatalVisit[]]

  const pregIdSet = new Set<string>()
  for (const p of pregs) {
    if (p.pregnancy_id) pregIdSet.add(p.pregnancy_id)
  }
  for (const m of mothers) {
    for (const p of m.pregnancies || []) {
      if (p.pregnancy_id) pregIdSet.add(p.pregnancy_id)
    }
  }
  const pregIds = Array.from(pregIdSet)
  const visitsByPregQuery = pregIds.length
    ? await db.prenatalVisits.where("pregnancy_id").anyOf(pregIds).toArray().catch(() => [] as LocalPrenatalVisit[])
    : ([] as LocalPrenatalVisit[])

  const allVisitsMap = new Map<string, LocalPrenatalVisit>()
  for (const v of [...visitsByMother, ...visitsByPregQuery]) {
    const key = v.visit_id || v.id
    if (key) allVisitsMap.set(key, v)
  }

  const visitsByPregnancy = new Map<string, LocalPrenatalVisit[]>()
  for (const v of allVisitsMap.values()) {
    if (!v.pregnancy_id) continue
    const list = visitsByPregnancy.get(v.pregnancy_id) ?? []
    list.push(v)
    visitsByPregnancy.set(v.pregnancy_id, list)
  }

  const pregsByMother = new Map<string, LocalPregnancy[]>()
  for (const p of pregs) {
    if (!p.mother_id) continue
    const list = pregsByMother.get(p.mother_id) ?? []
    list.push(p)
    pregsByMother.set(p.mother_id, list)
  }

  return mothers.map((m) => {
    const dexiePregs = pregsByMother.get(m.mother_id) ?? []
    const pregMap = new Map<string, MaternalPregnancy>()
    for (const p of m.pregnancies || []) {
      if (p.pregnancy_id) pregMap.set(p.pregnancy_id, p)
    }
    for (const p of dexiePregs) {
      const existing = pregMap.get(p.pregnancy_id)
      pregMap.set(p.pregnancy_id, {
        ...existing,
        ...p,
      })
    }

    const hydratedPregnancies = Array.from(pregMap.values()).map((p) => {
      const dexieVisits = visitsByPregnancy.get(p.pregnancy_id) ?? []
      const visitMap = new Map<string, MaternalPrenatalVisit>()
      for (const v of p.prenatalVisits ?? []) {
        if (v.visit_id) visitMap.set(v.visit_id, v)
      }
      for (const v of dexieVisits) {
        visitMap.set(v.visit_id, v)
      }
      return {
        ...p,
        prenatalVisits: Array.from(visitMap.values()),
      }
    })

    return {
      mother_id: m.mother_id,
      family_serial_no: m.family_serial_no,
      birth_date: m.birth_date,
      age: m.age,
      civil_status: m.civil_status,
      blood_type: m.blood_type,
      assigned_worker_id: m.assigned_worker_id,
      assignedWorker: m.assignedWorker,
      user: m.user || {
        first_name: m.first_name,
        middle_name: m.middle_name,
        last_name: m.last_name,
        phone_number: m.phone_number,
        email: m.email,
        address: m.address,
      },
      pregnancies: hydratedPregnancies,
      risk_level: m.risk_level,
      version: m.version,
      sync_status: m.sync_status,
    }
  })
}

export async function getMaternalRecords(token: string): Promise<MaternalListResponse> {
  const facilityId = getActiveFacilityId()
  const filterByFacility = <T extends { facility_id?: string | null; assigned_facility_id?: string | null; user?: { facility_id?: string | null } | null }>(list: T[]) =>
    facilityId ? list.filter((m) => m.facility_id === facilityId || m.assigned_facility_id === facilityId || m.user?.facility_id === facilityId) : list

  const pendingMothers = filterByFacility(await db.mothers.where("sync_status").anyOf("pending_create", "pending_update").toArray().catch(() => []))

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const localMothers = filterByFacility(await db.mothers.toArray().catch(() => []))
    if (localMothers.length > 0) {
      return {
        result: await hydrateLocalMothersWithDexie(localMothers),
      }
    }
  }

  try {
    const response = await apiRequest<MaternalListResponse>("/mother/active", { token })
    if (Array.isArray(response.result)) {
      await persistActiveMothersBatch(response.result)
    }

    const pendingUpdates = await getPendingMotherUpdates().catch(() => [])
    const updatesByMother = new Map<string, typeof pendingUpdates>()
    for (const item of pendingUpdates) {
      updatesByMother.set(item.motherId, [...(updatesByMother.get(item.motherId) ?? []), item])
    }

    const [pendingPregs, pendingVisits] = await Promise.all([
      db.pregnancies.where("sync_status").anyOf("pending_create", "pending_update").toArray().catch(() => [] as LocalPregnancy[]),
      db.prenatalVisits.where("sync_status").anyOf("pending_create", "pending_update").toArray().catch(() => [] as LocalPrenatalVisit[]),
    ])

    const mergedOnline = response.result.map((record) => {
      let updated = (updatesByMother.get(record.mother_id) ?? []).reduce((current, item) => applyMotherProfileChanges(current, item.changes), record)
      const motherPendingPregs = pendingPregs.filter((p) => p.mother_id === record.mother_id)
      const motherPendingVisits = pendingVisits.filter((v) => v.mother_id === record.mother_id)
      if (motherPendingPregs.length > 0 || motherPendingVisits.length > 0) {
        const pregMap = new Map<string, MaternalPregnancy>()
        for (const p of updated.pregnancies ?? []) {
          if (p.pregnancy_id) pregMap.set(p.pregnancy_id, p)
        }
        for (const p of motherPendingPregs) {
          const existing = pregMap.get(p.pregnancy_id)
          pregMap.set(p.pregnancy_id, { ...existing, ...p })
        }
        for (const v of motherPendingVisits) {
          const targetPreg = pregMap.get(v.pregnancy_id)
          if (targetPreg) {
            const visits = [...(targetPreg.prenatalVisits ?? []).filter((ev) => ev.visit_id !== v.visit_id), v]
            pregMap.set(v.pregnancy_id, { ...targetPreg, prenatalVisits: visits })
          }
        }
        updated = { ...updated, pregnancies: Array.from(pregMap.values()) }
      }
      return updated
    })

    const onlineIds = new Set(mergedOnline.map((m) => m.mother_id))
    const uniquePending = await hydrateLocalMothersWithDexie(
      pendingMothers.filter((m) => !onlineIds.has(m.mother_id))
    )

    return { result: [...uniquePending, ...mergedOnline] }
  } catch (error) {
    const localMothers = filterByFacility(await db.mothers.toArray().catch(() => []))
    if (localMothers.length > 0) {
      return {
        result: await hydrateLocalMothersWithDexie(localMothers),
      }
    }
    throw error
  }
}

async function buildCompositeFromDexie(motherId: string): Promise<MaternalCompositeRecord | null> {
  const resolvedMotherId = await silangSyncEngine.resolveId(motherId)
  const localMother = (await db.mothers.get(resolvedMotherId)) ?? (resolvedMotherId !== motherId ? await db.mothers.get(motherId) : undefined)
  if (!localMother) return null

  const targetMotherId = localMother.mother_id || localMother.id
  const pregs = await db.pregnancies.where("mother_id").equals(targetMotherId).toArray().catch(() => [])
  const pregIds = pregs.map((p) => p.pregnancy_id).filter(Boolean)
  const visitsByMother = await db.prenatalVisits.where("mother_id").equals(targetMotherId).toArray().catch(() => [])
  const visitsByPreg = pregIds.length ? await db.prenatalVisits.where("pregnancy_id").anyOf(pregIds).toArray().catch(() => []) : []
  const allVisitsMap = new Map<string, LocalPrenatalVisit>()
  for (const v of [...visitsByMother, ...visitsByPreg]) {
    const key = v.visit_id || v.id
    if (key) allVisitsMap.set(key, v)
  }
  const visits = Array.from(allVisitsMap.values())
  const appts = await db.appointments.where("mother_id").equals(targetMotherId).toArray().catch(() => [])
  const labs = await db.labScreenings.where("mother_id").equals(targetMotherId).toArray().catch(() => [])
  const delivsByMother = await db.deliveryOutcomes.where("mother_id").equals(targetMotherId).toArray().catch(() => [])
  const delivsByPreg = pregIds.length ? await db.deliveryOutcomes.where("pregnancy_id").anyOf(pregIds).toArray().catch(() => []) : []
  const allDelivMap = new Map<string, LocalDeliveryOutcome>()
  for (const d of [...delivsByMother, ...delivsByPreg]) {
    allDelivMap.set(d.delivery_id || d.id, d)
  }
  const delivs = Array.from(allDelivMap.values())
  const prex = await db.prescriptions.where("mother_id").equals(targetMotherId).toArray().catch(() => [])

  return {
    mother_id: localMother.mother_id,
    family_serial_no: localMother.family_serial_no,
    birth_date: localMother.birth_date,
    age: localMother.age,
    civil_status: localMother.civil_status,
    blood_type: localMother.blood_type,
    assigned_worker_id: localMother.assigned_worker_id,
    assignedWorker: localMother.assignedWorker,
    risk_level: localMother.risk_level,
    profile_url: localMother.profile_url || localMother.photo_url || localMother.user?.profile_url,
    photo_url: localMother.photo_url || localMother.profile_url || localMother.user?.photo_url,
    user: localMother.user ? {
      ...localMother.user,
      profile_url: localMother.user.profile_url || localMother.profile_url || localMother.photo_url,
      photo_url: localMother.user.photo_url || localMother.photo_url || localMother.profile_url,
    } : {
      first_name: localMother.first_name,
      middle_name: localMother.middle_name,
      last_name: localMother.last_name,
      phone_number: localMother.phone_number,
      email: localMother.email,
      address: localMother.address,
      profile_url: localMother.profile_url || localMother.photo_url,
      photo_url: localMother.photo_url || localMother.profile_url,
    },
    pregnancies: pregs.map((p) => ({
      ...p,
      prenatalVisits: visits.filter((v) => v.pregnancy_id === p.pregnancy_id),
      deliveryOutcomes: delivs.filter((d) => d.pregnancy_id === p.pregnancy_id).map((d) => ({
        ...d,
        newbornRecords: d.newbornRecords ?? [],
      })),
      labScreenings: labs.filter((l) => l.pregnancy_id === p.pregnancy_id),
    })),
    prenatalVisits: visits,
    labRecords: labs.map((l) => ({
      screening_id: l.screening_id,
      screening_type: l.screening_type,
      date_of_screening: l.date_of_screening,
      result: l.result,
      remarks: l.remarks,
      file_url: l.file_url,
    })),
    appointments: appts.map((a) => ({
      appointment_id: a.appointment_id,
      appointment_date: a.appointment_date,
      appointment_time: a.appointment_time,
      appointment_type: a.appointment_type,
      reason: a.reason,
      status: a.status,
      user_id: a.user_id,
      facility_id: a.facility_id,
      facility: a.facility,
    })),
    deliveries: delivs.map((d) => ({
      delivery_id: d.delivery_id,
      delivery_date: d.delivery_date,
      place_of_delivery: d.place_of_delivery,
      mode_of_delivery: d.mode_of_delivery,
      duration_of_labor_hours: d.duration_of_labor_hours,
      blood_loss_ml: d.blood_loss_ml,
      delivery_complications: d.delivery_complications,
      birth_attendant: d.birth_attendant,
      maternal_outcome: d.maternal_outcome,
      immediate_breastfeeding: d.immediate_breastfeeding,
      newbornRecords: d.newbornRecords ?? [],
    })),
    supplements: prex.map((pr: any) => ({
      supplement_id: pr.supplement_id || pr.prescription_id,
      pregnancy_id: pr.pregnancy_id,
      visit_id: pr.visit_id,
      supplement_type: pr.supplement_type || pr.medication_name,
      tablets_given_count: pr.tablets_given_count ?? 1,
      date_given: pr.date_given || pr.prescribed_date,
      is_completed: pr.is_completed ?? false,
    })),
    sync_status: localMother.sync_status,
  }
}

async function mergePendingVisitsIntoComposite(result: MaternalCompositeRecord): Promise<MaternalCompositeRecord> {
  const pregIds = (result.pregnancies ?? []).map((p) => p.pregnancy_id).filter(Boolean)
  const pendingVisits = await db.prenatalVisits
    .where("sync_status")
    .anyOf("pending_create", "pending_update")
    .toArray()
    .catch(() => [] as LocalPrenatalVisit[])

  const matchingPending = pendingVisits.filter(
    (v) => v.mother_id === result.mother_id || (v.pregnancy_id && pregIds.includes(v.pregnancy_id))
  )
  if (matchingPending.length === 0) return result

  const updatedPregnancies = (result.pregnancies ?? []).map((p) => {
    const pregPending = matchingPending.filter((v) => v.pregnancy_id === p.pregnancy_id)
    if (pregPending.length === 0) return p
    const visitMap = new Map<string, MaternalPrenatalVisit>()
    for (const v of p.prenatalVisits ?? []) {
      if (v.visit_id) visitMap.set(v.visit_id, v)
    }
    for (const v of pregPending) {
      const key = v.visit_id || v.id
      if (key) visitMap.set(key, { ...(visitMap.get(key) || {}), ...v })
    }
    return { ...p, prenatalVisits: Array.from(visitMap.values()) }
  })

  const directVisitMap = new Map<string, MaternalPrenatalVisit>()
  for (const v of result.prenatalVisits ?? []) {
    if (v.visit_id) directVisitMap.set(v.visit_id, v)
  }
  for (const v of matchingPending) {
    const key = v.visit_id || v.id
    if (key) directVisitMap.set(key, { ...(directVisitMap.get(key) || {}), ...v })
  }

  return {
    ...result,
    pregnancies: updatedPregnancies,
    prenatalVisits: Array.from(directVisitMap.values()),
  }
}

export async function getMaternalProfile(token: string, motherId: string): Promise<{ result: MaternalCompositeRecord }> {
  const resolvedMotherId = await silangSyncEngine.resolveId(motherId)
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const composite = await buildCompositeFromDexie(resolvedMotherId)
    if (composite) {
      return { result: composite }
    }
  }

  try {
    const response = await apiRequest<{ result: MaternalCompositeRecord }>(`/mother/composite/${encodeURIComponent(resolvedMotherId)}`, { token })
    const result = response.result
    if (result) {
      await persistCompositeProfileBatch(result)
      const merged = await mergePendingVisitsIntoComposite(result)
      return { result: merged }
    }
    return { result }
  } catch (error) {
    const composite = await buildCompositeFromDexie(resolvedMotherId)
    if (composite) {
      return { result: composite }
    }
    throw error
  }
}

function getCurrentSessionUserId(): string | null {
  if (typeof window === "undefined") return null
  for (const storage of [window.sessionStorage, window.localStorage]) {
    for (const key of ["silang.auth.session", "silang.auth.offline-session"]) {
      const saved = storage.getItem(key)
      if (!saved) continue
      try {
        const parsed = JSON.parse(saved)
        if (parsed?.user?.user_id) return parsed.user.user_id
      } catch {}
    }
  }
  return null
}

async function saveOfflineMaternalRecord(input: RegisterMaternalRecordInput): Promise<RegisterMotherResponse> {
  const suffix = crypto.randomUUID()
  const tempId = `temp-m-${suffix}`
  const tempUserId = `temp-u-${suffix}`
  const facilityId = input.facility_id ?? getActiveFacilityId() ?? undefined
  const localMother: LocalMother = {
    id: tempId,
    mother_id: tempId,
    user_id: tempUserId,
    first_name: input.first_name,
    middle_name: input.middle_name,
    last_name: input.last_name,
    phone_number: input.phone_number,
    email: input.email,
    address: input.address,
    family_serial_no: input.family_serial_no,
    birth_date: input.birth_date,
    civil_status: input.civil_status,
    blood_type: input.blood_type,
    facility_id: facilityId,
    assigned_worker_id: input.assigned_worker_id,
    created_by_id: getCurrentSessionUserId() ?? undefined,
    user: {
      user_id: tempUserId,
      facility_id: facilityId,
      first_name: input.first_name,
      middle_name: input.middle_name,
      last_name: input.last_name,
      phone_number: input.phone_number,
      email: input.email,
      address: input.address,
    },
    pregnancies: [],
    sync_status: "pending_create",
    updated_at: Date.now(),
  }
  await db.mothers.put(localMother)
  await silangSyncEngine.enqueue({
    client_mutation_id: crypto.randomUUID(),
    entity_type: "mother",
    action: "CREATE",
    endpoint: "/mother/register",
    method: "POST",
    payload: input,
    temp_id: tempId,
  })
  return {
    message: "Maternal record saved offline",
    result: { mother: localMother as any },
    mother: localMother as any,
    offline: true,
  }
}

export const registerMaternalRecord = async (token: string, input: RegisterMaternalRecordInput): Promise<RegisterMotherResponse> => {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine

  if (isOffline) {
    return saveOfflineMaternalRecord(input)
  }

  try {
    const res = await apiRequest<RegisterMotherResponse>("/mother/register", {
      method: "POST",
      token,
      body: JSON.stringify(input),
    })
    const mother = res.result?.mother ?? res.mother
    const userObj = res.result?.user ?? (mother as any)?.user
    if (mother?.mother_id) {
      await db.mothers.put({
        ...mother,
        id: mother.mother_id,
        user_id: (mother as any).user_id ?? userObj?.user_id ?? null,
        user: userObj ?? (mother as any).user,
        facility_id: (mother as any).facility_id ?? input.facility_id ?? getActiveFacilityId() ?? null,
        first_name: input.first_name,
        middle_name: input.middle_name,
        last_name: input.last_name,
        phone_number: input.phone_number,
        email: input.email,
        address: input.address,
        sync_status: "synced",
        updated_at: Date.now(),
      }).catch(() => {})
    }
    return res
  } catch (error: any) {
    if (error instanceof TypeError || !navigator.onLine) {
      return saveOfflineMaternalRecord(input)
    }
    throw error
  }
}

export const registerPregnancy = async (token: string, input: RegisterPregnancyInput) => {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine

  if (isOffline) {
    const tempPregId = `temp-p-${crypto.randomUUID()}`
    const localPreg: LocalPregnancy = {
      id: tempPregId,
      pregnancy_id: tempPregId,
      mother_id: input.motherId,
      lmp_date: input.lmp_date,
      edd_date: input.edd_date,
      gravida: input.gravida,
      parity: input.parity,
      pregnancy_status: input.pregnancy_status,
      height_cm: input.height_cm,
      bmi_1st_trimester: input.bmi_1st_trimester,
      bmi_category: input.bmi_category,
      completed_8anc: input.completed_8anc,
      prev_caesarean: input.prev_caesarean,
      consecutive_miscarriages: input.consecutive_miscarriages,
      stillbirth_history: input.stillbirth_history,
      pph_history: input.pph_history,
      has_heart_disease: input.has_heart_disease,
      has_diabetes: input.has_diabetes,
      has_tb: input.has_tb,
      has_asthma: input.has_asthma,
      has_goiter: input.has_goiter,
      co_morbidities: input.co_morbidities,
      previous_delivery_history: input.previous_delivery_history,
      prenatal_visits: [],
      sync_status: "pending_create",
      updated_at: Date.now(),
    }
    await db.pregnancies.put(localPreg)
    const mother = await db.mothers.get(input.motherId)
    if (mother) {
      const current = Array.isArray(mother.pregnancies) ? mother.pregnancies : []
      await db.mothers.update(input.motherId, {
        pregnancies: [localPreg as any, ...current],
        updated_at: Date.now(),
      })
    }
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "pregnancy",
      action: "CREATE",
      endpoint: "/pregnancy/register",
      method: "POST",
      payload: input,
      temp_id: tempPregId,
    })
    return {
      message: "Pregnancy record saved offline",
      pregnancy: localPreg as any,
      offline: true,
    }
  }

  try {
    const res = await apiRequest<{ message?: string; pregnancy?: MaternalPregnancy }>("/pregnancy/register", {
      method: "POST",
      token,
      body: JSON.stringify(input),
    })
    if (res.pregnancy) {
      await db.pregnancies.put({
        ...res.pregnancy,
        id: res.pregnancy.pregnancy_id,
        mother_id: input.motherId,
        sync_status: "synced",
        updated_at: Date.now(),
      }).catch(() => {})
    }
    return res
  } catch (error: any) {
    if (error instanceof TypeError || !navigator.onLine) {
      const tempPregId = `temp-p-${crypto.randomUUID()}`
      const localPreg: LocalPregnancy = {
        id: tempPregId,
        pregnancy_id: tempPregId,
        mother_id: input.motherId,
        lmp_date: input.lmp_date,
        edd_date: input.edd_date,
        gravida: input.gravida,
        parity: input.parity,
        pregnancy_status: input.pregnancy_status,
        height_cm: input.height_cm,
        bmi_1st_trimester: input.bmi_1st_trimester,
        bmi_category: input.bmi_category,
        completed_8anc: input.completed_8anc,
        prev_caesarean: input.prev_caesarean,
        consecutive_miscarriages: input.consecutive_miscarriages,
        stillbirth_history: input.stillbirth_history,
        pph_history: input.pph_history,
        has_heart_disease: input.has_heart_disease,
        has_diabetes: input.has_diabetes,
        has_tb: input.has_tb,
        has_asthma: input.has_asthma,
        has_goiter: input.has_goiter,
        co_morbidities: input.co_morbidities,
        previous_delivery_history: input.previous_delivery_history,
        prenatal_visits: [],
        sync_status: "pending_create",
        updated_at: Date.now(),
      }
      await db.pregnancies.put(localPreg)
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "pregnancy",
        action: "CREATE",
        endpoint: "/pregnancy/register",
        method: "POST",
        payload: input,
        temp_id: tempPregId,
      })
      return {
        message: "Pregnancy record saved offline",
        pregnancy: localPreg as any,
        offline: true,
      }
    }
    throw error
  }
}

export const registerDeliveryOutcome = async (token: string, input: RegisterDeliveryOutcomeInput) => {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine
  if (isOffline) {
    const tempId = `temp-del-${crypto.randomUUID()}`
    const preg = await db.pregnancies.get(input.pregnancy_id).catch(() => null)
    const motherId = (input as any).mother_id || preg?.mother_id || ""
    const localDelivery: LocalDeliveryOutcome = {
      id: tempId,
      delivery_id: tempId,
      pregnancy_id: input.pregnancy_id,
      mother_id: motherId,
      delivery_date: input.delivery_date,
      place_of_delivery: input.place_of_delivery,
      mode_of_delivery: input.mode_of_delivery,
      birth_attendant: input.birth_attendant,
      maternal_outcome: input.maternal_outcome,
      immediate_breastfeeding: input.immediate_breastfeeding,
      duration_of_labor_hours: input.duration_of_labor_hours,
      blood_loss_ml: input.blood_loss_ml,
      delivery_complications: input.delivery_complications,
      newbornRecords: input.newborns,
      sync_status: "pending_create",
      updated_at: Date.now(),
    }
    await db.deliveryOutcomes.put(localDelivery)
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "delivery_outcome",
      action: "CREATE",
      endpoint: "/delivery-outcome/register",
      method: "POST",
      payload: { ...input, mother_id: motherId },
      temp_id: tempId,
    })
    return { message: "Delivery outcome saved offline", data: localDelivery as any, offline: true }
  }

  try {
    return await apiRequest<{ message?: string; data?: MaternalDelivery }>("/delivery-outcome/register", {
      method: "POST",
      token,
      body: JSON.stringify(input),
    })
  } catch (error: any) {
    if (error instanceof TypeError || !navigator.onLine) {
      const tempId = `temp-del-${crypto.randomUUID()}`
      const preg = await db.pregnancies.get(input.pregnancy_id).catch(() => null)
      const motherId = (input as any).mother_id || preg?.mother_id || ""
      const localDelivery: LocalDeliveryOutcome = {
        id: tempId,
        delivery_id: tempId,
        pregnancy_id: input.pregnancy_id,
        mother_id: motherId,
        delivery_date: input.delivery_date,
        place_of_delivery: input.place_of_delivery,
        mode_of_delivery: input.mode_of_delivery,
        birth_attendant: input.birth_attendant,
        maternal_outcome: input.maternal_outcome,
        immediate_breastfeeding: input.immediate_breastfeeding,
        duration_of_labor_hours: input.duration_of_labor_hours,
        blood_loss_ml: input.blood_loss_ml,
        delivery_complications: input.delivery_complications,
        newbornRecords: input.newborns,
        sync_status: "pending_create",
        updated_at: Date.now(),
      }
      await db.deliveryOutcomes.put(localDelivery)
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "delivery_outcome",
        action: "CREATE",
        endpoint: "/delivery-outcome/register",
        method: "POST",
        payload: { ...input, mother_id: motherId },
        temp_id: tempId,
      })
      return { message: "Delivery outcome saved offline", data: localDelivery as any, offline: true }
    }
    throw error
  }
}

export const deleteMaternalRecord = async (token: string, motherId: string) => {
  await db.mothers.delete(motherId).catch(() => {})
  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "mother",
      action: "DELETE",
      endpoint: `/mother/delete/soft/${encodeURIComponent(motherId)}`,
      method: "DELETE",
      payload: {},
      temp_id: motherId,
    })
    return { message: "Maternal record deleted offline" }
  }
  return apiRequest<{ message?: string }>(`/mother/delete/soft/${encodeURIComponent(motherId)}`, {
    method: "DELETE",
    token,
  })
}

export const connectMotherToFacility = (token: string, code: string) =>
  apiRequest<{ message?: string; mother?: MaternalRecord }>("/mother/assign-facility", {
    method: "POST",
    token,
    body: JSON.stringify({ mother_code: code.trim() }),
  })

export async function updateMaternalRecord(
  token: string,
  motherId: string,
  input: Partial<RegisterMaternalRecordInput>,
  offlineContext?: { baseRecord: MaternalCompositeRecord; motherName: string },
) {
  const existingLocal = await db.mothers.get(motherId)
  if (existingLocal) {
    await db.mothers.update(motherId, {
      ...input,
      user: { ...(existingLocal.user || {}), ...input },
      sync_status: "pending_update",
      updated_at: Date.now(),
    })
  }

  if (!navigator.onLine) {
    if (offlineContext) {
      await enqueueMotherProfileUpdate({ motherId, motherName: offlineContext.motherName, baseRecord: offlineContext.baseRecord, changes: input })
    }
    const blobIds = typeof input.profile_url === "string" && input.profile_url.startsWith("blob-") ? [input.profile_url] : undefined
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "mother",
      action: "UPDATE",
      endpoint: `/mother/update/${encodeURIComponent(motherId)}`,
      method: "PUT",
      payload: input,
      blob_ids: blobIds,
    })
    return { queued: true as const }
  }

  try {
    return await apiRequest<{ message?: string; result?: MaternalRecord; queued?: false }>(`/mother/update/${encodeURIComponent(motherId)}`, {
      method: "PUT",
      token,
      body: JSON.stringify({ ...input, version: offlineContext?.baseRecord.version }),
    })
  } catch (error) {
    if (isNetworkFailure(error)) {
      if (offlineContext) {
        await enqueueMotherProfileUpdate({ motherId, motherName: offlineContext.motherName, baseRecord: offlineContext.baseRecord, changes: input })
      }
      const blobIds = typeof input.profile_url === "string" && input.profile_url.startsWith("blob-") ? [input.profile_url] : undefined
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "mother",
        action: "UPDATE",
        endpoint: `/mother/update/${encodeURIComponent(motherId)}`,
        method: "PUT",
        payload: input,
        blob_ids: blobIds,
      })
      return { queued: true as const }
    }
    throw error
  }
}

export async function uploadMaternalAvatar(token: string, motherId: string, file: File): Promise<{ profile_url: string; offline?: boolean }> {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine
  if (isOffline) {
    const blobId = `blob-${crypto.randomUUID()}`
    await db.blobs.put({
      id: blobId,
      data: file,
      filename: file.name,
      mime_type: file.type,
    })
    const existingLocal = await db.mothers.get(motherId)
    if (existingLocal) {
      await db.mothers.update(motherId, {
        profile_url: blobId,
        photo_url: blobId,
        user: { ...(existingLocal.user || {}), profile_url: blobId },
        sync_status: "pending_update",
        updated_at: Date.now(),
      })
    }
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "mother",
      action: "UPDATE",
      endpoint: `/mother/update/${encodeURIComponent(motherId)}`,
      method: "PUT",
      payload: { profile_url: blobId, photo_url: blobId },
      blob_ids: [blobId],
    })
    return { profile_url: blobId, offline: true }
  }

  try {
    const body = new FormData()
    body.append("file", file)
    let uploadedUrl = ""
    try {
      const avatarRes = await apiRequest<{ fileUrl?: string; profile_url?: string }>("/patient/mother/avatar/upload", {
        method: "POST",
        token,
        body,
      })
      uploadedUrl = avatarRes.profile_url || avatarRes.fileUrl || ""
    } catch {
      const labRes = await apiRequest<{ file_url: string }>("/lab-screening/upload", {
        method: "POST",
        token,
        body,
      })
      uploadedUrl = labRes.file_url || ""
    }

    if (!uploadedUrl) throw new Error("Could not process avatar upload")

    await updateMaternalRecord(token, motherId, { profile_url: uploadedUrl, photo_url: uploadedUrl })
    const existingLocal = await db.mothers.get(motherId)
    if (existingLocal) {
      await db.mothers.update(motherId, {
        profile_url: uploadedUrl,
        photo_url: uploadedUrl,
        user: { ...(existingLocal.user || {}), profile_url: uploadedUrl },
        sync_status: "synced",
        updated_at: Date.now(),
      })
    }
    return { profile_url: uploadedUrl, offline: false }
  } catch (error) {
    if (isNetworkFailure(error)) {
      const blobId = `blob-${crypto.randomUUID()}`
      await db.blobs.put({
        id: blobId,
        data: file,
        filename: file.name,
        mime_type: file.type,
      })
      const existingLocal = await db.mothers.get(motherId)
      if (existingLocal) {
        await db.mothers.update(motherId, {
          profile_url: blobId,
          photo_url: blobId,
          user: { ...(existingLocal.user || {}), profile_url: blobId },
          sync_status: "pending_update",
          updated_at: Date.now(),
        })
      }
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "mother",
        action: "UPDATE",
        endpoint: `/mother/update/${encodeURIComponent(motherId)}`,
        method: "PUT",
        payload: { profile_url: blobId, photo_url: blobId },
        blob_ids: [blobId],
      })
      return { profile_url: blobId, offline: true }
    }
    throw error
  }
}

export const getMaternalStaff = (token: string) =>
  apiRequest<{ result: MaternalStaff[] }>("/auth/staff", { token })

export const assignMaternalStaff = (token: string, motherId: string, staffId: string) =>
  apiRequest<{ message?: string; result?: MaternalRecord }>(`/mother/assign-staff/${encodeURIComponent(motherId)}`, {
    method: "PUT",
    token,
    body: JSON.stringify({ assigned_worker_id: staffId }),
  })

export const overrideMaternalRisk = async (
  token: string,
  visitId: string | undefined,
  input: { risk_level: string; override_reason: string; pregnancy_id?: string; mother_id?: string }
) => {
  const resolvedVisitId = visitId ? await silangSyncEngine.resolveId(visitId) : undefined
  const resolvedPregnancyId = input.pregnancy_id ? await silangSyncEngine.resolveId(input.pregnancy_id) : undefined
  const resolvedMotherId = input.mother_id ? await silangSyncEngine.resolveId(input.mother_id) : undefined
  const normalizedRiskLabel = normalizeMaternalRisk(input.risk_level)

  const applyLocalRiskOverride = async (syncStatus: SyncStatus) => {
    let targetVisit: LocalPrenatalVisit | undefined
    if (resolvedVisitId) {
      targetVisit = await db.prenatalVisits.get(resolvedVisitId).catch(() => undefined)
    }
    if (!targetVisit && visitId && visitId !== resolvedVisitId) {
      targetVisit = await db.prenatalVisits.get(visitId).catch(() => undefined)
    }
    if (!targetVisit && resolvedPregnancyId) {
      const visits = await db.prenatalVisits.where("pregnancy_id").equals(resolvedPregnancyId).toArray().catch(() => [])
      targetVisit = visits.sort((a, b) => new Date(b.visit_date ?? 0).getTime() - new Date(a.visit_date ?? 0).getTime())[0]
    }
    if (!targetVisit && resolvedMotherId) {
      const visits = await db.prenatalVisits.where("mother_id").equals(resolvedMotherId).toArray().catch(() => [])
      targetVisit = visits.sort((a, b) => new Date(b.visit_date ?? 0).getTime() - new Date(a.visit_date ?? 0).getTime())[0]
    }

    if (targetVisit) {
      const currentObs = targetVisit.danger_signs_observed || ""
      const nextObs = input.override_reason
        ? currentObs
          ? `${currentObs} | Override: ${input.override_reason}`
          : `Clinical Override: ${input.override_reason}`
        : currentObs
      await db.prenatalVisits.update(targetVisit.id, {
        risk_level_assessed: normalizedRiskLabel,
        danger_signs_observed: nextObs || null,
        sync_status: syncStatus,
        updated_at: Date.now(),
      }).catch(() => {})
    }

    const targetPregId = targetVisit?.pregnancy_id || resolvedPregnancyId
    if (targetPregId) {
      await db.pregnancies.update(targetPregId, {
        risk_level: normalizedRiskLabel,
        updated_at: Date.now(),
      }).catch(() => {})
    }

    const targetMotherId = targetVisit?.mother_id || resolvedMotherId
    if (targetMotherId) {
      await db.mothers.update(targetMotherId, {
        risk_level: normalizedRiskLabel,
        updated_at: Date.now(),
      }).catch(() => {})
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("silang:maternal-records-updated"))
    }
    return targetVisit
  }

  const endpoint = resolvedVisitId
    ? `/prenatal-visit/override-risk/${encodeURIComponent(resolvedVisitId)}`
    : "/prenatal-visit/override-risk"
  const requestPayload = {
    ...input,
    pregnancy_id: resolvedPregnancyId,
    mother_id: resolvedMotherId,
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const localVisit = await applyLocalRiskOverride("pending_update")
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "prenatal_visit",
      action: "UPDATE",
      endpoint,
      method: "PUT",
      payload: {
        ...requestPayload,
        risk_level_assessed: normalizedRiskLabel,
      },
      temp_id: localVisit?.id || resolvedVisitId,
    })
    return { message: "Clinical risk level updated offline", offline: true }
  }

  try {
    const res = await apiRequest<{ message?: string; prenatalVisit?: MaternalPrenatalVisit }>(endpoint, {
      method: "PUT",
      token,
      body: JSON.stringify(requestPayload),
    })
    await applyLocalRiskOverride("synced")
    return res
  } catch (error) {
    if (isNetworkFailure(error)) {
      const localVisit = await applyLocalRiskOverride("pending_update")
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "prenatal_visit",
        action: "UPDATE",
        endpoint,
        method: "PUT",
        payload: {
          ...requestPayload,
          risk_level_assessed: normalizedRiskLabel,
        },
        temp_id: localVisit?.id || resolvedVisitId,
      })
      return { message: "Clinical risk level updated offline", offline: true }
    }
    throw error
  }
}

export type RegisterPrenatalVisitInput = {
  mother_id?: string
  pregnancy_id: string
  health_worker_id?: string
  visit_date?: string | null
  trimester: number
  visit_number: number
  age_of_gestation_weeks: number
  weight_kg: number
  temperature_celsius: number
  pulse_rate_bpm: number
  bp_diastolic: number
  bp_systolic: number
  fundic_height_cm?: number
  fetal_heart_tone_bpm?: number
  fetal_presentation?: string
  chief_complaint?: string
  danger_signs_observed?: string
  has_vaginal_bleeding?: boolean
  has_pallor?: boolean
  has_edema?: boolean
  has_fever?: boolean
}

export type RegisterMaternalSupplementInput = {
  mother_id: string
  pregnancy_id: string
  visit_id?: string
  supplement_type: string
  tablets_given_count: number
  date_given: string
}

export type RegisterMaternalSupplementResponse = {
  message?: string
  supplement_record?: MaternalSupplement
  data?: MaternalSupplement
  offline?: boolean
}

export const registerPrenatalVisit = async (token: string, input: RegisterPrenatalVisitInput) => {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine

  if (isOffline) {
    const tempVisitId = `temp-v-${crypto.randomUUID()}`
    const preg = await db.pregnancies.get(input.pregnancy_id).catch(() => null)
    const mother = preg?.mother_id ? await db.mothers.get(preg.mother_id).catch(() => null) : null
    const baselineVisit = await db.prenatalVisits
      .where("pregnancy_id")
      .equals(input.pregnancy_id)
      .filter((v) => v.trimester === 1)
      .first()
      .catch(() => null)

    const cdssResult = evaluateLocalVisitRisk({
      vitals: input,
      mother,
      pregnancy: preg,
      baselineVisit,
    })

    const resolvedMotherId = input.mother_id || preg?.mother_id || ""
    const localVisit: LocalPrenatalVisit = {
      id: tempVisitId,
      visit_id: tempVisitId,
      pregnancy_id: input.pregnancy_id,
      mother_id: resolvedMotherId,
      health_worker_id: input.health_worker_id,
      trimester: input.trimester,
      visit_number: input.visit_number,
      age_of_gestation_weeks: input.age_of_gestation_weeks,
      weight_kg: input.weight_kg,
      temperature_celsius: input.temperature_celsius,
      pulse_rate_bpm: input.pulse_rate_bpm,
      bp_diastolic: input.bp_diastolic,
      bp_systolic: input.bp_systolic,
      fundic_height_cm: input.fundic_height_cm,
      fetal_heart_tone_bpm: input.fetal_heart_tone_bpm,
      fetal_presentation: input.fetal_presentation,
      chief_complaint: input.chief_complaint,
      danger_signs_observed: input.danger_signs_observed,
      has_vaginal_bleeding: input.has_vaginal_bleeding,
      has_pallor: input.has_pallor,
      has_edema: input.has_edema,
      has_fever: input.has_fever,
      risk_level_assessed: cdssResult.risk_level_label,
      tews_score: cdssResult.tews_score,
      triggers: cdssResult.triggers,
      protocols: cdssResult.protocols,
      visit_date: new Date().toISOString(),
      sync_status: "pending_create",
      updated_at: Date.now(),
    }

    await db.prenatalVisits.put(localVisit)
    if (preg) {
      await db.pregnancies.update(preg.id, {
        risk_level: cdssResult.risk_level_label,
        updated_at: Date.now(),
      }).catch(() => {})
    }
    if (resolvedMotherId) {
      await db.mothers.update(resolvedMotherId, {
        risk_level: cdssResult.risk_level_label,
        updated_at: Date.now(),
      }).catch(() => {})
    }

    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "prenatal_visit",
      action: "CREATE",
      endpoint: "/prenatal-visit/register",
      method: "POST",
      payload: {
        ...input,
        mother_id: resolvedMotherId || undefined,
        risk_level_assessed: cdssResult.risk_level_label,
        tews_score: cdssResult.tews_score,
      },
      temp_id: tempVisitId,
    })
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("silang:maternal-records-updated"))
    }
    return {
      message: "Prenatal visit saved offline",
      prenatalVisit: localVisit as any,
      offline: true,
    }
  }

  try {
    const res = await apiRequest<{ message?: string; prenatalVisit?: MaternalPregnancy["prenatalVisits"] extends (infer T)[] | undefined ? T : never; cdssAssessment?: { tews_score?: number; risk_level?: string } }>("/prenatal-visit/register", {
      method: "POST",
      token,
      body: JSON.stringify(input),
    })
    if (res.prenatalVisit) {
      const v = res.prenatalVisit as any
      if (v.visit_id) {
        const preg = await db.pregnancies.get(v.pregnancy_id || input.pregnancy_id).catch(() => null)
        const resolvedMotherId = input.mother_id || preg?.mother_id || ""
        const syncedRisk = v.risk_level_assessed ? normalizeMaternalRisk(v.risk_level_assessed) : undefined
        await db.prenatalVisits.put({
          ...v,
          id: v.visit_id,
          pregnancy_id: v.pregnancy_id || input.pregnancy_id,
          mother_id: resolvedMotherId,
          tews_score: v.tews_score ?? res.cdssAssessment?.tews_score,
          sync_status: "synced",
          updated_at: Date.now(),
        }).catch(() => {})
        if (syncedRisk) {
          if (preg) {
            await db.pregnancies.update(preg.id, { risk_level: syncedRisk, updated_at: Date.now() }).catch(() => {})
          }
          if (resolvedMotherId) {
            await db.mothers.update(resolvedMotherId, { risk_level: syncedRisk, updated_at: Date.now() }).catch(() => {})
          }
        }
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("silang:maternal-records-updated"))
        }
      }
    }
    return res
  } catch (error: any) {
    if (error instanceof TypeError || !navigator.onLine) {
      const tempVisitId = `temp-v-${crypto.randomUUID()}`
      const preg = await db.pregnancies.get(input.pregnancy_id).catch(() => null)
      const mother = preg?.mother_id ? await db.mothers.get(preg.mother_id).catch(() => null) : null
      const baselineVisit = await db.prenatalVisits
        .where("pregnancy_id")
        .equals(input.pregnancy_id)
        .filter((v) => v.trimester === 1)
        .first()
        .catch(() => null)

      const cdssResult = evaluateLocalVisitRisk({
        vitals: input,
        mother,
        pregnancy: preg,
        baselineVisit,
      })

      const resolvedMotherId = input.mother_id || preg?.mother_id || ""
      const localVisit: LocalPrenatalVisit = {
        id: tempVisitId,
        visit_id: tempVisitId,
        pregnancy_id: input.pregnancy_id,
        mother_id: resolvedMotherId,
        health_worker_id: input.health_worker_id,
        trimester: input.trimester,
        visit_number: input.visit_number,
        age_of_gestation_weeks: input.age_of_gestation_weeks,
        weight_kg: input.weight_kg,
        temperature_celsius: input.temperature_celsius,
        pulse_rate_bpm: input.pulse_rate_bpm,
        bp_diastolic: input.bp_diastolic,
        bp_systolic: input.bp_systolic,
        fundic_height_cm: input.fundic_height_cm,
        fetal_heart_tone_bpm: input.fetal_heart_tone_bpm,
        fetal_presentation: input.fetal_presentation,
        chief_complaint: input.chief_complaint,
        danger_signs_observed: input.danger_signs_observed,
        has_vaginal_bleeding: input.has_vaginal_bleeding,
        has_pallor: input.has_pallor,
        has_edema: input.has_edema,
        has_fever: input.has_fever,
        risk_level_assessed: cdssResult.risk_level_label,
        tews_score: cdssResult.tews_score,
        triggers: cdssResult.triggers,
        protocols: cdssResult.protocols,
        visit_date: new Date().toISOString(),
        sync_status: "pending_create",
        updated_at: Date.now(),
      }

      await db.prenatalVisits.put(localVisit)
      if (preg) {
        await db.pregnancies.update(preg.id, {
          risk_level: cdssResult.risk_level_label,
          updated_at: Date.now(),
        }).catch(() => {})
      }
      if (resolvedMotherId) {
        await db.mothers.update(resolvedMotherId, {
          risk_level: cdssResult.risk_level_label,
          updated_at: Date.now(),
        }).catch(() => {})
      }

      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "prenatal_visit",
        action: "CREATE",
        endpoint: "/prenatal-visit/register",
        method: "POST",
        payload: {
          ...input,
          mother_id: resolvedMotherId || undefined,
          risk_level_assessed: cdssResult.risk_level_label,
          tews_score: cdssResult.tews_score,
        },
        temp_id: tempVisitId,
      })
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("silang:maternal-records-updated"))
      }
      return {
        message: "Prenatal visit saved offline",
        prenatalVisit: localVisit as any,
        offline: true,
      }
    }
    throw error
  }
}

export type UpdatePrenatalVisitInput = {
  pregnancy_id?: string
  visit_number?: number
  age_of_gestation_weeks?: number
  trimester?: number
  bp_systolic?: number
  bp_diastolic?: number
  weight_kg?: number
  pulse_rate_bpm?: number
  temperature_celsius?: number
  fundic_height_cm?: number | null
  fetal_heart_tone_bpm?: number | null
  fetal_presentation?: string | null
  chief_complaint?: string | null
  danger_signs_observed?: string | null
  has_vaginal_bleeding?: boolean
  has_fever?: boolean
  has_edema?: boolean
  has_pallor?: boolean
  visit_date?: string
  version?: number
}

export const updatePrenatalVisit = async (
  token: string,
  visitId: string,
  input: UpdatePrenatalVisitInput
) => {
  const existingVisit = await db.prenatalVisits.get(visitId).catch(() => null)
  let cdssUpdates: { risk_level_assessed?: string; tews_score?: number } = {}
  if (existingVisit) {
    const pregId = input.pregnancy_id || existingVisit.pregnancy_id
    const preg = pregId ? await db.pregnancies.get(pregId).catch(() => null) : null
    const mother = preg?.mother_id ? await db.mothers.get(preg.mother_id).catch(() => null) : null
    const baselineVisit = pregId
      ? await db.prenatalVisits
          .where("pregnancy_id")
          .equals(pregId)
          .filter((v) => v.trimester === 1 && v.id !== visitId)
          .first()
          .catch(() => null)
      : null

    const cdssResult = evaluateLocalVisitRisk({
      vitals: { ...existingVisit, ...input },
      mother,
      pregnancy: preg,
      baselineVisit,
    })
    cdssUpdates = {
      risk_level_assessed: cdssResult.risk_level_label,
      tews_score: cdssResult.tews_score,
    }
  }

  await db.prenatalVisits.update(visitId, {
    ...input,
    ...cdssUpdates,
    sync_status: "pending_update",
    updated_at: Date.now(),
  }).catch(() => {})

  const mapping = visitId.startsWith("temp-") ? await db.idMappings.get(visitId).catch(() => null) : null
  const targetId = mapping?.canonical_id || visitId

  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "prenatal_visit",
      action: "UPDATE",
      endpoint: `/prenatal-visit/update/${encodeURIComponent(targetId)}`,
      method: "PUT",
      payload: { ...input, ...cdssUpdates },
      temp_id: targetId,
    })
    return { message: "Prenatal visit updated offline", offline: true }
  }
  try {
    return await apiRequest<{ message?: string; result?: MaternalPrenatalVisit }>(
      `/prenatal-visit/update/${encodeURIComponent(targetId)}`,
      {
        method: "PUT",
        token,
        body: JSON.stringify(input),
      }
    )
  } catch (error) {
    if (isNetworkFailure(error)) {
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "prenatal_visit",
        action: "UPDATE",
        endpoint: `/prenatal-visit/update/${encodeURIComponent(targetId)}`,
        method: "PUT",
        payload: { ...input, ...cdssUpdates },
        temp_id: targetId,
      })
      return { message: "Prenatal visit updated offline", offline: true }
    }
    throw error
  }
}

export const deletePrenatalVisit = async (token: string, visitId: string) => {
  await db.prenatalVisits.delete(visitId).catch(() => {})
  if (visitId.startsWith("temp-")) {
    const cancelled = await silangSyncEngine.cancelOfflineMutation(visitId)
    if (cancelled) {
      return { message: "Prenatal visit deleted offline", offline: true }
    }
  }
  const mapping = visitId.startsWith("temp-") ? await db.idMappings.get(visitId).catch(() => null) : null
  const targetId = mapping?.canonical_id || visitId

  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "prenatal_visit",
      action: "DELETE",
      endpoint: `/prenatal-visit/delete/${encodeURIComponent(targetId)}`,
      method: "DELETE",
      payload: {},
      temp_id: targetId,
    })
    return { message: "Prenatal visit deleted offline", offline: true }
  }
  try {
    return await apiRequest<{ message?: string }>(
      `/prenatal-visit/delete/${encodeURIComponent(targetId)}`,
      {
        method: "DELETE",
        token,
      }
    )
  } catch (error) {
    if (isNetworkFailure(error)) {
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "prenatal_visit",
        action: "DELETE",
        endpoint: `/prenatal-visit/delete/${encodeURIComponent(targetId)}`,
        method: "DELETE",
        payload: {},
        temp_id: targetId,
      })
      return { message: "Prenatal visit deleted offline", offline: true }
    }
    throw error
  }
}

export const registerMaternalSupplement = async (token: string, input: RegisterMaternalSupplementInput): Promise<RegisterMaternalSupplementResponse> => {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine
  if (isOffline) {
    const tempId = `temp-sup-${crypto.randomUUID()}`
    await db.prescriptions.put({
      id: tempId,
      prescription_id: tempId,
      mother_id: input.mother_id,
      pregnancy_id: input.pregnancy_id,
      medication_name: input.supplement_type,
      dosage: `${input.tablets_given_count} tablets`,
      frequency: "Daily",
      prescribed_date: input.date_given,
      sync_status: "pending_create",
      updated_at: Date.now(),
    })
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "prescription",
      action: "CREATE",
      endpoint: "/supplement/register",
      method: "POST",
      payload: input,
      temp_id: tempId,
    })
    return { message: "Supplement record saved offline", offline: true }
  }

  try {
    return await apiRequest<RegisterMaternalSupplementResponse>("/supplement/register", {
      method: "POST",
      token,
      body: JSON.stringify(input),
    })
  } catch (error: any) {
    if (error instanceof TypeError || !navigator.onLine) {
      const tempId = `temp-sup-${crypto.randomUUID()}`
      await db.prescriptions.put({
        id: tempId,
        prescription_id: tempId,
        mother_id: input.mother_id,
        pregnancy_id: input.pregnancy_id,
        medication_name: input.supplement_type,
        dosage: `${input.tablets_given_count} tablets`,
        frequency: "Daily",
        prescribed_date: input.date_given,
        sync_status: "pending_create",
        updated_at: Date.now(),
      })
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "prescription",
        action: "CREATE",
        endpoint: "/supplement/register",
        method: "POST",
        payload: input,
        temp_id: tempId,
      })
      return { message: "Supplement record saved offline", offline: true }
    }
    throw error
  }
}

export type RegisterLabScreeningInput = {
  mother_id?: string
  pregnancy_id: string
  visit_id?: string
  screening_type: string
  result?: string
  file_url?: string
  file_name?: string
  date_of_screening: string
  remarks?: string
}

export const uploadMaternalLabFile = async (token: string, file: File) => {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const blobId = `blob-${crypto.randomUUID()}`
    await db.blobs.put({
      id: blobId,
      data: file,
      filename: file.name,
      mime_type: file.type,
    })
    return { file_url: blobId, blob_id: blobId, file_name: file.name }
  }
  const body = new FormData()
  body.append("file", file)
  const res = await apiRequest<{ file_url: string }>("/lab-screening/upload", { method: "POST", token, body })
  if (res?.file_url) {
    await db.blobs.put({
      id: res.file_url,
      data: file,
      filename: file.name,
      mime_type: file.type,
    }).catch(() => {})
  }
  return res
}

export const registerMaternalLabScreening = async (token: string, input: RegisterLabScreeningInput) => {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine
  if (isOffline) {
    const tempId = `temp-lab-${crypto.randomUUID()}`
    const localLab: LocalLabScreening = {
      id: tempId,
      screening_id: tempId,
      mother_id: input.mother_id || "",
      pregnancy_id: input.pregnancy_id,
      screening_type: input.screening_type,
      date_of_screening: input.date_of_screening,
      result: input.result,
      remarks: input.remarks,
      file_url: input.file_url,
      file_name: input.file_name,
      temp_blob_id: input.file_url?.startsWith("blob-") ? input.file_url : undefined,
      sync_status: "pending_create",
      updated_at: Date.now(),
    }
    await db.labScreenings.put(localLab)
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "lab_screening",
      action: "CREATE",
      endpoint: "/lab-screening/register",
      method: "POST",
      payload: { ...input, mother_id: input.mother_id },
      temp_id: tempId,
      blob_ids: localLab.temp_blob_id ? [localLab.temp_blob_id] : undefined,
    })
    return { message: "Lab screening saved offline", result: localLab as any, offline: true }
  }

  try {
    return await apiRequest<{ message?: string; result?: MaternalLabRecord }>("/lab-screening/register", {
      method: "POST",
      token,
      body: JSON.stringify(input),
    })
  } catch (error: any) {
    if (error instanceof TypeError || !navigator.onLine) {
      const tempId = `temp-lab-${crypto.randomUUID()}`
      const localLab: LocalLabScreening = {
        id: tempId,
        screening_id: tempId,
        mother_id: input.mother_id || "",
        pregnancy_id: input.pregnancy_id,
        screening_type: input.screening_type,
        date_of_screening: input.date_of_screening,
        result: input.result,
        remarks: input.remarks,
        file_url: input.file_url,
        file_name: input.file_name,
        temp_blob_id: input.file_url?.startsWith("blob-") ? input.file_url : undefined,
        sync_status: "pending_create",
        updated_at: Date.now(),
      }
      await db.labScreenings.put(localLab)
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "lab_screening",
        action: "CREATE",
        endpoint: "/lab-screening/register",
        method: "POST",
        payload: { ...input, mother_id: input.mother_id },
        temp_id: tempId,
        blob_ids: localLab.temp_blob_id ? [localLab.temp_blob_id] : undefined,
      })
      return { message: "Lab screening saved offline", result: localLab as any, offline: true }
    }
    throw error
  }
}

export const deleteMaternalLabScreening = async (token: string, screeningId: string) => {
  await db.labScreenings.delete(screeningId).catch(() => {})
  if (screeningId.startsWith("temp-")) {
    const cancelled = await silangSyncEngine.cancelOfflineMutation(screeningId)
    if (cancelled) {
      return { message: "Lab screening deleted offline", offline: true }
    }
  }
  const mapping = screeningId.startsWith("temp-") ? await db.idMappings.get(screeningId).catch(() => null) : null
  const targetId = mapping?.canonical_id || screeningId

  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "lab_screening",
      action: "DELETE",
      endpoint: `/lab-screening/delete/${encodeURIComponent(targetId)}`,
      method: "DELETE",
      payload: {},
      temp_id: targetId,
    })
    return { message: "Lab screening deleted offline", offline: true }
  }
  return apiRequest<{ message?: string }>(`/lab-screening/delete/${encodeURIComponent(targetId)}`, { method: "DELETE", token })
}

export const cancelMaternalAppointment = async (token: string, appointmentId: string) => {
  await db.appointments.update(appointmentId, { status: "Cancelled", sync_status: "pending_update" }).catch(() => {})
  if (appointmentId.startsWith("temp-")) {
    const cancelled = await silangSyncEngine.cancelOfflineMutation(appointmentId)
    if (cancelled) {
      await db.appointments.delete(appointmentId).catch(() => {})
      return { message: "Appointment cancelled offline", offline: true }
    }
  }
  const mapping = appointmentId.startsWith("temp-") ? await db.idMappings.get(appointmentId).catch(() => null) : null
  const targetId = mapping?.canonical_id || appointmentId

  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "appointment",
      action: "UPDATE",
      endpoint: `/appointment/cancel/${encodeURIComponent(targetId)}`,
      method: "PUT",
      payload: {},
      temp_id: targetId,
    })
    return { message: "Appointment cancelled offline", offline: true }
  }
  return apiRequest<{ message?: string }>(`/appointment/cancel/${encodeURIComponent(targetId)}`, { method: "PUT", token, body: JSON.stringify({}) })
}

export type UpdateMaternalAppointmentInput = {
  appointment_date?: string
  appointment_time?: string
  appointment_type?: string
  status?: string
  reason?: string | null
  version?: number
}

export const updateMaternalAppointment = async (
  token: string,
  appointmentId: string,
  input: UpdateMaternalAppointmentInput
) => {
  await db.appointments
    .update(appointmentId, {
      ...(input.appointment_date ? { appointment_date: input.appointment_date } : {}),
      ...(input.appointment_time ? { appointment_time: input.appointment_time } : {}),
      ...(input.appointment_type ? { appointment_type: input.appointment_type } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
      sync_status: "pending_update",
    })
    .catch(() => {})

  const mapping = appointmentId.startsWith("temp-") ? await db.idMappings.get(appointmentId).catch(() => null) : null
  const targetId = mapping?.canonical_id || appointmentId

  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "appointment",
      action: "UPDATE",
      endpoint: `/appointment/update/${encodeURIComponent(targetId)}`,
      method: "PUT",
      payload: input,
      temp_id: targetId,
    })
    return { message: "Appointment updated offline", offline: true }
  }
  return apiRequest<{ message?: string; data?: MaternalAppointment }>(
    `/appointment/update/${encodeURIComponent(targetId)}`,
    {
      method: "PUT",
      token,
      body: JSON.stringify(input),
    }
  )
}

export const deleteMaternalAppointment = async (token: string, appointmentId: string) => {
  await db.appointments.delete(appointmentId).catch(() => {})
  if (appointmentId.startsWith("temp-")) {
    const cancelled = await silangSyncEngine.cancelOfflineMutation(appointmentId)
    if (cancelled) {
      return { message: "Appointment deleted offline", offline: true }
    }
  }
  const mapping = appointmentId.startsWith("temp-") ? await db.idMappings.get(appointmentId).catch(() => null) : null
  const targetId = mapping?.canonical_id || appointmentId

  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "appointment",
      action: "DELETE",
      endpoint: `/appointment/delete/${encodeURIComponent(targetId)}`,
      method: "DELETE",
      payload: {},
      temp_id: targetId,
    })
    return { message: "Appointment deleted offline", offline: true }
  }
  return apiRequest<{ message?: string }>(
    `/appointment/delete/${encodeURIComponent(targetId)}`,
    {
      method: "DELETE",
      token,
    }
  )
}

export type UpdateDeliveryOutcomeInput = {
  pregnancy_id?: string
  delivery_date?: string
  place_of_delivery?: string
  mode_of_delivery?: string
  birth_attendant?: string
  maternal_outcome?: string
  immediate_breastfeeding?: boolean
  duration_of_labor_hours?: number | null
  blood_loss_ml?: number | null
  delivery_complications?: string
  version?: number
  newborns?: Array<{
    sex: string
    birth_weight_kg: number
    status_at_birth: string
    apgar_score: number
  }>
}

export const updateDeliveryOutcome = async (token: string, deliveryId: string, input: UpdateDeliveryOutcomeInput) => {
  await db.deliveryOutcomes.update(deliveryId, { ...input, sync_status: "pending_update", updated_at: Date.now() }).catch(() => {})
  const mapping = deliveryId.startsWith("temp-") ? await db.idMappings.get(deliveryId).catch(() => null) : null
  const targetId = mapping?.canonical_id || deliveryId

  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "delivery_outcome",
      action: "UPDATE",
      endpoint: `/delivery-outcome/update/${encodeURIComponent(targetId)}`,
      method: "PUT",
      payload: input,
      temp_id: targetId,
    })
    return { message: "Delivery outcome updated offline", offline: true }
  }
  try {
    return await apiRequest<{ message?: string; data?: MaternalDelivery }>(`/delivery-outcome/update/${encodeURIComponent(targetId)}`, {
      method: "PUT",
      token,
      body: JSON.stringify(input),
    })
  } catch (error) {
    if (isNetworkFailure(error)) {
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "delivery_outcome",
        action: "UPDATE",
        endpoint: `/delivery-outcome/update/${encodeURIComponent(targetId)}`,
        method: "PUT",
        payload: input,
        temp_id: targetId,
      })
      return { message: "Delivery outcome updated offline", offline: true }
    }
    throw error
  }
}

export const deleteDeliveryOutcome = async (token: string, deliveryId: string) => {
  await db.deliveryOutcomes.delete(deliveryId).catch(() => {})
  if (deliveryId.startsWith("temp-")) {
    const cancelled = await silangSyncEngine.cancelOfflineMutation(deliveryId)
    if (cancelled) {
      return { message: "Delivery outcome deleted offline", offline: true }
    }
  }
  const mapping = deliveryId.startsWith("temp-") ? await db.idMappings.get(deliveryId).catch(() => null) : null
  const targetId = mapping?.canonical_id || deliveryId

  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "delivery_outcome",
      action: "DELETE",
      endpoint: `/delivery-outcome/delete/${encodeURIComponent(targetId)}`,
      method: "DELETE",
      payload: {},
      temp_id: targetId,
    })
    return { message: "Delivery outcome deleted offline", offline: true }
  }
  try {
    return await apiRequest<{ message?: string }>(`/delivery-outcome/delete/${encodeURIComponent(targetId)}`, {
      method: "DELETE",
      token,
    })
  } catch (error) {
    if (isNetworkFailure(error)) {
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "delivery_outcome",
        action: "DELETE",
        endpoint: `/delivery-outcome/delete/${encodeURIComponent(targetId)}`,
        method: "DELETE",
        payload: {},
        temp_id: targetId,
      })
      return { message: "Delivery outcome deleted offline", offline: true }
    }
    throw error
  }
}

export type UpdatePregnancyInput = {
  gravida?: number
  parity?: number
  lmp_date?: string
  edd_date?: string
  pregnancy_status?: string
  age_group?: string
  height_cm?: number | null
  bmi_1st_trimester?: number | null
  previous_delivery_history?: string
  co_morbidities?: string
  prev_caesarean?: boolean
  consecutive_miscarriages?: boolean
  stillbirth_history?: boolean
  pph_history?: boolean
  has_tb?: boolean
  has_heart_disease?: boolean
  has_diabetes?: boolean
  has_asthma?: boolean
  has_goiter?: boolean
  deworming_given?: boolean
  deworming_date?: string | null
  completed_8anc?: boolean
  version?: number
}

export const updatePregnancy = async (token: string, pregnancyId: string, input: UpdatePregnancyInput) => {
  await db.pregnancies.update(pregnancyId, { ...input, sync_status: "pending_update", updated_at: Date.now() }).catch(() => {})
  const mapping = pregnancyId.startsWith("temp-") ? await db.idMappings.get(pregnancyId).catch(() => null) : null
  const targetId = mapping?.canonical_id || pregnancyId

  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "pregnancy",
      action: "UPDATE",
      endpoint: `/pregnancy/update/${encodeURIComponent(targetId)}`,
      method: "PUT",
      payload: input,
      temp_id: targetId,
    })
    return { message: "Pregnancy updated offline", offline: true }
  }
  try {
    return await apiRequest<{ message?: string; pregnancy?: MaternalPregnancy }>(`/pregnancy/update/${encodeURIComponent(targetId)}`, {
      method: "PUT",
      token,
      body: JSON.stringify(input),
    })
  } catch (error) {
    if (isNetworkFailure(error)) {
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "pregnancy",
        action: "UPDATE",
        endpoint: `/pregnancy/update/${encodeURIComponent(targetId)}`,
        method: "PUT",
        payload: input,
        temp_id: targetId,
      })
      return { message: "Pregnancy updated offline", offline: true }
    }
    throw error
  }
}

export const deletePregnancy = async (token: string, pregnancyId: string) => {
  await db.pregnancies.delete(pregnancyId).catch(() => {})
  if (pregnancyId.startsWith("temp-")) {
    const cancelled = await silangSyncEngine.cancelOfflineMutation(pregnancyId)
    if (cancelled) {
      return { message: "Pregnancy deleted offline", offline: true }
    }
  }
  const mapping = pregnancyId.startsWith("temp-") ? await db.idMappings.get(pregnancyId).catch(() => null) : null
  const targetId = mapping?.canonical_id || pregnancyId

  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "pregnancy",
      action: "DELETE",
      endpoint: `/pregnancy/delete/${encodeURIComponent(targetId)}`,
      method: "DELETE",
      payload: {},
      temp_id: targetId,
    })
    return { message: "Pregnancy deleted offline", offline: true }
  }
  try {
    return await apiRequest<{ message?: string }>(`/pregnancy/delete/${encodeURIComponent(targetId)}`, {
      method: "DELETE",
      token,
    })
  } catch (error) {
    if (isNetworkFailure(error)) {
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "pregnancy",
        action: "DELETE",
        endpoint: `/pregnancy/delete/${encodeURIComponent(targetId)}`,
        method: "DELETE",
        payload: {},
        temp_id: targetId,
      })
      return { message: "Pregnancy deleted offline", offline: true }
    }
    throw error
  }
}

export type UpdateMaternalSupplementInput = {
  supplement_id: string
  pregnancy_id?: string
  supplement_type?: string
  tablets_given_count?: number
  date_given?: string
  version?: number
}

export const updateMaternalSupplement = async (token: string, input: UpdateMaternalSupplementInput) => {
  await db.prescriptions.update(input.supplement_id, {
    medication_name: input.supplement_type,
    tablets_given_count: input.tablets_given_count,
    prescribed_date: input.date_given,
    sync_status: "pending_update",
    updated_at: Date.now(),
  }).catch(() => {})
  const mapping = input.supplement_id.startsWith("temp-") ? await db.idMappings.get(input.supplement_id).catch(() => null) : null
  const targetId = mapping?.canonical_id || input.supplement_id

  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "prescription",
      action: "UPDATE",
      endpoint: "/supplement/update",
      method: "PUT",
      payload: { ...input, supplement_id: targetId },
      temp_id: targetId,
    })
    return { message: "Supplement record updated offline", offline: true }
  }
  try {
    return await apiRequest<{ message?: string; supplement_record?: MaternalSupplement }>("/supplement/update", {
      method: "PUT",
      token,
      body: JSON.stringify({ ...input, supplement_id: targetId }),
    })
  } catch (error) {
    if (isNetworkFailure(error)) {
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "prescription",
        action: "UPDATE",
        endpoint: "/supplement/update",
        method: "PUT",
        payload: { ...input, supplement_id: targetId },
        temp_id: targetId,
      })
      return { message: "Supplement record updated offline", offline: true }
    }
    throw error
  }
}

export const deleteMaternalSupplement = async (token: string, supplementId: string) => {
  await db.prescriptions.delete(supplementId).catch(() => {})
  if (supplementId.startsWith("temp-")) {
    const cancelled = await silangSyncEngine.cancelOfflineMutation(supplementId)
    if (cancelled) {
      return { message: "Supplement record deleted offline", offline: true }
    }
  }
  const mapping = supplementId.startsWith("temp-") ? await db.idMappings.get(supplementId).catch(() => null) : null
  const targetId = mapping?.canonical_id || supplementId

  if (!navigator.onLine) {
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "prescription",
      action: "DELETE",
      endpoint: `/supplement/delete/${encodeURIComponent(targetId)}`,
      method: "DELETE",
      payload: {},
      temp_id: targetId,
    })
    return { message: "Supplement record deleted offline", offline: true }
  }
  try {
    return await apiRequest<{ message?: string }>(`/supplement/delete/${encodeURIComponent(targetId)}`, {
      method: "DELETE",
      token,
    })
  } catch (error) {
    if (isNetworkFailure(error)) {
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "prescription",
        action: "DELETE",
        endpoint: `/supplement/delete/${encodeURIComponent(targetId)}`,
        method: "DELETE",
        payload: {},
        temp_id: targetId,
      })
      return { message: "Supplement record deleted offline", offline: true }
    }
    throw error
  }
}


export type SelfMonitoringLog = {
  log_id: string
  mother_id: string
  pregnancy_id?: string | null
  recorded_date: string
  period: "morning" | "evening"
  bp_systolic: number
  bp_diastolic: number
  pulse_rate_bpm?: number | null
  weight_kg?: number | string | null
  temperature_celsius?: number | string | null
  fetal_movement_count?: number | null
  symptoms?: string | null
  notes?: string | null
  sync_status?: string | null
  created_at?: string | null
  updated_at?: string | null
}

export async function getMotherSelfMonitoringLogs(token: string, motherId: string): Promise<SelfMonitoringLog[]> {
  const resolveLocal = async (): Promise<SelfMonitoringLog[]> => {
    const cached = await db.selfMonitoringLogs.where("mother_id").equals(motherId).toArray().catch(() => [])
    return cached
      .map((item) => ({
        log_id: item.log_id,
        mother_id: item.mother_id,
        pregnancy_id: item.pregnancy_id ?? null,
        recorded_date: item.recorded_date,
        period: item.period,
        bp_systolic: item.bp_systolic,
        bp_diastolic: item.bp_diastolic,
        pulse_rate_bpm: item.pulse_rate_bpm ?? null,
        weight_kg: item.weight_kg ?? null,
        temperature_celsius: item.temperature_celsius ?? null,
        fetal_movement_count: item.fetal_movement_count ?? null,
        symptoms: item.symptoms ?? null,
        notes: item.notes ?? null,
        created_at: item.created_at ?? null,
      }))
      .sort((a, b) => new Date(b.recorded_date).getTime() - new Date(a.recorded_date).getTime())
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return resolveLocal()
  }

  try {
    const res = await apiRequest<{ data?: SelfMonitoringLog[] }>(`/self-monitoring/mother/${encodeURIComponent(motherId)}`, { token })
    const list = Array.isArray(res?.data) ? res.data : []
    if (list.length > 0) {
      await db.selfMonitoringLogs.bulkPut(
        list.map((item) => ({
          id: item.log_id,
          log_id: item.log_id,
          mother_id: item.mother_id,
          pregnancy_id: item.pregnancy_id ?? null,
          recorded_date: item.recorded_date,
          period: item.period,
          bp_systolic: item.bp_systolic,
          bp_diastolic: item.bp_diastolic,
          pulse_rate_bpm: item.pulse_rate_bpm ?? null,
          weight_kg: item.weight_kg ?? null,
          temperature_celsius: item.temperature_celsius ?? null,
          fetal_movement_count: item.fetal_movement_count ?? null,
          symptoms: item.symptoms ?? null,
          notes: item.notes ?? null,
          created_at: item.created_at ?? null,
          updated_at: Date.now(),
        }))
      ).catch(() => {})
    }
    return list
  } catch {
    return resolveLocal()
  }
}
