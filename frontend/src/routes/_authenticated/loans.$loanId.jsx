import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCheck, ChevronLeft, FileBarChart, Pencil, RefreshCw, Undo2 } from "lucide-react";
import { useState } from "react";
import { Empty, ErrorState, InfiniteListFooter, Loading, Money, PageHeader, Panel, Stat, StatusBadge, TypeBadge } from "@/components/common";
import { CyclesTable } from "@/components/cycles-table";
import { EditLoanDialog, PrincipalPaymentDialog, ReverseDialog, SettleUpToDialog } from "@/components/dialogs";
import { LedgerTable } from "@/components/ledger-table";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCalculateInterest } from "@/hooks/use-calculate-interest";
import { useLoadMore } from "@/hooks/use-load-more";
import { fetchAudit, fetchCycles, fetchCyclesPage, fetchLedgerPage, fetchLoan, fetchPrincipalTxns } from "@/lib/data";
import { cycleBounds } from "@/lib/engine/dates";
import { formatDate, formatINR, loanCode, modeLabel } from "@/lib/format";
export const Route = createFileRoute("/_authenticated/loans/$loanId")({
    head: () => ({
        meta: [
            { title: "Loan details — Srinivasa Finances" },
            { name: "description", content: "Interest cycles, principal payments and the ledger for one loan." },
            { property: "og:title", content: "Loan details — Srinivasa Finances" },
            { property: "og:description", content: "Interest cycles, principal payments and the ledger for one loan." },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary" },
        ],
    }),
    component: LoanPage,
});
const KIND = { DISBURSEMENT: "Loan amount", REPAYMENT: "Principal payment", REVERSAL: "Reversal" };
function LoanPage() {
    const { loanId } = Route.useParams();
    const [paying, setPaying] = useState(false);
    const [editing, setEditing] = useState(false);
    const [settling, setSettling] = useState(false);
    const [reversing, setReversing] = useState(null);
    const loan = useQuery({ queryKey: ["loan", loanId], queryFn: () => fetchLoan(loanId) });
    const cycles = useInfiniteQuery({
        queryKey: ["cycles", "infinite", { loanId }],
        queryFn: ({ pageParam }) => fetchCyclesPage({ loanId }, pageParam, 10),
        initialPageParam: 1,
        getNextPageParam: (last, pages) => last.rows.length > 0 && pages.reduce((n, p) => n + p.rows.length, 0) < last.count ? pages.length + 1 : undefined,
    });
    const cycleRows = cycles.data?.pages.flatMap((page) => page.rows) ?? [];
    const cycleTotal = cycles.data?.pages.at(-1)?.count ?? 0;
    const cycleRef = useLoadMore({ hasNextPage: cycles.hasNextPage, isFetchingNextPage: cycles.isFetchingNextPage, fetchNextPage: cycles.fetchNextPage });
    // Complete months are needed only for the explicit old-interest settlement action.
    const oldCycles = useQuery({ queryKey: ["cycles", "all", { loanId }], queryFn: () => fetchCycles({ loanId }), enabled: settling });
    const principal = useQuery({ queryKey: ["principal", loanId], queryFn: () => fetchPrincipalTxns(loanId) });
    const ledger = useInfiniteQuery({
        queryKey: ["ledger", "infinite", { loanId }],
        queryFn: ({ pageParam }) => fetchLedgerPage({ loanId }, pageParam, 10),
        initialPageParam: 1,
        getNextPageParam: (last, pages) => last.rows.length > 0 && pages.reduce((n, p) => n + p.rows.length, 0) < last.count ? pages.length + 1 : undefined,
    });
    const ledgerRows = ledger.data?.pages.flatMap((page) => page.rows) ?? [];
    const ledgerRef = useLoadMore({ hasNextPage: ledger.hasNextPage, isFetchingNextPage: ledger.isFetchingNextPage, fetchNextPage: ledger.fetchNextPage });
    const audit = useQuery({ queryKey: ["audit", loanId], queryFn: () => fetchAudit(loanId) });
    const calc = useCalculateInterest(loanId);
    if (loan.isPending)
        return <Loading />;
    if (loan.isError)
        return <ErrorState error={loan.error} onRetry={() => void loan.refetch()}/>;
    if (!loan.data)
        return <Empty title="Loan not found" text="This loan does not exist." action={<Button asChild><Link to="/loans">Back to loans</Link></Button>}/>;
    const l = loan.data;
    const given = l.loanType === "GIVEN";
    const tone = given ? "receivable" : "payable";
    const nextCycle = l.status === "ACTIVE" && l.outstandingPrincipal > 0 ? cycleBounds(l.loanDate, l.cyclesCount + 1) : null;
    const changes = (audit.data ?? []).filter((a) => a.changes.length > 0);
    return (<>
      <Link to="/loans" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" aria-hidden/> Loans</Link>
      <PageHeader title={`${loanCode(l.loanNo)} · ${l.personName}`} description={`${given ? "Loan given" : "Loan taken"} on ${formatDate(l.loanDate)} at ${l.interestRate}% per month`} actions={<>
          <Button variant="outline" onClick={() => setEditing(true)}><Pencil aria-hidden/> Edit</Button>
          <Button variant="outline" asChild><Link to="/reports" search={{ report: "loan-statement", loanId: l.id }}><FileBarChart aria-hidden/> Statement</Link></Button>
          <Button variant="outline" onClick={() => calc.mutate()} disabled={calc.isPending}>
            <RefreshCw className={calc.isPending ? "animate-spin" : ""} aria-hidden/> {calc.isPending ? "Calculating…" : "Calculate interest"}
          </Button>
          {l.interestPending > 0 && <Button variant="outline" onClick={() => setSettling(true)}><CheckCheck aria-hidden/> Mark old interest settled</Button>}
          <Button onClick={() => setPaying(true)} disabled={l.status === "CLOSED" || l.outstandingPrincipal === 0}>Record principal payment</Button>
        </>}/>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <TypeBadge type={l.loanType}/> <StatusBadge status={l.status}/>
        <Link to="/people/$personId" params={{ personId: l.personId }} className="text-primary underline-offset-4 hover:underline">{l.personName}'s profile</Link>
        {l.closedOn && <span className="text-muted-foreground">Inactive since {formatDate(l.closedOn)}</span>}
        {nextCycle && <span className="text-muted-foreground">Next cycle: {formatDate(nextCycle.start)} – {formatDate(nextCycle.end)}</span>}
      </div>
      {l.remarks && <p className="mb-4 max-w-3xl text-sm whitespace-pre-line text-muted-foreground">{l.remarks}</p>}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Original principal" value={formatINR(l.originalPrincipal)}/>
        <Stat label={given ? "Outstanding receivable" : "Outstanding payable"} value={formatINR(l.outstandingPrincipal)} tone={tone}/>
        <Stat label="Interest calculated" value={formatINR(l.interestCalculated)} hint={l.lastCycleEnd ? `Up to ${formatDate(l.lastCycleEnd)}` : "Not calculated yet"}/>
        <Stat label={given ? "Interest received" : "Interest paid"} value={formatINR(l.interestSettled)}/>
        <Stat label="Interest pending" value={formatINR(l.interestPending)} tone={tone}/>
      </div>

      <Tabs defaultValue="interest">
        <TabsList>
          <TabsTrigger value="interest">Interest cycles</TabsTrigger>
          <TabsTrigger value="principal">Principal</TabsTrigger>
          <TabsTrigger value="ledger">Ledger</TabsTrigger>
          <TabsTrigger value="history">Change history</TabsTrigger>
        </TabsList>
        <TabsContent value="interest">
          <Panel>
            {cycles.isPending ? <Loading /> : cycles.isError && !cycles.data ? <ErrorState error={cycles.error} onRetry={() => void cycles.refetch()}/> : cycleRows.length === 0 ? (<div className="p-4"><Empty title="No interest calculated yet" text="Interest is calculated once a monthly cycle has ended. Use Calculate interest to bring this loan up to date."/></div>) : <>
              <CyclesTable cycles={cycleRows} showLoan={false} loadMoreRef={cycleRef}/>
              <InfiniteListFooter loaded={cycleRows.length} total={cycleTotal} isLoading={cycles.isFetchingNextPage} error={cycles.isError ? cycles.error : null} onRetry={() => void cycles.fetchNextPage()}/>
            </>}
          </Panel>
        </TabsContent>
        <TabsContent value="principal">
          <Panel>
            {principal.isPending ? <Loading /> : principal.isError ? <ErrorState error={principal.error} onRetry={() => void principal.refetch()}/> : (<Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead><TableHead>Entry</TableHead><TableHead>Mode</TableHead><TableHead>Reference</TableHead><TableHead>Remarks</TableHead>
                    <TableHead className="text-right">Amount</TableHead><TableHead className="text-right">Principal after</TableHead><TableHead><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {principal.data.map((t) => (<TableRow key={t.id} className={t.reversed || t.kind === "REVERSAL" ? "text-muted-foreground" : ""}>
                      <TableCell className="whitespace-nowrap">{formatDate(t.paymentDate)}</TableCell>
                      <TableCell>{KIND[t.kind]}{t.reversed && " (reversed)"}</TableCell>
                      <TableCell>{modeLabel(t.paymentMode)}</TableCell>
                      <TableCell>{t.referenceNo || "—"}</TableCell>
                      <TableCell className="max-w-xs">{t.remarks || "—"}</TableCell>
                      <TableCell className="text-right"><Money value={t.amount}/></TableCell>
                      <TableCell className="text-right"><Money value={t.balanceAfter}/></TableCell>
                      <TableCell className="text-right">
                        {t.kind === "REPAYMENT" && !t.reversed && (!l.lastCycleEnd || t.paymentDate > l.lastCycleEnd) && (<Button variant="ghost" size="sm" onClick={() => setReversing(t)}><Undo2 aria-hidden/> Reverse</Button>)}
                      </TableCell>
                    </TableRow>))}
                </TableBody>
              </Table>)}
          </Panel>
        </TabsContent>
        <TabsContent value="ledger">
          <Panel>
            {ledger.isPending ? <Loading /> : ledger.isError && !ledger.data ? <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()}/> : <>
              <LedgerTable entries={ledgerRows} showLoan={false} showPerson={false} loadMoreRef={ledgerRef}/>
              <InfiniteListFooter loaded={ledgerRows.length} total={ledger.data?.pages.at(-1)?.count ?? 0} isLoading={ledger.isFetchingNextPage} error={ledger.isError ? ledger.error : null} onRetry={() => void ledger.fetchNextPage()}/>
            </>}
          </Panel>
        </TabsContent>
        <TabsContent value="history">
          <Panel>
            {audit.isPending ? <Loading /> : audit.isError ? <ErrorState error={audit.error} onRetry={() => void audit.refetch()}/> : changes.length === 0 ? (<p className="px-4 py-6 text-sm text-muted-foreground">No changes since this loan was created.</p>) : (<ul className="divide-y text-sm">
                {changes.map((a) => (<li key={a.id} className="px-4 py-3">
                    <p className="text-xs text-muted-foreground">{new Date(a.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</p>
                    {a.changes.map((c) => <p key={c.field}>{c.field}: <span className="text-muted-foreground">{c.from || "—"}</span> → {c.to || "—"}</p>)}
                  </li>))}
              </ul>)}
          </Panel>
        </TabsContent>
      </Tabs>

      <PrincipalPaymentDialog open={paying} onOpenChange={setPaying} loan={l}/>
      {settling && oldCycles.isPending && <Loading />}
      {settling && oldCycles.isError && <ErrorState error={oldCycles.error} onRetry={() => void oldCycles.refetch()}/>}
      <SettleUpToDialog open={settling && oldCycles.isSuccess} onOpenChange={setSettling} loan={l} cycles={oldCycles.data ?? []}/>
      <EditLoanDialog open={editing} onOpenChange={setEditing} loan={l}/>
      <ReverseDialog open={reversing !== null} onOpenChange={(o) => { if (!o)
        setReversing(null); }} kind="principal" id={reversing?.id ?? ""} summary={reversing ? `Principal payment of ${formatINR(reversing.amount)} dated ${formatDate(reversing.paymentDate)}` : ""}/>
    </>);
}
