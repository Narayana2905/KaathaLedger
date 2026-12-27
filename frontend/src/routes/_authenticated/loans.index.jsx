import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { HandCoins, Search, Wallet } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Empty, ErrorState, Loading, NativeSelect, PageHeader, Panel } from "@/components/common";
import { LoanDialog } from "@/components/dialogs";
import { LoansTable } from "@/components/loans-table";
import { PersonSelect } from "@/components/person-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchLoans, fetchPeople } from "@/lib/data";
import { formatINR, loanCode, sumMoney } from "@/lib/format";
export const Route = createFileRoute("/_authenticated/loans/")({
    validateSearch: z.object({ type: z.string().optional(), status: z.string().optional(), person: z.string().optional(), q: z.string().optional() }),
    head: () => ({
        meta: [
            { title: "Loans — Srinivasa Finances" },
            { name: "description", content: "Every loan you have given or taken, with outstanding principal and pending interest." },
            { property: "og:title", content: "Loans — Srinivasa Finances" },
            { property: "og:description", content: "Every loan you have given or taken, with outstanding principal and pending interest." },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary" },
        ],
    }),
    component: LoansPage,
});
function LoansPage() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const go = useNavigate();
    const [creating, setCreating] = useState(null);
    const loans = useQuery({ queryKey: ["loans"], queryFn: () => fetchLoans() });
    const people = useQuery({ queryKey: ["people"], queryFn: fetchPeople });
    const q = (search.q ?? "").trim().toLowerCase();
    const rows = (loans.data ?? []).filter((l) => (!search.type || l.loanType === search.type) && (!search.status || l.status === search.status) && (!search.person || l.personId === search.person)
        && (q === "" || l.personName.toLowerCase().includes(q) || loanCode(l.loanNo).toLowerCase().includes(q)));
    const set = (key, value) => void navigate({ to: ".", search: (prev) => ({ ...prev, [key]: value || undefined }), replace: key === "q" });
    return (<>
      <PageHeader title="Loans" description="Loans given are money to receive. Loans taken are money to pay." actions={<>
          <Button variant="outline" onClick={() => setCreating("TAKEN")}><Wallet aria-hidden/> New loan taken</Button>
          <Button onClick={() => setCreating("GIVEN")}><HandCoins aria-hidden/> New loan given</Button>
        </>}/>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_10rem_10rem_14rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" aria-hidden/>
          <Input aria-label="Search loans" placeholder="Search by person or loan ID" className="bg-card pl-9" value={search.q ?? ""} onChange={(e) => set("q", e.target.value)}/>
        </div>
        <NativeSelect aria-label="Loan type" value={search.type ?? ""} onChange={(e) => set("type", e.target.value)}>
          <option value="">Given and taken</option><option value="GIVEN">Given</option><option value="TAKEN">Taken</option>
        </NativeSelect>
        <NativeSelect aria-label="Loan status" value={search.status ?? ""} onChange={(e) => set("status", e.target.value)}>
          <option value="">Any status</option><option value="ACTIVE">Active</option><option value="CLOSED">Inactive</option>
        </NativeSelect>
        <PersonSelect value={search.person ?? ""} people={people.data ?? []} onChange={(value) => set("person", value)}/>
      </div>
      {loans.isPending ? <Loading /> : loans.isError ? <ErrorState error={loans.error} onRetry={() => void loans.refetch()}/> : loans.data.length === 0 ? (<Empty title="No loans yet" text="Create a loan given when you lend money, or a loan taken when you borrow." action={<Button onClick={() => setCreating("GIVEN")}>New loan given</Button>}/>) : rows.length === 0 ? <Empty title="No loan matches" text="Change the filters to see more."/> : (<Panel>
          <LoansTable loans={rows}/>
          <p className="border-t px-4 py-3 text-sm text-muted-foreground">
            {rows.length} loan{rows.length === 1 ? "" : "s"} · outstanding principal {formatINR(sumMoney(rows.map((l) => l.outstandingPrincipal)))} · pending interest {formatINR(sumMoney(rows.map((l) => l.interestPending)))}
          </p>
        </Panel>)}
      <LoanDialog open={creating !== null} onOpenChange={(o) => { if (!o)
        setCreating(null); }} defaultType={creating ?? "GIVEN"} onCreated={(loanId) => void go({ to: "/loans/$loanId", params: { loanId } })}/>
    </>);
}
