import { StrictMode, useEffect } from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter, Routes, Route, useLocation, useNavigate, useParams, Navigate, type Location } from "react-router-dom"
import { registerSW } from "virtual:pwa-register"
import { requestPersistentStorage } from "@/lib/offline-prefetch"

registerSW({ immediate: true })
void requestPersistentStorage()

import "./index.css"
import { ThemeProvider } from "@/components/theme-provider"
import { AuthForm } from "@/features/auth/components/AuthForm"
import { ContactAdminPage } from "@/features/auth/components/ContactAdminPage"
import { ForgotPasswordPage } from "@/features/auth/components/ForgotPasswordPage"
import { RequireSuperAdminAuth, isUserSuperAdmin } from "@/features/auth/components/RequireSuperAdminAuth"
import { DashboardLayout } from "@/features/dashboard/components/DashboardLayout"
import { DashboardPage } from "@/features/dashboard/components/DashboardPage"
import { CalendarPage } from "@/features/calendar/components/CalendarPage"
import { TeamManagementPage } from "@/features/team/components/TeamManagementPage"
import { StaffProfilePage } from "@/features/team/components/StaffProfilePage"
import { NavigationPlaceholderPage } from "@/features/dashboard/components/NavigationPlaceholderPage"
import { MaternalRecordsPage } from "@/features/maternal-records/components/MaternalRecordsPage"
import { MaternalProfilePage } from "@/features/maternal-records/components/MaternalProfilePage"
import { ReferralsPage } from "@/features/referrals/components/ReferralsPage"
import { ReferralGatewayPage } from "@/features/referrals/components/ReferralGatewayPage"
import { SharedJourneyPage } from "@/features/shared-journey/components/SharedJourneyPage"
import { MessagesPage } from "@/features/messages/components/MessagesPage"
import { SettingsPage } from "@/features/dashboard/components/SettingsPage"
import { SuperAdminLayout } from "@/features/dashboard/components/SuperAdminLayout"
import { SuperAdminOverviewPage } from "@/features/dashboard/components/SuperAdminOverviewPage"
import { SuperAdminAuditPage } from "@/features/dashboard/components/SuperAdminAuditPage"
import { SuperAdminBhsManagementPage, SuperAdminRhuManagementPage, SuperAdminSettingsDialog } from "@/features/dashboard/components/SuperAdminManagementPages"
import { SuperAdminStaffPage } from "@/features/dashboard/components/SuperAdminStaffPage"
import { SuperAdminStaffDetailPage } from "@/features/dashboard/components/SuperAdminStaffDetailPage"
import { SuperAdminFacilityDetailPage } from "@/features/dashboard/components/SuperAdminFacilityDetailPage"
import { Toaster } from "@/components/ui/sonner"
import { AuthSessionProvider, useAuthSession } from "@/features/auth/auth-session"
import { SocketProvider } from "@/context/SocketContext"

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, session } = useAuthSession()
  if (!isAuthenticated) return <Navigate to="/" replace />
  if (isUserSuperAdmin(session?.user?.role)) {
    return <Navigate to="/superadmin/overview" replace />
  }
  return <>{children}</>
}

function RequireStaffAdmin({ children }: { children: React.ReactNode }) {
  const { session } = useAuthSession()
  const role = session?.user.role?.toLowerCase().trim()
  if (role !== "admin" && role !== "systemadmin" && role !== "superadmin") {
    return <Navigate to="/dashboard" replace />
  }
  return <>{children}</>
}

function RequireManageOtherStaff({ children }: { children: React.ReactNode }) {
  const { staffId } = useParams()
  const { session } = useAuthSession()
  if (staffId && staffId === session?.user.user_id) return <Navigate to="/dashboard/team" replace />
  return <>{children}</>
}

