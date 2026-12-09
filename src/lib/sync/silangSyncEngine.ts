import { db, type OfflineQueueItem, type SyncConflict } from "../db/silangDatabase"
import { apiRequest, ApiError } from "../api"
import { isAutoSyncOnReconnectEnabled } from "@/features/dashboard/offline-maternal-sync"

export interface SyncEngineStatus {
  isOnline: boolean
  isSyncing: boolean
  pendingCount: number
  conflictCount: number
  lastSyncedAt: number | null
  error: string | null
}

type SyncStatusListener = (status: SyncEngineStatus) => void

const LAST_SYNCED_KEY = "silang.sync.last-synced-at"

export class SilangSyncEngine {
  private isSyncing = false
  private listeners: Set<SyncStatusListener> = new Set()
  private lastSyncedAt: number | null = null
  private lastError: string | null = null
  private isOnlineState: boolean = typeof navigator !== "undefined" ? navigator.onLine : true
  private tempIdMap: Map<string, string> = new Map()
  private tempUserIdMap: Map<string, string> = new Map()
  private autoSyncTimer: ReturnType<typeof setTimeout> | null = null

  constructor() {
    if (typeof window !== "undefined") {
      const stored = window.localStorage.getItem(LAST_SYNCED_KEY)
      if (stored) this.lastSyncedAt = Number(stored)

      void this.rehydrateMappings()

      window.addEventListener("online", () => {
        this.setNetworkOnline(true)
        this.triggerAutoSync(500)
      })
      window.addEventListener("offline", () => {
        this.setNetworkOnline(false)
      })
      window.addEventListener("focus", () => {
        if (typeof navigator !== "undefined" && navigator.onLine) {
          this.triggerAutoSync(500)
        }
      })
      setInterval(() => {
        if (typeof navigator !== "undefined" && navigator.onLine && !this.isSyncing) {
          void db.offlineQueue.where("status").anyOf("pending", "error").count().then((count) => {
            if (count > 0) this.triggerAutoSync(500)
          }).catch(() => {})
        }
      }, 25000)
      setTimeout(() => {
        if (typeof navigator !== "undefined" && navigator.onLine) {
          this.triggerAutoSync(1500)
        }
      }, 1500)
    }
  }

  public getStoredToken(): string | null {
    if (typeof window === "undefined") return null
    for (const storage of [window.sessionStorage, window.localStorage]) {
      try {
        const raw = storage.getItem("silang.auth.session") || storage.getItem("silang.auth.offline-session")
        if (raw) {
          const parsed = JSON.parse(raw) as { token?: string }
          if (parsed?.token) return parsed.token
        }
      } catch {}
    }
    return null
  }

  public triggerAutoSync(delayMs = 1000) {
    if (typeof navigator === "undefined" || !navigator.onLine || this.isSyncing) return
    if (!isAutoSyncOnReconnectEnabled()) return
    const token = this.getStoredToken()
    if (!token) return

    if (this.autoSyncTimer) clearTimeout(this.autoSyncTimer)
    this.autoSyncTimer = setTimeout(() => {
      this.autoSyncTimer = null
      void this.processQueue(token)
    }, delayMs)
  }

  private async rehydrateMappings() {
    try {
      const stored = await db.idMappings.toArray().catch(() => [])
      for (const m of stored) {
        if (m.temp_id && m.canonical_id) {
          this.tempIdMap.set(m.temp_id, m.canonical_id)
        }
        if (m.temp_id && m.canonical_user_id) {
          this.tempUserIdMap.set(m.temp_id, m.canonical_user_id)
        }
      }
      const mothers = await db.mothers.toArray().catch(() => [])
      for (const m of mothers) {
        if (m.id && m.mother_id && m.id !== m.mother_id && m.id.startsWith("temp-") && !m.mother_id.startsWith("temp-")) {
          this.tempIdMap.set(m.id, m.mother_id)
        }
        if (m.id && m.user_id && m.id.startsWith("temp-") && !m.user_id.startsWith("temp-")) {
          this.tempUserIdMap.set(m.id, m.user_id)
        }
      }
      const pregs = await db.pregnancies.toArray().catch(() => [])
      for (const p of pregs) {
        if (p.id && p.pregnancy_id && p.id !== p.pregnancy_id && p.id.startsWith("temp-") && !p.pregnancy_id.startsWith("temp-")) {
          this.tempIdMap.set(p.id, p.pregnancy_id)
        }
      }
      const facs = await db.facilities.toArray().catch(() => [])
      for (const f of facs) {
        if (f.id && f.facility_id && f.id !== f.facility_id && f.id.startsWith("temp-") && !f.facility_id.startsWith("temp-")) {
          this.tempIdMap.set(f.id, f.facility_id)
        }
      }
    } catch {
      return
    }
  }

  public setNetworkOnline(online: boolean) {
    this.isOnlineState = online
    this.notify()
    if (online) {
      this.triggerAutoSync(500)
    }
  }

  public subscribe(listener: SyncStatusListener) {
    this.listeners.add(listener)
    void this.notify()
    return () => {
      this.listeners.delete(listener)
    }
  }

