import { ShieldCheck, Stethoscope, UserCog, UserRound } from "lucide-react"

export function formatFacilityRoleLabel(role?: string | null, facilityType?: string | null): string {
  const normalizedRole = (role ?? "").trim().toLowerCase()
  if (normalizedRole === "systemadmin" || normalizedRole === "superadmin") {
    return "Super Admin"
  }

  const normalizedType = (facilityType ?? "").trim().toLowerCase()
  const prefix = normalizedType.includes("bhs") || normalizedType.includes("barangay") || normalizedType.includes("station")
    ? "BHS"
    : normalizedType.includes("rhu") || normalizedType.includes("rural") || normalizedType.includes("unit") || normalizedType.includes("health")
      ? "RHU"
      : normalizedType
        ? facilityType!.trim()
        : ""

  let roleTitle = "Staff"
  if (normalizedRole === "admin") roleTitle = "Admin"
  else if (normalizedRole === "midwife") roleTitle = "Midwife"
  else if (normalizedRole === "nurse") roleTitle = "Nurse"
  else if (normalizedRole === "doctor") roleTitle = "Doctor"
  else if (normalizedRole === "healthworker" || normalizedRole === "bhw") roleTitle = "Health Worker"
  else if (role?.trim()) roleTitle = role.trim()

  return prefix ? `${prefix} ${roleTitle}` : roleTitle
}

export function RoleContextBadge({
  role,
  facilityType,
  compact = false,
  className = "",
}: {
  role?: string | null
  facilityType?: string | null
  compact?: boolean
  className?: string
}) {
  const label = formatFacilityRoleLabel(role, facilityType)
  const normalizedRole = (role ?? "").trim().toLowerCase()
  const isSuper = normalizedRole === "systemadmin" || normalizedRole === "superadmin"
  const isAdmin = normalizedRole === "admin"
  const isClinician = ["midwife", "nurse", "doctor", "healthworker", "bhw"].includes(normalizedRole)

  const Icon = isSuper ? ShieldCheck : isAdmin ? UserCog : isClinician ? Stethoscope : UserRound
  const colorClasses = isSuper
    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300"
    : isAdmin
      ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300"
      : "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-300"

  return (
    <span
      title={`Current access role: ${label}`}
      aria-label={`Role: ${label}`}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border font-medium whitespace-nowrap ${compact ? "h-6 px-2 text-[11px]" : "h-7 px-2.5 text-xs"} ${colorClasses} ${className}`}
    >
      <Icon className={compact ? "size-3 shrink-0" : "size-3.5 shrink-0"} aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}