function AppRoutes() {
  const location = useLocation()
  const navigate = useNavigate()
  const backgroundLocation = (location.state as { backgroundLocation?: Location } | null)?.backgroundLocation

  useEffect(() => {
    const pathname = location.pathname.replace(/\/$/, "") || "/"
    let pageTitle = "Dashboard"

    if (pathname === "/") pageTitle = "Sign In"
    else if (pathname === "/contact-admin") pageTitle = "Contact Clinic Admin"
    else if (pathname === "/dashboard") pageTitle = "Dashboard"
    else if (pathname === "/dashboard/calendar") pageTitle = "Appointments"
    else if (pathname === "/dashboard/team") pageTitle = "Staff Management"
    else if (/^\/dashboard\/team\/[^/]+$/.test(pathname)) pageTitle = "Staff Profile"
    else if (pathname === "/dashboard/maternal-records") pageTitle = "Maternal Records"
    else if (/^\/dashboard\/maternal-records\/[^/]+$/.test(pathname)) pageTitle = "Mother Profile"
    else if (pathname === "/dashboard/referrals") pageTitle = "Inter-Clinic Referrals"
    else if (pathname === "/dashboard/messages") pageTitle = "Messages"
    else if (pathname === "/dashboard/settings") pageTitle = "Settings"
    else if (pathname === "/dashboard/user-guide") pageTitle = "User Guide"
    else if (pathname === "/dashboard/feedback") pageTitle = "Feedback"
    else if (/^\/referral\/[^/]+$/.test(pathname)) pageTitle = "Secure Referral"
    else if (/^\/shared-journey\/[^/]+$/.test(pathname) || /^\/m\/[^/]+$/.test(pathname)) pageTitle = "Shared Pregnancy Journey"
    else if (pathname === "/superadmin") pageTitle = "Superadmin Sign In"
    else if (/^\/superadmin\/facility\/[^/]+$/.test(pathname)) pageTitle = "Facility Information Hub"
    else if (/^\/superadmin\/users\/[^/]+$/.test(pathname)) pageTitle = "Staff Profile"
    else if (/^\/superadmin\/mother\/[^/]+$/.test(pathname)) pageTitle = "Mother Profile"
    else if (pathname.endsWith("/overview")) pageTitle = "Dashboard"
    else if (pathname.endsWith("/rhu-management")) pageTitle = "RHU Management"
    else if (pathname.endsWith("/bhs-management")) pageTitle = "BHS Management"
    else if (pathname.endsWith("/users")) pageTitle = "Staff & Access Control"
    else if (pathname.endsWith("/audit-logs")) pageTitle = "Audit Trail"
    else if (pathname.endsWith("/settings")) pageTitle = "Settings"

    document.title = `${pageTitle} - Silang`
  }, [location.pathname])

  return <>
    <Routes location={backgroundLocation ?? location}>
      <Route path="/" element={<AuthForm />} />
      <Route path="/contact-admin" element={<ContactAdminPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/superadmin" element={<RequireSuperAdminAuth><SuperAdminLayout /></RequireSuperAdminAuth>}>
        <Route index element={<Navigate to="/superadmin/overview" replace />} />
        <Route path="overview" element={<SuperAdminOverviewPage />} />
        <Route path="rhu-management" element={<SuperAdminRhuManagementPage />} />
        <Route path="bhs-management" element={<SuperAdminBhsManagementPage />} />
        <Route path="facility/:facilityId" element={<SuperAdminFacilityDetailPage />} />
        <Route path="users" element={<SuperAdminStaffPage />} />
        <Route path="users/:staffId" element={<SuperAdminStaffDetailPage />} />
        <Route path="mother/:motherId" element={<MaternalProfilePage />} />
        <Route path="audit-logs" element={<SuperAdminAuditPage />} />
        <Route path="settings" element={<SuperAdminSettingsDialog />} />
      </Route>
      <Route path="/referral/:identifier" element={<ReferralGatewayPage />} />
      <Route path="/shared-journey/:token" element={<SharedJourneyPage />} />
      <Route path="/m/:token" element={<SharedJourneyPage />} />
      <Route path="/dashboard" element={<RequireAuth><DashboardLayout /></RequireAuth>}>
        <Route index element={<DashboardPage />} />
        <Route path="calendar" element={<RequireStaffAdmin><CalendarPage /></RequireStaffAdmin>} />
        <Route path="team" element={<RequireStaffAdmin><TeamManagementPage /></RequireStaffAdmin>} />
        <Route path="team/:staffId" element={<RequireStaffAdmin><RequireManageOtherStaff><StaffProfilePage /></RequireManageOtherStaff></RequireStaffAdmin>} />
        <Route path="maternal-records" element={<MaternalRecordsPage />} />
        <Route path="maternal-records/:motherId" element={<MaternalProfilePage />} />
        <Route path="referrals" element={<ReferralsPage />} />
        <Route path="messages" element={<MessagesPage />} />
        <Route path="user-guide" element={<NavigationPlaceholderPage title="User Guide" />} />
        <Route path="settings" element={<SettingsPage onClose={() => navigate("/dashboard", { replace: true })} />} />
        <Route path="feedback" element={<div className="flex-1 w-full h-full bg-white dark:bg-black" />} />
      </Route>
    </Routes>
    {backgroundLocation && <Routes>
      <Route path="/dashboard/settings" element={<RequireAuth><SettingsPage onClose={() => navigate(-1)} /></RequireAuth>} />
    </Routes>}
  </>
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <AuthSessionProvider>
          <SocketProvider>
            <AppRoutes />
            <Toaster position="bottom-right" />
          </SocketProvider>
        </AuthSessionProvider>
      </BrowserRouter>
    </ThemeProvider>
  </StrictMode>
)
