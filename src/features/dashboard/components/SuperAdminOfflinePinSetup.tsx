import { useEffect, useState } from "react"
import { ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { useAuthSession } from "@/features/auth/auth-session"
import { toast } from "sonner"

export function SuperAdminOfflinePinSetup() {
  const { session } = useAuthSession()
  const userId = session?.user.user_id
  const completionKey = userId ? `silang.offline-pin-setup-complete:${userId}` : null
  const pinKey = userId ? `silang.offline-pin:${userId}` : null
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<"create" | "verify">("create")
  const [pin, setPin] = useState("")
  const [createdPin, setCreatedPin] = useState("")

  useEffect(() => {
    if (!completionKey || !pinKey) return
    const complete = localStorage.getItem(completionKey) === "done"
    const savedPin = localStorage.getItem(pinKey)
    if (savedPin && !complete) localStorage.setItem(completionKey, "done")
    setOpen(!complete && !savedPin)
  }, [completionKey, pinKey])

  const onPinChange = (value: string) => {
    const next = value.replace(/\D/g, "").slice(0, 4)
    setPin(next)
    if (step === "create" && next.length === 4) {
      setCreatedPin(next)
      setPin("")
      setStep("verify")
    }
  }

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pin.length !== 4) {
      toast.error("Enter all 4 digits to verify your PIN")
      return
    }
    if (pin !== createdPin) {
      setPin("")
      toast.error("PINs don't match", { description: "Re-enter the PIN you created to continue." })
      return
    }
    if (pinKey && completionKey) {
      localStorage.setItem(pinKey, pin)
      localStorage.setItem(completionKey, "done")
    }
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (next) setOpen(true) }}>
      <DialogContent tour={false} showCloseButton={false} onEscapeKeyDown={(event) => event.preventDefault()} onPointerDownOutside={(event) => event.preventDefault()} onInteractOutside={(event) => event.preventDefault()} className="w-[calc(100%-2rem)] max-w-[340px] grid-cols-[minmax(0,1fr)] items-center gap-3 rounded-2xl border-border bg-background p-4 text-center sm:max-w-[340px]">
        <DialogHeader className="w-full items-center pr-0 text-center [&>*]:w-full">
          <div key={step} className="flex flex-col items-center">
            <span className="mb-2.5 flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary"><ShieldCheck className="size-5" /></span>
            <DialogTitle className="w-full text-center text-base font-semibold tracking-tight text-foreground">{step === "create" ? "Create offline PIN" : "Verify PIN"}</DialogTitle>
            <DialogDescription className="mx-auto mt-1 w-full max-w-[250px] text-center text-xs">{step === "create" ? "Choose a 4-digit code for offline access." : "Re-enter your 4-digit PIN."}</DialogDescription>
          </div>
        </DialogHeader>
        <form key={step} onSubmit={onSubmit} className="mx-auto flex w-full max-w-[244px] flex-col items-center space-y-3">
          <InputOTP autoFocus aria-label={step === "create" ? "Create four-digit offline PIN" : "Verify four-digit offline PIN"} maxLength={4} pattern="[0-9]*" inputMode="numeric" value={pin} onChange={onPinChange} containerClassName="w-full justify-center">
            <InputOTPGroup className="flex w-full justify-center gap-1.5 rounded-none">{[0, 1, 2, 3].map((index) => <InputOTPSlot key={index} index={index} mask className="size-11 rounded-md border-2 border-input bg-muted/50 text-2xl font-medium dark:bg-muted/40 first:rounded-md last:rounded-md" />)}</InputOTPGroup>
          </InputOTP>
          {step === "verify" && <div className="flex w-full gap-2"><Button type="button" variant="outline" className="h-8 flex-1 px-2 text-xs font-medium" onClick={() => { setPin(""); setCreatedPin(""); setStep("create") }}>Back</Button><Button type="submit" className="h-8 flex-1 px-2 text-xs font-medium">Complete PIN setup</Button></div>}
        </form>
      </DialogContent>
    </Dialog>
  )
}
