import { useEffect, useRef, useState } from "react"
import { Outlet } from "react-router-dom"
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { AppSidebar } from "./AppSidebar"
import { AppHeader } from "./AppHeader"
import { PlusCircle, UserPlus, ShieldCheck, CalendarPlus, Stethoscope, Send, ShieldPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { toast } from "sonner"
import { useAuthSession } from "@/features/auth/auth-session"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function DashboardLayout() {
  const { session } = useAuthSession()
  const pinPromptKey = session ? `silang.offline-pin-setup-complete:${session.user.user_id}` : null
  const [isPinSetupOpen, setIsPinSetupOpen] = useState(() => {
    if (!pinPromptKey) return true
    if (window.localStorage.getItem(pinPromptKey) === "done") return false
    const legacyPrefix = `silang.offline-pin-prompted:${session?.user.user_id}:`
    const previouslyCompleted = Array.from({ length: window.sessionStorage.length }, (_, index) => window.sessionStorage.key(index))
      .some((key) => key?.startsWith(legacyPrefix) && window.sessionStorage.getItem(key) === "done")
    if (previouslyCompleted) window.localStorage.setItem(pinPromptKey, "done")
    return !previouslyCompleted
  })
  const [pinStep, setPinStep] = useState<"create" | "verify">("create")
  const [pin, setPin] = useState("")
  const [createdPin, setCreatedPin] = useState("")
  const mobileQuickCreateRef = useRef<HTMLButtonElement>(null)
  const [mobileQuickCreateBottom, setMobileQuickCreateBottom] = useState(24)

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)")
    let frame = 0
    const updatePosition = () => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => {
        if (!media.matches || !mobileQuickCreateRef.current) return
        const button = mobileQuickCreateRef.current
        const right = 24
        const size = 56
        const viewportHeight = window.innerHeight
        const viewportWidth = window.innerWidth
        const targets = document.querySelectorAll<HTMLElement>(
          "main button, main a, main input, main textarea, main select, main [role='button'], main form, [data-sidebar-inset] button, [data-sidebar-inset] input"
        )
        let bottom = 24
        for (; bottom <= Math.min(288, viewportHeight - 160); bottom += 12) {
          const left = viewportWidth - right - size
          const top = viewportHeight - bottom - size
          const overlapsAction = Array.from(targets).some((target) => {
            if (target === button || button.contains(target) || !target.getClientRects().length) return false
            const rect = target.getBoundingClientRect()
            if (target.tagName === "FORM" && rect.height > 100) return false
            return rect.right > left - 8 && rect.left < left + size + 8 &&
              rect.bottom > top - 8 && rect.top < top + size + 8
          })
          if (!overlapsAction) break
        }
        setMobileQuickCreateBottom(Math.min(bottom, Math.max(24, viewportHeight - 160)))
      })
    }
    updatePosition()
    window.addEventListener("resize", updatePosition)
    document.addEventListener("scroll", updatePosition, true)
    const observer = new MutationObserver(updatePosition)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener("resize", updatePosition)
      document.removeEventListener("scroll", updatePosition, true)
      observer.disconnect()
    }
  }, [])

  const continuePinSetup = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pinStep !== "verify") return
    if (pin.length !== 4) {
      toast.error("Enter all 4 digits to verify your PIN")
      return
    }
    if (pin !== createdPin) {
      setPin("")
      toast.error("PINs don't match", { description: "Re-enter the PIN you created to continue." })
      return
    }
    if (session?.user.user_id) window.localStorage.setItem(`silang.offline-pin:${session.user.user_id}`, pin)
    if (pinPromptKey) window.localStorage.setItem(pinPromptKey, "done")
    setIsPinSetupOpen(false)
  }

  const handlePinChange = (value: string) => {
    const nextPin = value.replace(/\D/g, "").slice(0, 4)
    setPin(nextPin)

    if (pinStep === "create" && nextPin.length === 4) {
      setCreatedPin(nextPin)
      setPin("")
      setPinStep("verify")
    }
  }

  return (
    <SidebarProvider>
      <Dialog
        open={isPinSetupOpen}
        onOpenChange={(open) => {
          if (open) setIsPinSetupOpen(true)
        }}
      >
        <DialogContent
          tour={false}
          showCloseButton={false}
          onEscapeKeyDown={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          className="w-[calc(100%-2rem)] max-w-[340px] grid-cols-[minmax(0,1fr)] items-center gap-3 rounded-2xl border-border bg-background p-4 text-center sm:max-w-[340px]"
        >
          <DialogHeader className="w-full items-center pr-0 text-center [&>*]:w-full">
            <div key={pinStep} className="flex flex-col items-center animate-in fade-in slide-in-from-right-2 duration-300">
              <span className="mb-2.5 flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <ShieldCheck className="size-5" />
              </span>
              <DialogTitle className="w-full text-center text-base font-semibold tracking-tight text-foreground">
                {pinStep === "create" ? "Create offline PIN" : "Verify PIN"}
              </DialogTitle>
              <DialogDescription className="mt-1 mx-auto w-full max-w-[250px] text-center text-xs">
                {pinStep === "create"
                  ? "Choose a 4-digit code for offline access."
                  : "Re-enter your 4-digit PIN."}
              </DialogDescription>
            </div>
          </DialogHeader>

          <form key={pinStep} onSubmit={continuePinSetup} className="mx-auto flex w-full max-w-[244px] flex-col items-center space-y-3 animate-in fade-in slide-in-from-right-2 duration-300">
            <InputOTP
              autoFocus
              aria-label={pinStep === "create" ? "Create four-digit offline PIN" : "Verify four-digit offline PIN"}
              maxLength={4}
              pattern="[0-9]*"
              inputMode="numeric"
              value={pin}
              onChange={handlePinChange}
              containerClassName="w-full justify-center"
            >
              <InputOTPGroup className="flex w-full justify-center gap-1.5 rounded-none">
                {[0, 1, 2, 3].map((index) => (
                  <InputOTPSlot
                    key={index}
                    index={index}
                    mask
                    className="size-11 rounded-md border-2 border-input bg-muted/50 text-2xl font-medium dark:bg-muted/40 first:rounded-md last:rounded-md"
                  />
                ))}
              </InputOTPGroup>
            </InputOTP>

            {pinStep === "verify" && (
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 flex-1 px-2 text-xs font-medium"
                  onClick={() => {
                    setPin("")
                    setCreatedPin("")
                    setPinStep("create")
                  }}
                >
                  Back
                </Button>
                <Button
                  type="submit"
                  className="h-8 flex-1 px-2 text-xs font-medium"
                >
                  Complete PIN setup
                </Button>
              </div>
            )}
          </form>
        </DialogContent>
      </Dialog>

      <AppSidebar />
      <SidebarInset className="bg-white dark:bg-black flex flex-col h-screen overflow-hidden">
        <AppHeader />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              ref={mobileQuickCreateRef}
              style={{ bottom: mobileQuickCreateBottom }}
              className="md:hidden fixed right-6 h-14 w-14 rounded-full shadow-lg bg-foreground text-background hover:bg-foreground/90 border p-0 z-50 transition-[bottom] duration-200"
            >
              <PlusCircle className="size-6" />
              <span className="sr-only">Quick Create</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={12} className="w-56 rounded-xl border-border shadow-md md:hidden">
            <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Quick Create</DropdownMenuLabel>
            <DropdownMenuItem className="gap-2 cursor-pointer rounded-md">
              <UserPlus className="h-4 w-4" />
              <span>Create Maternal Record</span>
            </DropdownMenuItem>
            <DropdownMenuItem className="gap-2 cursor-pointer rounded-md">
              <CalendarPlus className="h-4 w-4" />
              <span>Create Appointment</span>
            </DropdownMenuItem>
            <DropdownMenuItem className="gap-2 cursor-pointer rounded-md">
              <Stethoscope className="h-4 w-4" />
              <span>Log Consultation</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="gap-2 cursor-pointer rounded-md">
              <Send className="h-4 w-4" />
              <span>Create Referral</span>
            </DropdownMenuItem>
            <DropdownMenuItem className="gap-2 cursor-pointer rounded-md">
              <ShieldPlus className="h-4 w-4" />
              <span>Invite Team Member</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarInset>
    </SidebarProvider>
  )
}
