import { apiRequest } from "@/lib/api"
import { db, type LocalMessage } from "@/lib/db/silangDatabase"
import { silangSyncEngine } from "@/lib/sync/silangSyncEngine"
import { getActiveFacilityId } from "@/features/auth/auth-session"

function matchesMotherFacility(m: { facility_id?: string | null; assigned_facility_id?: string | null; facility?: { facility_id?: string | null } | null; user?: { facility_id?: string | null } | null }, facilityId: string | null): boolean {
  if (!facilityId) return true
  return m.facility_id === facilityId || m.assigned_facility_id === facilityId || m.facility?.facility_id === facilityId || m.user?.facility_id === facilityId
}

function getCurrentSessionUserId(): string | null {
  if (typeof window === "undefined") return null
  for (const storage of [window.localStorage, window.sessionStorage]) {
    const saved = storage.getItem("silang.auth.session")
    if (!saved) continue
    try {
      const parsed = JSON.parse(saved)
      if (parsed?.user?.user_id) return parsed.user.user_id
    } catch {}
  }
  return null
}

async function getFacilityUserIds(): Promise<Set<string> | null> {
  const facilityId = getActiveFacilityId()
  if (!facilityId) return null
  const [rawMothers, staff] = await Promise.all([
    db.mothers.toArray().catch(() => []),
    db.staff.where("facility_id").equals(facilityId).toArray().catch(() => []),
  ])
  const ids = new Set<string>()
  const currentUserId = getCurrentSessionUserId()
  if (currentUserId) ids.add(currentUserId)
  for (const m of rawMothers) {
    if (!matchesMotherFacility(m as any, facilityId)) continue
    if (m.mother_id) ids.add(m.mother_id)
    if (m.user_id) ids.add(m.user_id)
    if (m.user?.user_id) ids.add(m.user.user_id)
  }
  for (const s of staff) {
    if (s.user_id) ids.add(s.user_id)
  }
  return ids
}

export type MessageUser = {
  user_id: string
  first_name?: string | null
  last_name?: string | null
  role?: string | null
  profile_url?: string | null
  facility_id?: string | null
}

export type MessageRecord = {
  message_id: string
  sender_id: string
  receiver_id: string
  message_type?: string | null
  message_content?: string | null
  message_date?: string | null
  is_read?: boolean
  sender?: MessageUser | null
  receiver?: MessageUser | null
}

export type MessageMother = {
  mother_id: string
  user?: MessageUser | null
}

export type MessageListResponse = {
  data?: MessageRecord[]
  contact?: MessageUser | null
  hasFacility?: boolean
}

const blobObjectUrlCache = new Map<string, string>()

async function resolveMessageAttachmentContent(content?: string | null): Promise<string> {
  if (!content || !content.startsWith("blob-")) return content || ""
  const cached = blobObjectUrlCache.get(content)
  if (cached) return cached
  const localBlob = await db.blobs.get(content).catch(() => null)
  if (!localBlob?.data) return content
  const objectUrl = URL.createObjectURL(localBlob.data)
  blobObjectUrlCache.set(content, objectUrl)
  return objectUrl
}

async function mapLocalMessages(list: LocalMessage[]): Promise<MessageRecord[]> {
  return Promise.all(
    list.map(async (m) => ({
      message_id: m.message_id,
      sender_id: m.sender_id,
      receiver_id: m.receiver_id,
      message_type: m.message_type,
      message_content: await resolveMessageAttachmentContent(m.message_content),
      message_date: m.message_date,
      is_read: m.is_read,
    }))
  )
}

