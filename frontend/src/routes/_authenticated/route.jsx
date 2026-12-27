import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { BookText, Calculator, FileBarChart, FileUp, HandCoins, LayoutDashboard, LogOut, Menu, Percent, UserCog, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState, Loading } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { lovable } from "@/integrations/lovable-client";
import { fetchIsAdmin } from "@/lib/data";
export const Route = createFileRoute("/_authenticated")({
    beforeLoad: ({ context }) => {
        if (!context.session)
            throw redirect({ to: "/" });
    },
    component: AdminLayout,
});
const NAV = [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/people", label: "People", icon: Users },
    { to: "/loans", label: "Loans", icon: HandCoins },
    { to: "/interest", label: "Interest", icon: Percent },
    { to: "/ledger", label: "Ledger", icon: BookText },
    { to: "/reports", label: "Reports", icon: FileBarChart },
    { to: "/calculator", label: "Calculator", icon: Calculator },
    { to: "/import", label: "Load old records", icon: FileUp },
];
function NavLinks({ onNavigate }) {
    return (<nav aria-label="Main" className="flex flex-col gap-1">
      {NAV.map((item) => (<Link key={item.to} to={item.to} {...(onNavigate ? { onClick: onNavigate } : {})} className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/85 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground font-medium" }}>
          <item.icon className="size-4 shrink-0" aria-hidden/>
          {item.label}
        </Link>))}
    </nav>);
}
function Brand() {
    return (<Link to="/dashboard" className="flex items-center gap-3 px-3 text-sidebar-accent-foreground">
      <img src="/favicon.svg" alt="" className="size-8"/>
      <span className="font-display text-lg">Srinivasa Finances</span>
    </Link>);
}
function AccountBox() {
    const router = useRouter();
    const { data: session } = lovable.auth.useSession();
    const user = session?.user;
    const signOut = () => {
        lovable.auth
            .signOut({ callbackURL: "/" })
            .then(({ error }) => {
            if (error)
                toast.error(error.message ?? "Could not sign out.");
            else
                void router.invalidate();
        })
            .catch(() => toast.error("Could not sign out."));
    };
    return (<div className="border-t border-sidebar-border pt-4">
      <div className="flex items-center gap-3 px-3">
        {user?.image ? (<img src={user.image} alt="" className="size-8 rounded-full"/>) : (<span className="flex size-8 items-center justify-center rounded-full bg-sidebar-accent text-sm font-medium text-sidebar-accent-foreground">
            {(user?.name ?? user?.email ?? "A").slice(0, 1).toUpperCase()}
          </span>)}
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-sidebar-accent-foreground">{user?.name ?? user?.email ?? "Administrator"}</p>
          <p className="text-xs text-sidebar-foreground/70">Administrator</p>
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-1">
        <button type="button" className="flex items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" onClick={() => {
            const { error } = lovable.auth.openAccount({ locale: "en" });
            if (error)
                toast.error(error.message ?? "The account page could not be opened.");
        }}>
          <UserCog className="size-4" aria-hidden/> Manage account
        </button>
        <button type="button" className="flex items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" onClick={signOut}>
          <LogOut className="size-4" aria-hidden/> Sign out
        </button>
      </div>
    </div>);
}
function AdminLayout() {
    const { data: session } = lovable.auth.useSession();
    const userId = session?.user.id;
    const [menuOpen, setMenuOpen] = useState(false);
    const admin = useQuery({
        queryKey: ["is-admin", userId],
        queryFn: () => fetchIsAdmin(userId ?? ""),
        enabled: !!userId,
    });
    return (<div className="min-h-screen lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col justify-between bg-sidebar p-4 lg:flex">
        <div className="flex flex-col gap-8">
          <Brand />
          <NavLinks />
        </div>
        <AccountBox />
      </aside>
      <div className="flex min-w-0 flex-col">
        <div className="flex items-center justify-between bg-sidebar px-4 py-3 lg:hidden">
          <Brand />
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open menu" className="text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
                <Menu className="size-5"/>
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-64 flex-col justify-between border-sidebar-border bg-sidebar p-4 text-sidebar-foreground">
              <div className="flex flex-col gap-8">
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <Brand />
                <NavLinks onNavigate={() => setMenuOpen(false)}/>
              </div>
              <AccountBox />
            </SheetContent>
          </Sheet>
        </div>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {!userId || admin.isPending ? (<Loading label="Opening your ledger…"/>) : admin.isError ? (<ErrorState error={admin.error} onRetry={() => void admin.refetch()}/>) : admin.data ? (<Outlet />) : (<div className="mx-auto max-w-md rounded-lg border bg-card p-8 text-center">
              <h1 className="text-2xl font-medium">No access</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                This account is signed in but is not an administrator of this ledger. Sign out and use the administrator's account.
              </p>
            </div>)}
        </main>
      </div>
    </div>);
}
