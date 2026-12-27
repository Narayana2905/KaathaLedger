import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft, FileBarChart, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Empty, ErrorState, InfiniteListFooter, Loading, PageHeader, Panel, Stat, StatusBadge } from "@/components/common";
import { LoanDialog, PersonDialog } from "@/components/dialogs";
import { LedgerTable } from "@/components/ledger-table";
import { LoansTable } from "@/components/loans-table";
import { DeletePersonDialog } from "@/components/record-actions";
import { canDeletePerson } from "@/lib/payment-status";
import { useLoadMore } from "@/hooks/use-load-more";
import { Button } from "@/components/ui/button";
import { fetchLedgerPage, fetchLoans, fetchPerson } from "@/lib/data";
import { formatDate, formatINR, personCode, sumMoney } from "@/lib/format";
export const Route = createFileRoute("/_authenticated/people/$personId")({
    head: () => ({
        meta: [
            { title: "Person profile — Srinivasa Finances" },
            { name: "description", content: "A person's loans, balances and full transaction history." },
            { property: "og:title", content: "Person profile — Srinivasa Finances" },
            { property: "og:description", content: "A person's loans, balances and full transaction history." },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary" },
        ],
    }),
    component: PersonPage,
});
const PAGE_SIZE = 10;
function PersonPage() {
    const { personId } = Route.useParams();
    const navigate = Route.useNavigate();
    const [deleting, setDeleting] = useState(false);
    const [editing, setEditing] = useState(false);
    const [loanType, setLoanType] = useState(null);
    const person = useQuery({ queryKey: ["person", personId], queryFn: () => fetchPerson(personId) });
    const loans = useQuery({ queryKey: ["loans", { personId }], queryFn: () => fetchLoans(personId) });
    const ledger = useInfiniteQuery({
        queryKey: ["ledger", "infinite", { personId }],
        queryFn: ({ pageParam }) => fetchLedgerPage({ personId }, pageParam, PAGE_SIZE),
        initialPageParam: 1,
        getNextPageParam: (lastPage, pages) => {
            const loaded = pages.reduce((total, page) => total + page.rows.length, 0);
            return lastPage.rows.length > 0 && loaded < lastPage.count ? pages.length + 1 : undefined;
        },
    });
    const ledgerRows = ledger.data?.pages.flatMap((page) => page.rows) ?? [];
    const ledgerTotal = ledger.data?.pages.at(-1)?.count ?? 0;
    const loadMoreRef = useLoadMore({ hasNextPage: ledger.hasNextPage, isFetchingNextPage: ledger.isFetchingNextPage, fetchNextPage: ledger.fetchNextPage });
    if (person.isPending)
        return <Loading />;
    if (person.isError)
        return <ErrorState error={person.error} onRetry={() => void person.refetch()}/>;
    if (!person.data) {
        return <Empty title="Person not found" text="This person does not exist." action={<Button asChild><Link to="/people">Back to people</Link></Button>}/>;
    }
    const p = person.data;
    const all = loans.data ?? [];
    const given = all.filter((l) => l.loanType === "GIVEN");
    const taken = all.filter((l) => l.loanType === "TAKEN");
    const sum = (list, pick) => sumMoney(list.map(pick));
    return (<>
      <Link to="/people" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" aria-hidden/> People</Link>
      <PageHeader title={p.fullName} description={`${personCode(p.personNo)} · registered ${formatDate(p.registrationDate)}`} actions={<>
          <Button variant="outline" onClick={() => setEditing(true)}><Pencil aria-hidden/> Edit</Button>
          <Button variant="destructive" disabled={!loans.isSuccess || !canDeletePerson(all.length)} onClick={() => setDeleting(true)}><Trash2 aria-hidden/> Delete person</Button>
          <Button variant="outline" asChild><Link to="/reports" search={{ report: "person-statement", personId: p.id }}><FileBarChart aria-hidden/> Statement</Link></Button>
          <Button variant="outline" onClick={() => setLoanType("TAKEN")}>New loan taken</Button>
          <Button onClick={() => setLoanType("GIVEN")}>New loan given</Button>
        </>}/>

      {loans.isSuccess && all.length > 0 && <p className="mb-4 text-sm text-muted-foreground">This person has loans and cannot be deleted. Use Edit to mark them inactive instead.</p>}
      <Panel className="mb-6">
        <dl className="grid gap-4 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">Phone</dt><dd className="num mt-0.5">{p.phone || "—"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Status</dt><dd className="mt-0.5"><StatusBadge status={p.status}/></dd></div>
          <div><dt className="text-xs text-muted-foreground">Address</dt><dd className="mt-0.5 whitespace-pre-line">{p.address || "—"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Notes</dt><dd className="mt-0.5 whitespace-pre-line">{p.notes || "—"}</dd></div>
        </dl>
      </Panel>

      {loans.isPending ? <Loading /> : loans.isError ? <ErrorState error={loans.error} onRetry={() => void loans.refetch()}/> : (<>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-6">
            <Stat label="Principal they owe me" value={formatINR(sum(given, (l) => l.outstandingPrincipal))} tone="receivable"/>
            <Stat label="Principal I owe them" value={formatINR(sum(taken, (l) => l.outstandingPrincipal))} tone="payable"/>
            <Stat label="Interest calculated" value={formatINR(sum(all, (l) => l.interestCalculated))} hint="Both directions"/>
            <Stat label="Interest received" value={formatINR(sum(given, (l) => l.interestSettled))}/>
            <Stat label="Interest paid" value={formatINR(sum(taken, (l) => l.interestSettled))}/>
            <Stat label="Pending interest" value={formatINR(sum(given, (l) => l.interestPending) - sum(taken, (l) => l.interestPending))} hint={`To collect ${formatINR(sum(given, (l) => l.interestPending))} · to pay ${formatINR(sum(taken, (l) => l.interestPending))}`}/>
          </div>
          <div className="grid gap-6">
            <Panel title="Loans given">
              {given.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground">You have not lent to {p.fullName}.</p> : <LoansTable loans={given} showPerson={false} showType={false}/>}
            </Panel>
            <Panel title="Loans taken">
              {taken.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground">You have not borrowed from {p.fullName}.</p> : <LoansTable loans={taken} showPerson={false} showType={false}/>}
            </Panel>
          </div>
        </>)}

      <Panel title="Transaction history" className="mt-6">
        {ledger.isPending ? <Loading /> : ledger.isError && !ledger.data ? <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()}/> : ledgerRows.length === 0 ? (<p className="px-4 py-6 text-sm text-muted-foreground">No transactions yet.</p>) : (<>
            <LedgerTable entries={ledgerRows} showPerson={false} loadMoreRef={loadMoreRef}/>
            <InfiniteListFooter loaded={ledgerRows.length} total={ledgerTotal} isLoading={ledger.isFetchingNextPage} error={ledger.isError ? ledger.error : null} onRetry={() => void ledger.fetchNextPage()}/>
          </>)}
      </Panel>

      <DeletePersonDialog person={p} open={deleting} onOpenChange={setDeleting} onDeleted={() => { void navigate({ to: "/people" }); }}/>
      <PersonDialog open={editing} onOpenChange={setEditing} person={p}/>
      <LoanDialog open={loanType !== null} onOpenChange={(o) => { if (!o)
        setLoanType(null); }} defaultType={loanType ?? "GIVEN"} personId={p.id}/>
    </>);
}