export async function getMessages(token: string): Promise<MessageListResponse> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const [rawLocal, allowedIds] = await Promise.all([
      db.messages.toArray().catch(() => []),
      getFacilityUserIds(),
    ])
    const local = allowedIds
      ? rawLocal.filter((m) => m.sync_status === "pending_create" || allowedIds.has(m.sender_id) || allowedIds.has(m.receiver_id))
      : rawLocal
    return {
      data: await mapLocalMessages(local),
    }
  }

  try {
    const res = await apiRequest<MessageListResponse>("/message/getAll", { token })
    if (Array.isArray(res.data)) {
      for (const m of res.data) {
        await db.messages.put({
          id: m.message_id,
          message_id: m.message_id,
          sender_id: m.sender_id,
          receiver_id: m.receiver_id,
          message_type: m.message_type || "text",
          message_content: m.message_content || "",
          message_date: m.message_date || new Date().toISOString(),
          is_read: m.is_read ?? false,
          sync_status: "synced",
          updated_at: Date.now(),
        }).catch(() => {})
      }
    }
    const pending = await db.messages.where("sync_status").anyOf("pending_create").toArray().catch(() => [])
    const onlineIds = new Set((res.data || []).map((m) => m.message_id))
    const uniquePending = await mapLocalMessages(pending.filter((m) => !onlineIds.has(m.message_id)))
    return { ...res, data: [...(res.data || []), ...uniquePending] }
  } catch (error) {
    const [rawLocal, allowedIds] = await Promise.all([
      db.messages.toArray().catch(() => []),
      getFacilityUserIds(),
    ])
    const local = allowedIds
      ? rawLocal.filter((m) => m.sync_status === "pending_create" || allowedIds.has(m.sender_id) || allowedIds.has(m.receiver_id))
      : rawLocal
    if (local.length > 0 || (typeof navigator !== "undefined" && !navigator.onLine)) {
      return {
        data: await mapLocalMessages(local),
      }
    }
    throw error
  }
}

export async function getMessageMothers(token: string): Promise<{ result?: MessageMother[] }> {
  const facilityId = getActiveFacilityId()
  const matchesFacility = (m: { facility_id?: string | null; assigned_facility_id?: string | null; facility?: { facility_id?: string | null } | null }) =>
    !facilityId || m.facility_id === facilityId || m.assigned_facility_id === facilityId || m.facility?.facility_id === facilityId
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const rawMothers = await db.mothers.toArray().catch(() => [])
    const localMothers = rawMothers.filter((m) => matchesFacility(m as any))
    const mapped: MessageMother[] = localMothers.map((m) => ({
      mother_id: m.mother_id,
      user: m.user || {
        user_id: m.user_id,
        first_name: m.first_name,
        last_name: m.last_name,
        profile_url: m.profile_url,
      },
    }))
    return { result: mapped }
  }

  try {
    const res = await apiRequest<{ result?: MessageMother[] }>("/mother/active", { token })
    if (Array.isArray(res.result)) {
      for (const m of res.result) {
        if (!m.mother_id || !m.user?.user_id) continue
        await db.mothers.put({
          id: m.mother_id,
          mother_id: m.mother_id,
          user_id: m.user.user_id,
          facility_id: facilityId ?? undefined,
          first_name: m.user.first_name || "",
          last_name: m.user.last_name || "",
          profile_url: m.user.profile_url ?? null,
          user: m.user,
          sync_status: "synced",
          updated_at: Date.now(),
        } as any).catch(() => {})
      }
    }
    return res
  } catch (error) {
    const rawMothers = await db.mothers.toArray().catch(() => [])
    const localMothers = rawMothers.filter((m) => matchesFacility(m as any))
    if (localMothers.length > 0) {
      const mapped: MessageMother[] = localMothers.map((m) => ({
        mother_id: m.mother_id,
        user: m.user || {
          user_id: m.user_id,
          first_name: m.first_name,
          last_name: m.last_name,
          profile_url: m.profile_url,
        },
      }))
      return { result: mapped }
    }
    throw error
  }
}

