import { createFileRoute, Navigate, useRouter } from "@tanstack/react-router";
import { BookOpenCheck, CalendarClock, HandCoins, ScrollText } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { lovable } from "@/integrations/lovable-client";
export const Route = createFileRoute("/")({
    validateSearch: (s) => {
        const error = s["error"];
        const description = s["error_description"];
        return {
            ...(typeof error === "string" ? { error } : {}),
            ...(typeof description === "string" ? { error_description: description } : {}),
        };
    },
    head: () => ({
        meta: [
            { title: "Sign in — Srinivasa Finances" },
            { name: "description", content: "Private ledger for loans given and taken, monthly interest and repayments. Sign in to continue." },
            { property: "og:title", content: "Srinivasa Finances" },
            { property: "og:description", content: "Private ledger for loans given and taken, monthly interest and repayments." },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary" },
        ],
    }),
    component: SignInPage,
});
const POINTS = [
    { icon: HandCoins, title: "Loans given and taken", text: "Every person, every loan, both directions in one book." },
    { icon: CalendarClock, title: "Monthly interest", text: "Calculated to the day when principal is repaid mid-month." },
    { icon: BookOpenCheck, title: "Payments you record", text: "Interest and principal are tracked separately, never mixed." },
    { icon: ScrollText, title: "A ledger that never forgets", text: "Each entry is permanent. Corrections are added, not overwritten." },
];
function SignInPage() {
    const search = Route.useSearch();
    const router = useRouter();
    const { data: session } = lovable.auth.useSession();
    const [signInError, setSignInError] = useState(null);
    if (session)
        return <Navigate to="/dashboard"/>;
    const failed = search.error !== undefined;
    const signIn = () => {
        setSignInError(null);
        lovable.auth
            .signIn({ callbackURL: "/dashboard", errorCallbackURL: "/", locale: "en" })
            .then(({ error }) => {
            if (error)
                setSignInError(error.message ?? "Sign-in did not complete.");
            else
                void router.invalidate();
        })
            .catch(() => setSignInError("Sign-in did not complete."));
    };
    return (<main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="flex flex-col justify-between bg-sidebar px-8 py-10 text-sidebar-foreground lg:px-14 lg:py-14">
        <div className="flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="size-9"/>
          <span className="font-display text-xl">Srinivasa Finances</span>
        </div>
        <div className="my-12 max-w-xl">
          <h1 className="text-4xl leading-tight font-medium text-sidebar-accent-foreground sm:text-5xl">
            Know exactly who owes whom, to the rupee.
          </h1>
          <ul className="mt-10 grid gap-6 sm:grid-cols-2">
            {POINTS.map((p) => (<li key={p.title} className="flex gap-3">
                <p.icon className="mt-0.5 size-5 shrink-0 text-sidebar-primary" aria-hidden/>
                <div>
                  <p className="font-medium text-sidebar-accent-foreground">{p.title}</p>
                  <p className="mt-1 text-sm text-sidebar-foreground/80">{p.text}</p>
                </div>
              </li>))}
          </ul>
        </div>
        <p className="text-sm text-sidebar-foreground/70">A record book only. No money moves through this app.</p>
      </section>
      <section className="flex items-center justify-center px-6 py-14">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-medium">Administrator sign in</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            This ledger is private. Only the administrator's account can open it.
          </p>
          {failed && (<div role="alert" className="mt-6 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <p className="font-medium text-destructive">Sign-in did not complete.</p>
              <p className="mt-1 text-muted-foreground">
                {search.error === "access_denied"
                ? "This account is not allowed to use the ledger."
                : (search.error_description ?? "Please try again.")}
              </p>
            </div>)}
          {signInError && (<p role="alert" className="mt-6 text-sm text-destructive">{signInError}</p>)}
          <Button className="mt-6 w-full" size="lg" onClick={signIn}>
            {failed ? "Try signing in again" : "Sign in"}
          </Button>
        </div>
      </section>
    </main>);
}
