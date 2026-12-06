import { Link } from "react-router-dom"
import { ArrowLeft, LockKeyhole, Mail } from "lucide-react"
import { Button } from "@/components/ui/button"

export function ForgotPasswordPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-8">
      <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm sm:p-8">
        <div className="mx-auto mb-5 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <LockKeyhole className="size-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-semibold text-foreground">Forgot password?</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">Your clinic administrator can reset your password. Send them an access request, then use the new password they provide to sign in.</p>
        <Button asChild className="mt-6 w-full">
          <Link to="/contact-admin"><Mail className="mr-2 size-4" aria-hidden="true" />Contact your clinic admin</Link>
        </Button>
        <Button asChild variant="ghost" className="mt-2 w-full">
          <Link to="/"><ArrowLeft className="mr-2 size-4" aria-hidden="true" />Back to sign in</Link>
        </Button>
      </section>
    </main>
  )
}