export async function createMessage(
  token: string,
  input: { receiver_id: string; message_content: string; message_type?: string }
): Promise<{ data?: MessageRecord; message?: string; offline?: boolean }> {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine

  if (isOffline) {
    const tempId = `temp-msg-${crypto.randomUUID()}`
    const sessionStr = window.localStorage.getItem("silang.auth.session")
    let currentUserId = "offline-user"
    if (sessionStr) {
      try {
        const parsed = JSON.parse(sessionStr)
        if (parsed.user?.user_id) currentUserId = parsed.user.user_id
      } catch {}
    }
    const localMsg: LocalMessage = {
      id: tempId,
      message_id: tempId,
      sender_id: currentUserId,
      receiver_id: input.receiver_id,
      message_type: input.message_type || "text",
      message_content: input.message_content,
      message_date: new Date().toISOString(),
      is_read: false,
      sync_status: "pending_create",
      updated_at: Date.now(),
    }
    await db.messages.put(localMsg)
    await silangSyncEngine.enqueue({
      client_mutation_id: crypto.randomUUID(),
      entity_type: "message",
      action: "CREATE",
      endpoint: "/message/create",
      method: "POST",
      payload: { message_type: "text", ...input },
      temp_id: tempId,
      blob_ids: input.message_content.startsWith("blob-") ? [input.message_content] : undefined,
    })
    return {
      message: "Message sent offline",
      data: {
        ...localMsg,
        message_content: await resolveMessageAttachmentContent(localMsg.message_content),
      } as any,
      offline: true,
    }
  }

  try {
    const res = await apiRequest<{ data?: MessageRecord; message?: string }>(
      "/message/create",
      {
        method: "POST",
        token,
        body: JSON.stringify({ message_type: "text", ...input }),
      }
    )
    if (res.data) {
      await db.messages.put({
        id: res.data.message_id,
        message_id: res.data.message_id,
        sender_id: res.data.sender_id,
        receiver_id: res.data.receiver_id,
        message_type: res.data.message_type || "text",
        message_content: res.data.message_content || "",
        message_date: res.data.message_date || new Date().toISOString(),
        is_read: res.data.is_read ?? false,
        sync_status: "synced",
        updated_at: Date.now(),
      }).catch(() => {})
    }
    return res
  } catch (error: any) {
    if (error instanceof TypeError || !navigator.onLine) {
      const tempId = `temp-msg-${crypto.randomUUID()}`
      const sessionStr = window.localStorage.getItem("silang.auth.session")
      let currentUserId = "offline-user"
      if (sessionStr) {
        try {
          const parsed = JSON.parse(sessionStr)
          if (parsed.user?.user_id) currentUserId = parsed.user.user_id
        } catch {}
      }
      const localMsg: LocalMessage = {
        id: tempId,
        message_id: tempId,
        sender_id: currentUserId,
        receiver_id: input.receiver_id,
        message_type: input.message_type || "text",
        message_content: input.message_content,
        message_date: new Date().toISOString(),
        is_read: false,
        sync_status: "pending_create",
        updated_at: Date.now(),
      }
      await db.messages.put(localMsg)
      await silangSyncEngine.enqueue({
        client_mutation_id: crypto.randomUUID(),
        entity_type: "message",
        action: "CREATE",
        endpoint: "/message/create",
        method: "POST",
        payload: { message_type: "text", ...input },
        temp_id: tempId,
        blob_ids: input.message_content.startsWith("blob-") ? [input.message_content] : undefined,
      })
      return {
        message: "Message sent offline",
        data: {
          ...localMsg,
          message_content: await resolveMessageAttachmentContent(localMsg.message_content),
        } as any,
        offline: true,
      }
    }
    throw error
  }
}

export function markMessagesRead(
  token: string,
  input: { sender_id?: string; receiver_id?: string } = {}
) {
  return apiRequest<{ message?: string; data?: { count?: number } }>(
    "/message/markAllAsRead",
    {
      method: "PUT",
      token,
      body: JSON.stringify(input),
    }
  )
}

async function storeOfflineMessageBlob(file: File) {
  const blobId = `blob-${crypto.randomUUID()}`
  await db.blobs.put({
    id: blobId,
    data: file,
    filename: file.name,
    mime_type: file.type,
  })
  return {
    fileUrl: blobId,
    file_url: blobId,
    fileName: file.name,
    fileType: file.type.startsWith("image/") ? "image" : "file",
  }
}

export async function uploadMessageAttachment(token: string, file: File) {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return storeOfflineMessageBlob(file)
  }
  const body = new FormData()
  body.append("file", file)
  try {
    return await apiRequest<{
      fileUrl?: string
      file_url?: string
      fileName?: string
      fileType?: string
      fileSize?: string
    }>("/message/upload", { method: "POST", token, body })
  } catch (error) {
    if (error instanceof TypeError || !navigator.onLine) {
      return storeOfflineMessageBlob(file)
    }
    throw error
  }
}