  public async notify() {
    const pendingCount = await db.offlineQueue.where("status").anyOf("pending", "processing").count().catch(() => 0)
    const conflictCount = await db.conflicts.where("status").equals("unresolved").count().catch(() => 0)
    const status = {
      isOnline: this.isOnlineState,
      isSyncing: this.isSyncing,
      pendingCount,
      conflictCount,
      lastSyncedAt: this.lastSyncedAt,
      error: this.lastError,
    }
    for (const listener of this.listeners) {
      try {
        listener(status)
      } catch {
        continue
      }
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("silang:outbox-updated"))
    }
  }

  public isItemBlocked(item: OfflineQueueItem, queue: OfflineQueueItem[]): boolean {
    return this.isParentPendingInQueue(item, queue)
  }

  private isParentPendingInQueue(item: OfflineQueueItem, queue: OfflineQueueItem[]): boolean {
    if (!item.payload || typeof item.payload !== "object") return false
    const payload = item.payload as Record<string, unknown>
    const currentIndex = queue.findIndex((q) => q.id === item.id)
    if (currentIndex <= 0) return false

    const checkIds: string[] = []
    for (const key of ["mother_id", "motherId", "pregnancy_id", "pregnancyId", "user_id", "receiver_id", "facility_id", "facilityId", "target_facility_id", "targetFacilityId"]) {
      const val = payload[key]
      if (typeof val === "string" && val.startsWith("temp-")) {
        if (!this.tempIdMap.has(val) && !this.tempUserIdMap.has(val)) {
          checkIds.push(val)
        }
      }
    }
    if (checkIds.length === 0) return false

    for (let i = 0; i < currentIndex; i++) {
      const prev = queue[i]
      if (prev.status === "pending" || prev.status === "processing" || prev.status === "error") {
        if (prev.temp_id && checkIds.includes(prev.temp_id)) {
          return true
        }
        if (
          prev.entity_type === "mother" &&
          prev.action === "CREATE" &&
          prev.temp_id?.startsWith("temp-m-") &&
          checkIds.some((id) => id === `temp-u-${prev.temp_id!.slice("temp-m-".length)}`)
        ) {
          return true
        }
      }
    }
    return false
  }

  public async discardQueueItem(id: number) {
    await db.offlineQueue.delete(id).catch(() => {})
    await this.notify()
  }

  public async clearFailedQueueItems() {
    const failed = await db.offlineQueue.where("status").equals("error").toArray().catch(() => [])
    for (const item of failed) {
      if (item.id) {
        await db.offlineQueue.delete(item.id).catch(() => {})
      }
    }
    const all = await db.offlineQueue.toArray().catch(() => [])
    for (const item of all) {
      if (item.last_error && item.id) {
        await db.offlineQueue.delete(item.id).catch(() => {})
      }
    }
    await this.notify()
  }

  public resolveEndpoint(endpoint: string): string {
    let resolved = endpoint
    for (const [tempId, canonicalId] of this.tempIdMap.entries()) {
      if (!tempId || !canonicalId) continue
      const encTemp = encodeURIComponent(tempId)
      const encCanon = encodeURIComponent(canonicalId)
      if (resolved.includes(encTemp)) {
        resolved = resolved.split(encTemp).join(encCanon)
      }
      if (resolved.includes(tempId)) {
        resolved = resolved.split(tempId).join(canonicalId)
      }
    }
    return resolved
  }

  public getCanonicalId(tempId: string): string | undefined {
    return this.tempIdMap.get(tempId) || this.tempUserIdMap.get(tempId)
  }

  public async resolveId(id: string): Promise<string> {
    if (!id || !id.startsWith("temp-")) return id
    const cached = this.getCanonicalId(id)
    if (cached) return cached
    const mapping = await db.idMappings.get(id).catch(() => null)
    if (mapping?.canonical_id) {
      this.tempIdMap.set(id, mapping.canonical_id)
      return mapping.canonical_id
    }
    if (mapping?.canonical_user_id) {
      this.tempUserIdMap.set(id, mapping.canonical_user_id)
      return mapping.canonical_user_id
    }
    return id
  }

  public async cancelOfflineMutation(tempId: string): Promise<boolean> {
    if (!tempId) return false
    const mapping = await db.idMappings.get(tempId).catch(() => null)
    if (mapping?.canonical_id) {
      return false
    }
    const allQueue = await db.offlineQueue.toArray().catch(() => [])
    for (const item of allQueue) {
      if (!item.id) continue
      const payloadValues = item.payload && typeof item.payload === "object" ? Object.values(item.payload) : []
      const matchesTemp =
        item.temp_id === tempId ||
        item.endpoint.includes(tempId) ||
        item.endpoint.includes(encodeURIComponent(tempId)) ||
        payloadValues.includes(tempId)
      if (matchesTemp) {
        await db.offlineQueue.delete(item.id).catch(() => {})
      }
    }
    await this.notify()
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("silang:outbox-updated"))
    }
    return true
  }

  public async enqueue(item: Omit<OfflineQueueItem, "id" | "created_at" | "retry_count" | "status">) {
    const queueItem: OfflineQueueItem = {
      ...item,
      created_at: Date.now(),
      retry_count: 0,
      status: "pending",
    }
    const id = await db.offlineQueue.add(queueItem)
    await this.notify()
    if (typeof navigator !== "undefined" && navigator.onLine) {
      this.triggerAutoSync(1000)
    }
    return id
  }

  private async resolvePayloadReferences(payload: unknown, entityType?: string): Promise<Record<string, unknown>> {
    if (!payload || typeof payload !== "object") return {}
    const clone = { ...(payload as Record<string, unknown>) }

    for (const key of ["mother_id", "motherId"] as const) {
      const val = clone[key]
      if (typeof val === "string") {
        if (this.tempIdMap.has(val)) {
          clone[key] = this.tempIdMap.get(val)!
        } else {
          const mapping = await db.idMappings.get(val).catch(() => null)
          if (mapping?.canonical_id) {
            this.tempIdMap.set(val, mapping.canonical_id)
            clone[key] = mapping.canonical_id
          } else if (val.startsWith("temp-")) {
            const localM = await db.mothers.get(val).catch(() => null)
            if (localM && localM.mother_id && !localM.mother_id.startsWith("temp-")) {
              this.tempIdMap.set(val, localM.mother_id)
              clone[key] = localM.mother_id
            }
          }
        }
      }
    }

    for (const key of ["pregnancy_id", "pregnancyId"] as const) {
      const val = clone[key]
      if (typeof val === "string") {
        if (this.tempIdMap.has(val)) {
          clone[key] = this.tempIdMap.get(val)!
        } else {
          const mapping = await db.idMappings.get(val).catch(() => null)
          if (mapping?.canonical_id) {
            this.tempIdMap.set(val, mapping.canonical_id)
            clone[key] = mapping.canonical_id
          } else if (val.startsWith("temp-")) {
            const localP = await db.pregnancies.get(val).catch(() => null)
            if (localP && localP.pregnancy_id && !localP.pregnancy_id.startsWith("temp-")) {
              this.tempIdMap.set(val, localP.pregnancy_id)
              clone[key] = localP.pregnancy_id
            }
            if (localP?.mother_id && !clone.mother_id && !clone.motherId) {
              const mappedMother = this.tempIdMap.get(localP.mother_id) || localP.mother_id
              clone.mother_id = mappedMother
            }
          }
        }
      }
    }

    if (typeof clone.user_id === "string") {
      const val = clone.user_id
      if (this.tempUserIdMap.has(val)) {
        clone.user_id = this.tempUserIdMap.get(val)!
      } else if (this.tempIdMap.has(val)) {
        clone.user_id = this.tempIdMap.get(val)!
      } else {
        const mapping = await db.idMappings.get(val).catch(() => null)
        if (mapping?.canonical_user_id) {
          this.tempUserIdMap.set(val, mapping.canonical_user_id)
          clone.user_id = mapping.canonical_user_id
        } else if (mapping?.canonical_id) {
          clone.user_id = mapping.canonical_id
        }
      }
    }

    if (typeof clone.receiver_id === "string" && clone.receiver_id.startsWith("temp-")) {
      const val = clone.receiver_id
      if (this.tempUserIdMap.has(val)) {
        clone.receiver_id = this.tempUserIdMap.get(val)!
      } else {
        const mapping = await db.idMappings.get(val).catch(() => null)
        if (mapping?.canonical_user_id) {
          this.tempUserIdMap.set(val, mapping.canonical_user_id)
          clone.receiver_id = mapping.canonical_user_id
        } else {
          const motherLookupId = val.startsWith("temp-u-") ? `temp-m-${val.slice("temp-u-".length)}` : val
          const motherMapping = await db.idMappings.get(motherLookupId).catch(() => null)
          if (motherMapping?.canonical_user_id) {
            this.tempUserIdMap.set(val, motherMapping.canonical_user_id)
            clone.receiver_id = motherMapping.canonical_user_id
          } else {
            const localM = await db.mothers.get(motherLookupId).catch(() => null)
            const resolvedUserId = localM?.user_id || localM?.user?.user_id
            if (resolvedUserId && !resolvedUserId.startsWith("temp-")) {
              this.tempUserIdMap.set(val, resolvedUserId)
              clone.receiver_id = resolvedUserId
            }
          }
        }
      }
    }

    if (!clone.user_id && clone.mother_id) {
      const motherIdStr = String(clone.mother_id)
      if (this.tempUserIdMap.has(motherIdStr)) {
        clone.user_id = this.tempUserIdMap.get(motherIdStr)!
      } else {
        const localM = await db.mothers.get(motherIdStr).catch(() => null)
        if (localM?.user_id) {
          clone.user_id = localM.user_id
        } else if (localM?.user?.user_id) {
          clone.user_id = localM.user.user_id
        }
      }
    }

    const entityIdKeys = [
      ["appointment_id", "appointmentId"],
      ["delivery_id", "deliveryId"],
      ["supplement_id", "supplementId"],
      ["screening_id", "screeningId"],
      ["visit_id", "visitId"],
      ["facility_id", "facilityId"],
      ["target_facility_id", "targetFacilityId"],
    ] as const

    for (const [snakeKey, camelKey] of entityIdKeys) {
      for (const key of [snakeKey, camelKey] as const) {
        const val = clone[key]
        if (typeof val === "string") {
          if (this.tempIdMap.has(val)) {
            clone[key] = this.tempIdMap.get(val)!
          } else {
            const mapping = await db.idMappings.get(val).catch(() => null)
            if (mapping?.canonical_id) {
              this.tempIdMap.set(val, mapping.canonical_id)
              clone[key] = mapping.canonical_id
            }
          }
        }
      }
    }

    if (typeof clone.patient_id === "string" && this.tempIdMap.has(clone.patient_id)) {
      clone.patient_id = this.tempIdMap.get(clone.patient_id)
    }
    if (typeof clone.staff_id === "string" && this.tempIdMap.has(clone.staff_id)) {
      clone.staff_id = this.tempIdMap.get(clone.staff_id)
    }
    if (typeof clone.health_worker_id === "string" && this.tempIdMap.has(clone.health_worker_id)) {
      clone.health_worker_id = this.tempIdMap.get(clone.health_worker_id)
    }

    if (["delivery_outcome", "lab_screening", "prenatal_visit", "referral", "prescription"].includes(entityType ?? "")) {
      if (!clone.mother_id && !clone.motherId && typeof clone.pregnancy_id === "string") {
        const localP = await db.pregnancies.get(clone.pregnancy_id).catch(() => null)
        if (localP?.mother_id) {
          clone.mother_id = this.tempIdMap.get(localP.mother_id) || localP.mother_id
        }
      }
    }

    return clone
  }

  private async uploadBlobsIfAny(blobIds?: string[], token?: string, entityType?: string): Promise<Record<string, string>> {
    if (!blobIds || !blobIds.length || !token) return {}
    const uploadedUrls: Record<string, string> = {}
    const uploadEndpoint = entityType === "message" ? "/message/upload" : "/lab-screening/upload"
    for (const blobId of blobIds) {
      const localBlob = await db.blobs.get(blobId)
      if (localBlob) {
        const formData = new FormData()
        formData.append("file", localBlob.data, localBlob.filename)
        const response = await apiRequest<{ file_url?: string; fileUrl?: string }>(uploadEndpoint, {
          method: "POST",
          token,
          body: formData,
        })
        const resolvedUrl = response?.fileUrl ?? response?.file_url
        if (resolvedUrl) {
          uploadedUrls[blobId] = resolvedUrl
        }
      }
    }
    return uploadedUrls
  }

  private async recordMapping(tempId: string, canonicalId: string, entityType: string, canonicalUserId?: string) {
    this.tempIdMap.set(tempId, canonicalId)
    if (canonicalUserId) {
      this.tempUserIdMap.set(tempId, canonicalUserId)
    }
    await db.idMappings.put({
      temp_id: tempId,
      canonical_id: canonicalId,
      canonical_user_id: canonicalUserId,
      entity_type: entityType,
      created_at: Date.now(),
    }).catch(() => {})

    const remainingQueue = await db.offlineQueue.toArray().catch(() => [])
    for (const item of remainingQueue) {
      if (!item.id) continue
      let needsUpdate = false
      let updatedEndpoint = item.endpoint
      let updatedTempId = item.temp_id

      if (updatedEndpoint.includes(tempId) || updatedEndpoint.includes(encodeURIComponent(tempId))) {
        updatedEndpoint = this.resolveEndpoint(updatedEndpoint)
        needsUpdate = true
      }
      if (updatedTempId === tempId) {
        updatedTempId = canonicalId
        needsUpdate = true
      }

      if (needsUpdate) {
        await db.offlineQueue.update(item.id, {
          endpoint: updatedEndpoint,
          temp_id: updatedTempId,
        }).catch(() => {})
      }
    }
  }

  public async processQueue(token: string): Promise<{ synced: number; conflicts: number; errors: number }> {
    if (this.isSyncing || !navigator.onLine) {
      return { synced: 0, conflicts: 0, errors: 0 }
    }

    this.isSyncing = true
    this.lastError = null
    await this.notify()
    await this.rehydrateMappings()

    let synced = 0
    let conflicts = 0
    let errors = 0

    try {
      const orderWeights: Record<string, number> = {
        facility: 0,
        closed_date: 0,
        mother: 1,
        pregnancy: 2,
        prenatal_visit: 3,
        appointment: 4,
        prescription: 5,
        lab_screening: 6,
        referral: 7,
        delivery_outcome: 8,
        message: 9,
        staff: 10,
        profile: 11,
        user_profile: 11,
      }

      const allItems = await db.offlineQueue
        .where("status")
        .anyOf("pending", "error")
        .toArray()

      allItems.sort((a, b) => {
        const weightA = orderWeights[a.entity_type] ?? 99
        const weightB = orderWeights[b.entity_type] ?? 99
        if (weightA !== weightB) return weightA - weightB
        return a.created_at - b.created_at
      })

      for (const item of allItems) {
        if (!navigator.onLine) break
        if (!item.id) continue

        if (this.isParentPendingInQueue(item, allItems)) {
          continue
        }

        const tempTarget = (item.temp_id?.startsWith("temp-") ? item.temp_id : null) || item.endpoint.match(/temp-[a-zA-Z0-9-]+/)?.[0] || null

        if (tempTarget && !this.tempIdMap.has(tempTarget)) {
          const mapping = await db.idMappings.get(tempTarget).catch(() => null)
          if (mapping?.canonical_id) {
            this.tempIdMap.set(tempTarget, mapping.canonical_id)
            if (mapping.canonical_user_id) {
              this.tempUserIdMap.set(tempTarget, mapping.canonical_user_id)
            }
          }
        }

        if (item.action !== "CREATE" && tempTarget && !this.tempIdMap.has(tempTarget)) {
          const hasPendingCreate = allItems.some(
            (prev) => prev.temp_id === tempTarget && prev.action === "CREATE"
          )
          if (hasPendingCreate) {
            continue
          }
          await db.offlineQueue.delete(item.id).catch(() => {})
          synced++
          continue
        }

        await db.offlineQueue.update(item.id, { status: "processing" })

        try {
          const resolvedPayload = await this.resolvePayloadReferences(item.payload, item.entity_type)
          const resolvedEndpoint = this.resolveEndpoint(item.endpoint)

          if (item.blob_ids && item.blob_ids.length > 0) {
            const uploadedUrls = await this.uploadBlobsIfAny(item.blob_ids, token, item.entity_type)
            for (const [blobId, url] of Object.entries(uploadedUrls)) {
              if (resolvedPayload.file_url === blobId) resolvedPayload.file_url = url
              if (resolvedPayload.profile_url === blobId) resolvedPayload.profile_url = url
              if (resolvedPayload.photo_url === blobId) resolvedPayload.photo_url = url
              if (resolvedPayload.facility_profile_url === blobId) resolvedPayload.facility_profile_url = url
              if (resolvedPayload.message_content === blobId) resolvedPayload.message_content = url
            }
          }

          let response: Record<string, unknown> | null = null

          if (item.method === "POST" && item.action !== "UPDATE") {
            response = await apiRequest<Record<string, unknown>>(resolvedEndpoint, {
              method: "POST",
              token,
              body: JSON.stringify(resolvedPayload),
            })
          } else if (item.method === "PUT" || item.method === "PATCH" || item.action === "UPDATE") {
            try {
              response = await apiRequest<Record<string, unknown>>(resolvedEndpoint, {
                method: item.method ?? "PUT",
                token,
                body: JSON.stringify(resolvedPayload),
              })
            } catch (updateError: any) {
              if (updateError instanceof ApiError && updateError.status === 404) {
                response = { success: false, ignored: true, message: "Resource not found on server" }
              } else if (updateError?.message && updateError.message.toLowerCase().includes("not found")) {
                response = { success: false, ignored: true, message: "Resource not found on server" }
              } else {
                throw updateError
              }
            }
          } else if (item.method === "DELETE") {
            try {
              response = await apiRequest<Record<string, unknown>>(resolvedEndpoint, {
                method: "DELETE",
                token,
              })
            } catch (delError: any) {
              if (delError instanceof ApiError && delError.status === 404) {
                response = { success: true, message: "Resource already deleted on server" }
              } else if (delError?.message && delError.message.toLowerCase().includes("not found")) {
                response = { success: true, message: "Resource already deleted on server" }
              } else {
                throw delError
              }
            }
          }

          const resAny = response as any

          if (item.entity_type === "mother" && item.action === "CREATE") {
            const resMother = (resAny?.result?.mother ?? resAny?.mother ?? resAny?.user?.mother ?? resAny?.result ?? resAny?.data) as Record<string, any> | undefined
            const serverMotherId = (resMother?.mother_id || resMother?.id) as string | undefined
            const serverUserId = (resAny?.result?.user?.user_id || resAny?.user?.user_id || resMother?.user_id) as string | undefined

            if (serverMotherId && item.temp_id) {
              await this.recordMapping(item.temp_id, serverMotherId, "mother", serverUserId)
              const localMother = await db.mothers.get(item.temp_id)
              const prevTempUserId = (localMother?.user_id?.startsWith("temp-") ? localMother.user_id : null)
                || (localMother?.user?.user_id?.startsWith("temp-") ? localMother.user.user_id : null)
                || (item.temp_id.startsWith("temp-m-") ? `temp-u-${item.temp_id.slice("temp-m-".length)}` : null)
              if (serverUserId && prevTempUserId) {
                await this.recordMapping(prevTempUserId, serverUserId, "user", serverUserId)
              }
              if (localMother) {
                await db.mothers.delete(item.temp_id)
                await db.mothers.put({
                  ...localMother,
                  id: serverMotherId,
                  mother_id: serverMotherId,
                  user_id: serverUserId ?? localMother.user_id,
                  user: localMother.user
                    ? { ...localMother.user, ...(serverUserId ? { user_id: serverUserId } : {}) }
                    : localMother.user,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }

              if (serverUserId) {
                const candidateTempUserIds = [item.temp_id, prevTempUserId].filter((v): v is string => Boolean(v))
                for (const oldUserId of candidateTempUserIds) {
                  const recvMsgs = await db.messages.where("receiver_id").equals(oldUserId).toArray().catch(() => [])
                  for (const msg of recvMsgs) {
                    await db.messages.update(msg.id, { receiver_id: serverUserId }).catch(() => {})
                  }
                  const sendMsgs = await db.messages.where("sender_id").equals(oldUserId).toArray().catch(() => [])
                  for (const msg of sendMsgs) {
                    await db.messages.update(msg.id, { sender_id: serverUserId }).catch(() => {})
                  }
                }
              }

              const pregs = await db.pregnancies.where("mother_id").equals(item.temp_id).toArray()
              for (const p of pregs) {
                await db.pregnancies.update(p.id, { mother_id: serverMotherId })
              }
              const appts = await db.appointments.where("mother_id").equals(item.temp_id).toArray()
              for (const a of appts) {
                await db.appointments.update(a.id, { mother_id: serverMotherId, user_id: serverUserId ?? a.user_id })
              }
              const visits = await db.prenatalVisits.where("mother_id").equals(item.temp_id).toArray()
              for (const v of visits) {
                await db.prenatalVisits.update(v.id, { mother_id: serverMotherId })
              }
              const refs = await db.referrals.where("mother_id").equals(item.temp_id).toArray()
              for (const r of refs) {
                await db.referrals.update(r.id, { mother_id: serverMotherId })
              }
              const labs = await db.labScreenings.where("mother_id").equals(item.temp_id).toArray()
              for (const l of labs) {
                await db.labScreenings.update(l.id, { mother_id: serverMotherId })
              }
              const delivs = await db.deliveryOutcomes.where("mother_id").equals(item.temp_id).toArray()
              for (const d of delivs) {
                await db.deliveryOutcomes.update(d.id, { mother_id: serverMotherId })
              }
              if (typeof window !== "undefined") {
                window.dispatchEvent(new Event("silang:maternal-records-updated"))
              }
            }
          } else if (item.entity_type === "pregnancy" && item.action === "CREATE") {
            const resPreg = (resAny?.pregnancy ?? resAny?.result?.pregnancy ?? resAny?.result ?? resAny?.data) as Record<string, any> | undefined
            const serverPregId = (resPreg?.pregnancy_id || resPreg?.id) as string | undefined

            if (serverPregId && item.temp_id) {
              await this.recordMapping(item.temp_id, serverPregId, "pregnancy")
              const localPreg = await db.pregnancies.get(item.temp_id)
              if (localPreg) {
                await db.pregnancies.delete(item.temp_id)
                await db.pregnancies.put({
                  ...localPreg,
                  id: serverPregId,
                  pregnancy_id: serverPregId,
                  mother_id: this.tempIdMap.get(localPreg.mother_id) || localPreg.mother_id,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }

              const visits = await db.prenatalVisits.where("pregnancy_id").equals(item.temp_id).toArray()
              for (const v of visits) {
                await db.prenatalVisits.update(v.id, { pregnancy_id: serverPregId })
              }
              const prex = await db.prescriptions.where("pregnancy_id").equals(item.temp_id).toArray()
              for (const pr of prex) {
                await db.prescriptions.update(pr.id, { pregnancy_id: serverPregId })
              }
              const labs = await db.labScreenings.where("pregnancy_id").equals(item.temp_id).toArray()
              for (const l of labs) {
                await db.labScreenings.update(l.id, { pregnancy_id: serverPregId })
              }
              const refs = await db.referrals.where("pregnancy_id").equals(item.temp_id).toArray()
              for (const r of refs) {
                await db.referrals.update(r.id, { pregnancy_id: serverPregId })
              }
              const delivs = await db.deliveryOutcomes.where("pregnancy_id").equals(item.temp_id).toArray()
              for (const d of delivs) {
                await db.deliveryOutcomes.update(d.id, { pregnancy_id: serverPregId })
              }
              if (typeof window !== "undefined") {
                window.dispatchEvent(new Event("silang:maternal-records-updated"))
              }
            }
          } else if (item.entity_type === "prenatal_visit" && item.action === "CREATE") {
            const resVisit = (resAny?.prenatalVisit ?? resAny?.result?.prenatalVisit ?? resAny?.result ?? resAny?.data) as Record<string, any> | undefined
            const serverVisitId = (resVisit?.visit_id || resVisit?.id) as string | undefined
            const serverPregId = (resVisit?.pregnancy_id as string) || (resolvedPayload.pregnancy_id as string) || undefined
            const serverRisk = (resVisit?.risk_level_assessed as string) || (resolvedPayload.risk_level_assessed as string) || undefined
            const serverTews = (resVisit?.tews_score as number | undefined) ?? (resAny?.cdssAssessment?.tews_score as number | undefined)
            if (serverVisitId && item.temp_id) {
              await this.recordMapping(item.temp_id, serverVisitId, "prenatal_visit")
              const localVisit = await db.prenatalVisits.get(item.temp_id)
              const resolvedMotherId =
                (resolvedPayload.mother_id as string) ||
                (localVisit?.mother_id ? this.tempIdMap.get(localVisit.mother_id) || localVisit.mother_id : undefined) ||
                (serverPregId ? (await db.pregnancies.get(serverPregId).catch(() => null))?.mother_id : undefined) ||
                ""
              if (localVisit) {
                await db.prenatalVisits.delete(item.temp_id)
                await db.prenatalVisits.put({
                  ...localVisit,
                  ...(resVisit || {}),
                  id: serverVisitId,
                  visit_id: serverVisitId,
                  pregnancy_id: serverPregId || (this.tempIdMap.get(localVisit.pregnancy_id) || localVisit.pregnancy_id),
                  mother_id: resolvedMotherId,
                  risk_level_assessed: serverRisk || localVisit.risk_level_assessed,
                  tews_score: serverTews ?? localVisit.tews_score,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              } else if (resVisit) {
                await db.prenatalVisits.put({
                  ...resVisit,
                  id: serverVisitId,
                  visit_id: serverVisitId,
                  pregnancy_id: serverPregId || "",
                  mother_id: resolvedMotherId,
                  risk_level_assessed: serverRisk,
                  tews_score: serverTews,
                  sync_status: "synced",
                  updated_at: Date.now(),
                } as any)
              }
              if (serverRisk) {
                const targetPregId = serverPregId || (localVisit?.pregnancy_id ? this.tempIdMap.get(localVisit.pregnancy_id) || localVisit.pregnancy_id : undefined)
                if (targetPregId) {
                  await db.pregnancies.update(targetPregId, { risk_level: serverRisk, updated_at: Date.now() }).catch(() => {})
                }
                if (resolvedMotherId) {
                  await db.mothers.update(resolvedMotherId, { risk_level: serverRisk, updated_at: Date.now() }).catch(() => {})
                }
              }
              if (typeof window !== "undefined") {
                window.dispatchEvent(new Event("silang:maternal-records-updated"))
              }
            }
          } else if (item.entity_type === "prenatal_visit" && item.action === "UPDATE") {
            const resVisit = (resAny?.prenatalVisit ?? resAny?.result ?? resAny?.data) as Record<string, any> | undefined
            const rawId = String(resVisit?.visit_id || item.temp_id || resolvedEndpoint.split("/").pop() || "")
            const visitId = this.tempIdMap.get(rawId) || rawId
            const serverRisk = (resVisit?.risk_level_assessed as string) || (resAny?.risk_level as string) || (resolvedPayload.risk_level_assessed as string) || (resolvedPayload.risk_level as string) || undefined
            const serverTews = (resVisit?.tews_score as number | undefined) ?? (resAny?.cdssAssessment?.tews_score as number | undefined)
            const localVisit = visitId ? await db.prenatalVisits.get(visitId).catch(() => null) : null
            if (localVisit) {
              await db.prenatalVisits.update(localVisit.id, {
                ...localVisit,
                ...(resVisit || {}),
                id: localVisit.id,
                visit_id: localVisit.visit_id,
                risk_level_assessed: serverRisk || localVisit.risk_level_assessed,
                tews_score: serverTews ?? localVisit.tews_score,
                sync_status: "synced",
                updated_at: Date.now(),
              }).catch(() => {})
            }
            if (serverRisk) {
              const targetPregId = (resVisit?.pregnancy_id as string) || (resolvedPayload.pregnancy_id as string) || localVisit?.pregnancy_id
              const targetMotherId = (resolvedPayload.mother_id as string) || localVisit?.mother_id
              if (targetPregId) {
                await db.pregnancies.update(targetPregId, { risk_level: serverRisk, updated_at: Date.now() }).catch(() => {})
              }
              if (targetMotherId) {
                await db.mothers.update(targetMotherId, { risk_level: serverRisk, updated_at: Date.now() }).catch(() => {})
              }
            }
            if (typeof window !== "undefined") {
              window.dispatchEvent(new Event("silang:maternal-records-updated"))
            }
          } else if (item.entity_type === "delivery_outcome" && item.action === "CREATE") {
            const resDel = (response?.data ?? response?.result ?? response?.delivery ?? response) as Record<string, unknown> | undefined
            const serverDelId = (resDel?.delivery_id || resDel?.id) as string | undefined
            const serverPregId = (resDel?.pregnancy_id) as string | undefined
            if (serverDelId && item.temp_id) {
              await this.recordMapping(item.temp_id, serverDelId, "delivery_outcome")
              const localDel = await db.deliveryOutcomes.get(item.temp_id)
              if (localDel) {
                await db.deliveryOutcomes.delete(item.temp_id)
                await db.deliveryOutcomes.put({
                  ...localDel,
                  id: serverDelId,
                  delivery_id: serverDelId,
                  pregnancy_id: serverPregId || (resolvedPayload.pregnancy_id as string) || localDel.pregnancy_id,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }
            }
          } else if (item.entity_type === "lab_screening" && item.action === "CREATE") {
            const resLab = (resAny?.data ?? resAny?.result ?? resAny?.screening ?? resAny) as Record<string, any> | undefined
            const serverLabId = (resLab?.screening_id || resLab?.id) as string | undefined
            const serverPregId = (resLab?.pregnancy_id) as string | undefined
            const finalFileUrl = (resLab?.file_url as string) || (resolvedPayload.file_url as string)
            if (serverLabId && item.temp_id) {
              await this.recordMapping(item.temp_id, serverLabId, "lab_screening")
              const localLab = await db.labScreenings.get(item.temp_id)
              if (localLab) {
                await db.labScreenings.delete(item.temp_id)
                await db.labScreenings.put({
                  ...localLab,
                  id: serverLabId,
                  screening_id: serverLabId,
                  pregnancy_id: serverPregId || (resolvedPayload.pregnancy_id as string) || localLab.pregnancy_id,
                  file_url: finalFileUrl || localLab.file_url,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }
            }
            if (item.blob_ids && item.blob_ids.length > 0) {
              for (const blobId of item.blob_ids) {
                const existing = await db.blobs.get(blobId).catch(() => null)
                if (existing && finalFileUrl) {
                  await db.blobs.put({ ...existing, id: finalFileUrl }).catch(() => {})
                }
                await db.blobs.delete(blobId).catch(() => {})
              }
            }
          } else if (item.entity_type === "referral" && item.action === "CREATE") {
            const resRef = (response?.data ?? response?.result ?? response?.referral) as Record<string, unknown> | undefined
            const serverRefId = (resRef?.referral_id || resRef?.id) as string | undefined
            if (serverRefId && item.temp_id) {
              await this.recordMapping(item.temp_id, serverRefId, "referral")
              const localRef = await db.referrals.get(item.temp_id)
              if (localRef) {
                await db.referrals.delete(item.temp_id)
                await db.referrals.put({
                  ...localRef,
                  id: serverRefId,
                  referral_id: serverRefId,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }
            }
          } else if (item.entity_type === "prescription" && item.action === "CREATE") {
            const resSup = (resAny?.data ?? resAny?.result ?? resAny?.supplement_record ?? resAny?.supplement ?? resAny) as Record<string, any> | undefined
            const serverSupId = (resSup?.supplement_id || resSup?.id) as string | undefined
            if (serverSupId && item.temp_id) {
              await this.recordMapping(item.temp_id, serverSupId, "prescription")
              const localSup = await db.prescriptions.get(item.temp_id)
              if (localSup) {
                await db.prescriptions.delete(item.temp_id)
                await db.prescriptions.put({
                  ...localSup,
                  id: serverSupId,
                  prescription_id: serverSupId,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }
            }
          } else if (item.entity_type === "message" && item.action === "CREATE") {
            const resMsg = (resAny?.data ?? resAny?.result ?? resAny) as Record<string, any> | undefined
            const serverMsgId = (resMsg?.message_id || resMsg?.id) as string | undefined
            const finalContent = (resMsg?.message_content as string) || (resolvedPayload.message_content as string)
            if (serverMsgId && item.temp_id) {
              await this.recordMapping(item.temp_id, serverMsgId, "message")
              const localMsg = await db.messages.get(item.temp_id)
              if (localMsg) {
                await db.messages.delete(item.temp_id)
                await db.messages.put({
                  ...localMsg,
                  id: serverMsgId,
                  message_id: serverMsgId,
                  message_content: finalContent || localMsg.message_content,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }
              window.dispatchEvent(
                new CustomEvent("silang:message-synced", {
                  detail: {
                    tempId: item.temp_id,
                    messageId: serverMsgId,
                    receiverId: (resMsg?.receiver_id as string) || (resolvedPayload.receiver_id as string),
                    messageContent: finalContent || localMsg?.message_content,
                    messageDate: resMsg?.message_date as string | undefined,
                  },
                })
              )
            }
          } else if (item.entity_type === "appointment" && item.action === "CREATE") {
            const resAppt = (response?.data ?? response?.result ?? response?.appointment) as Record<string, unknown> | undefined
            const serverApptId = (resAppt?.appointment_id || resAppt?.id) as string | undefined
            if (serverApptId && item.temp_id) {
              await this.recordMapping(item.temp_id, serverApptId, "appointment")
              const localAppt = await db.appointments.get(item.temp_id)
              if (localAppt) {
                await db.appointments.delete(item.temp_id)
                await db.appointments.put({
                  ...localAppt,
                  ...(resAppt || {}),
                  id: serverApptId,
                  appointment_id: serverApptId,
                  mother_id: localAppt.mother_id,
                  facility_id: (resAppt?.facility_id as string) ?? localAppt.facility_id,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }
              if (typeof window !== "undefined") {
                window.dispatchEvent(new Event("silang:appointments-updated"))
              }
            }
          } else if (item.entity_type === "closed_date") {
            const facilityId = String((resolvedPayload.facility_id as string) || "").trim()
            if (item.action === "CREATE" && facilityId && typeof window !== "undefined") {
              const resClosed = (resAny?.data ?? resAny) as Record<string, any> | undefined
              const serverId = (resClosed?.id || resClosed?.schedule_id) as string | undefined
              const dateVal = String(resClosed?.date || resolvedPayload.date || "")
              if (serverId && item.temp_id) {
                await this.recordMapping(item.temp_id, serverId, "closed_date")
              }
              if (serverId && dateVal) {
                const storageKey = `silang.closed_dates.${facilityId}`
                try {
                  const raw = window.localStorage.getItem(storageKey)
                  if (raw) {
                    const parsed = JSON.parse(raw)
                    if (Array.isArray(parsed)) {
                      const updated = parsed.map((entry: any) =>
                        entry.id === item.temp_id || entry.date === dateVal
                          ? { ...entry, id: serverId }
                          : entry
                      )
                      window.localStorage.setItem(storageKey, JSON.stringify(updated))
                    }
                  }
                } catch {}
              }
            }
            if (typeof window !== "undefined") {
              window.dispatchEvent(new Event("silang:closed-dates-updated"))
            }
          } else if (item.entity_type === "appointment" && item.action === "UPDATE") {
            const rawId = String(item.temp_id || resolvedEndpoint.split("/").pop() || "")
            const apptId = this.tempIdMap.get(rawId) || rawId
            if (apptId) {
              const localAppt = await db.appointments.get(apptId)
              if (localAppt) {
                await db.appointments.update(localAppt.id, {
                  ...localAppt,
                  ...resolvedPayload,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }
            }
          } else if (item.entity_type === "delivery_outcome" && item.action === "UPDATE") {
            const rawId = String(item.temp_id || resolvedEndpoint.split("/").pop() || "")
            const delId = this.tempIdMap.get(rawId) || rawId
            if (delId) {
              const localDel = await db.deliveryOutcomes.get(delId)
              if (localDel) {
                await db.deliveryOutcomes.update(localDel.id, {
                  ...localDel,
                  ...resolvedPayload,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }
            }
          } else if (item.entity_type === "prescription" && item.action === "UPDATE") {
            const rawId = String(resolvedPayload.supplement_id || item.temp_id || "")
            const supId = this.tempIdMap.get(rawId) || rawId
            if (supId) {
              const localSup = await db.prescriptions.get(supId)
              if (localSup) {
                await db.prescriptions.update(localSup.id, {
                  ...localSup,
                  ...resolvedPayload,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }
            }
          } else if (item.entity_type === "staff" && item.action === "CREATE") {
            const resStaff = (response?.user ?? response?.result ?? response?.data) as Record<string, unknown> | undefined
            const serverStaffId = (resStaff?.user_id || resStaff?.id) as string | undefined
            if (serverStaffId && item.temp_id) {
              await this.recordMapping(item.temp_id, serverStaffId, "staff")
              const localStaff = await db.staff.get(item.temp_id)
              if (localStaff) {
                await db.staff.delete(item.temp_id)
                await db.staff.put({
                  ...localStaff,
                  id: serverStaffId,
                  user_id: serverStaffId,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }
            }
          } else if (item.entity_type === "staff" && item.action === "UPDATE") {
            const rawId = String(resolvedPayload.user_id || item.temp_id || resolvedEndpoint.split("/")[2] || "")
            const staffId = this.tempIdMap.get(rawId) || rawId
            if (staffId) {
              const localStaff = await db.staff.get(staffId) || await db.staff.where("user_id").equals(staffId).first()
              if (localStaff) {
                const resStaff = (response?.user ?? response?.result) as Record<string, any> | undefined
                const nextProfileUrl = (resStaff?.profile_url as string) || (resolvedPayload.profile_url as string) || (resolvedPayload.photo_url as string) || localStaff.profile_url
                await db.staff.update(localStaff.id, {
                  ...localStaff,
                  ...resolvedPayload,
                  profile_url: nextProfileUrl,
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }
            }
            if (item.blob_ids && item.blob_ids.length > 0) {
              for (const blobId of item.blob_ids) {
                await db.blobs.delete(blobId).catch(() => {})
              }
            }
            window.dispatchEvent(new CustomEvent("silang:staff-updated", { detail: { staffId, payload: resolvedPayload } }))
          } else if (item.entity_type === "mother" && item.action === "UPDATE") {
            const rawId = String(resolvedPayload.mother_id || item.temp_id || item.endpoint.split("/").pop() || "")
            const motherId = this.tempIdMap.get(rawId) || rawId
            if (motherId) {
              const localMother = await db.mothers.get(motherId)
              if (localMother) {
                const nextProfileUrl = (resolvedPayload.profile_url as string) || (resolvedPayload.photo_url as string) || localMother.profile_url
                await db.mothers.update(motherId, {
                  ...localMother,
                  ...resolvedPayload,
                  profile_url: nextProfileUrl,
                  user: { ...(localMother.user || {}), ...(nextProfileUrl ? { profile_url: nextProfileUrl } : {}) },
                  sync_status: "synced",
                  updated_at: Date.now(),
                })
              }
            }
          } else if (item.entity_type === "facility") {
            if (item.action === "CREATE") {
              const resFac = (response?.result ?? response?.facility ?? response?.data) as Record<string, any> | undefined
              const serverFacilityId = (resFac?.facility_id || resFac?.id) as string | undefined
              if (serverFacilityId && item.temp_id) {
                await this.recordMapping(item.temp_id, serverFacilityId, "facility")
                const localFac = await db.facilities.get(item.temp_id)
                if (localFac) {
                  await db.facilities.delete(item.temp_id)
                  await db.facilities.put({
                    ...localFac,
                    id: serverFacilityId,
                    facility_id: serverFacilityId,
                    sync_status: "synced",
                    updated_at: Date.now(),
                  })
                }
                const pendingStaff = await db.staff.where("facility_id").equals(item.temp_id).toArray().catch(() => [])
                for (const st of pendingStaff) {
                  await db.staff.update(st.id, { facility_id: serverFacilityId, updated_at: Date.now() }).catch(() => {})
                }
                const pendingMothers = await db.mothers.where("facility_id").equals(item.temp_id).toArray().catch(() => [])
                for (const m of pendingMothers) {
                  await db.mothers.update(m.id, { facility_id: serverFacilityId, updated_at: Date.now() }).catch(() => {})
                }
              }
            } else {
              const rawFacId = String(resolvedPayload.facility_id || item.temp_id || "")
              const facId = this.tempIdMap.get(rawFacId) || rawFacId
              if (facId) {
                const existing = await db.facilities.get(facId)
                if (existing) {
                  await db.facilities.update(facId, {
                    ...existing,
                    ...resolvedPayload,
                    sync_status: "synced",
                    updated_at: Date.now(),
                  })
                }
              }
            }
            if (item.action === "REASSIGN_STAFF") {
              const staffId = String(resolvedPayload.user_id || "")
              const targetFacId = String(resolvedPayload.target_facility_id || "")
              if (staffId && targetFacId) {
                const existingStaff = await db.staff.get(staffId)
                if (existingStaff) {
                  await db.staff.update(staffId, {
                    ...existingStaff,
                    facility_id: targetFacId,
                    sync_status: "synced",
                    updated_at: Date.now(),
                  })
                }
              }
            } else if (item.action === "REASSIGN_MOTHER") {
              const motherId = String(resolvedPayload.mother_id || "")
              const targetFacId = String(resolvedPayload.target_facility_id || "")
              if (motherId && targetFacId) {
                const existingMother = await db.mothers.get(motherId)
                if (existingMother) {
                  await db.mothers.update(motherId, {
                    ...existingMother,
                    facility_id: targetFacId,
                    sync_status: "synced",
                    updated_at: Date.now(),
                  })
                }
                const localAppts = await db.appointments.where("mother_id").equals(motherId).toArray().catch(() => [])
                for (const appt of localAppts) {
                  const statusLower = (appt.status || "").toLowerCase()
                  if (
                    appt.facility_id !== targetFacId &&
                    ["scheduled", "confirmed", "pending", "active"].includes(statusLower)
                  ) {
                    await db.appointments.update(appt.id, {
                      status: "cancelled",
                      sync_status: "synced",
                      updated_at: Date.now(),
                    }).catch(() => {})
                  }
                }
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new Event("silang:appointments-updated"))
                  window.dispatchEvent(new Event("silang:maternal-records-updated"))
                }
              }
            }
            const resFac = (resAny?.result ?? resAny?.facility ?? resAny?.data) as Record<string, any> | undefined
            const finalLogo = (resolvedPayload.facility_profile_url as string) || resFac?.facility_profile_url
            if (finalLogo) {
              const cachedFacilityStr = localStorage.getItem("silang.facility.profile")
              if (cachedFacilityStr) {
                try {
                  const fac = JSON.parse(cachedFacilityStr)
                  fac.facility_profile_url = finalLogo
                  localStorage.setItem("silang.facility.profile", JSON.stringify(fac))
                } catch {}
              }
              const sessionStr = localStorage.getItem("silang.auth.session")
              if (sessionStr) {
                try {
                  const s = JSON.parse(sessionStr)
                  if (s.facility) s.facility.facility_profile_url = finalLogo
                  localStorage.setItem("silang.auth.session", JSON.stringify(s))
                } catch {}
              }
            }
            window.dispatchEvent(new CustomEvent("silang:facility-updated", {
              detail: { ...(resFac || {}), ...(resolvedPayload || {}), ...(finalLogo ? { facility_profile_url: finalLogo } : {}) }
            }))
          }

          if (item.blob_ids && item.blob_ids.length > 0) {
            for (const blobId of item.blob_ids) {
              await db.blobs.delete(blobId).catch(() => {})
            }
          }

          await db.offlineQueue.delete(item.id)
          synced++
        } catch (error: unknown) {
          if (error instanceof ApiError && error.status === 409) {
            conflicts++
            const conflictRecord: SyncConflict = {
              conflict_id: crypto.randomUUID(),
              entity_type: item.entity_type,
              entity_id: item.temp_id || item.endpoint,
              endpoint: item.endpoint,
              method: item.method,
              server_record: {},
              client_payload: (item.payload && typeof item.payload === "object" ? item.payload : {}) as Record<string, unknown>,
              conflicting_fields: [],
              status: "unresolved",
              detected_at: Date.now(),
              last_error: error.message,
            }
            await db.conflicts.add(conflictRecord)
            await db.offlineQueue.update(item.id, {
              status: "conflict",
              last_error: error.message,
            })
          } else {
            errors++
            const isOfflineFail = error instanceof TypeError || !navigator.onLine
            const message = error instanceof Error ? error.message : "Failed to sync"
            await db.offlineQueue.update(item.id, {
              status: isOfflineFail ? "pending" : "error",
              retry_count: item.retry_count + 1,
              last_error: message,
            })
            if (isOfflineFail) break
          }
        }
      }

      if (synced > 0) {
        this.lastSyncedAt = Date.now()
        window.localStorage.setItem(LAST_SYNCED_KEY, String(this.lastSyncedAt))
      }
    } catch (err: unknown) {
      this.lastError = err instanceof Error ? err.message : "Sync queue error"
    } finally {
      this.isSyncing = false
      await this.notify()
    }

    return { synced, conflicts, errors }
  }
}

export const silangSyncEngine = new SilangSyncEngine()
