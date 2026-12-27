import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { BookText, HandCoins, Percent, RefreshCw, UserPlus, Wallet } from "lucide-react";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Empty, ErrorState, Loading, LoanLink, Money, PageHeader, Panel, Stat, TypeBadge } from "@/components/common";
import { InterestPaymentDialog, LoanDialog, PersonDialog, PrincipalPaymentDialog } from "@/components/dialogs";
import { Button } from "@/components/ui/button";
import { useCalculateInterest } from "@/hooks/use-calculate-interest";
import { fetchCycles, fetchLoans, fetchMonthly, fetchTotals } from "@/lib/data";
import { cycleBounds, daysBetween, todayInIndia } from "@/lib/engine/dates";
import { formatDate, formatINR, formatMonth, sumMoney } from "@/lib/format";
export const Route = createFileRoute("/_authenticated/dashboard")({
    head: () => ({
        meta: [
            { title: "Dashboard — Srinivasa Finances" },
            { name: "description", content: "Your lending and borrowing position at a glance." },
            { property: "og:title", content: "Dashboard — Srinivasa Finances" },
            { property: "og:description", content: "Your lending and borrowing position at a glance." },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary" },
        ],
    }),
    component: Dashboard,
});
const OVERDUE_DAYS = 30;
function CycleList({ cycles, empty }) {
    if (cycles.length === 0)
        return <p className="px-4 py-6 text-sm text-muted-foreground">{empty}</p>;
    return (<ul className="divide-y">
      {cycles.slice(0, 6).map((c) => (<li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-sm">
          <div className="min-w-0">
            <p className="truncate"><LoanLink id={c.loanId} loanNo={c.loanNo}/> · {c.personName}</p>
            <p className="text-xs text-muted-foreground">{formatDate(c.cycleStart)} – {formatDate(c.cycleEnd)}</p>
          </div>
          <Money value={c.outstanding} tone={c.loanType === "GIVEN" ? "receivable" : "payable"} className="font-medium"/>
        </li>))}
      {cycles.length > 6 && <li className="px-4 py-2 text-xs text-muted-foreground">and {cycles.length - 6} more</li>}
    </ul>);
}
function upcoming(loans, today) {
    return loans
        .filter((l) => l.status === "ACTIVE" && l.outstandingPrincipal > 0)
        .map((l) => {
        const { start, end } = cycleBounds(l.loanDate, l.cyclesCount + 1);
        return { loan: l, start, end, expected: Math.round(l.outstandingPrincipal * l.interestRate) / 100, due: daysBetween(end, today) >= 0 };
    })
        .toSorted((a, b) => a.end.localeCompare(b.end));
}
function Dashboard() {
    const [dialog, setDialog] = useState(null);
    const totals = useQuery({ queryKey: ["totals"], queryFn: fetchTotals });
    const monthly = useQuery({ queryKey: ["monthly"], queryFn: fetchMonthly });
    const loans = useQuery({ queryKey: ["loans"], queryFn: () => fetchLoans() });
    const open = useQuery({ queryKey: ["cycles", "all", { status: "OPEN" }], queryFn: () => fetchCycles({ status: "OPEN" }) });
    const calc = useCalculateInterest();
    const today = todayInIndia();
    const close = (o) => { if (!o)
        setDialog(null); };
    const chart = (() => {
        const rows = (monthly.data ?? []).filter((m) => m.direction !== "NONE");
        const months = [...new Set(rows.map((m) => m.month))].toSorted().slice(-12);
        return months.map((month) => ({
            month: formatMonth(month),
            "Money in": sumMoney(rows.filter((m) => m.month === month && m.direction === "IN").map((m) => m.total)),
            "Money out": sumMoney(rows.filter((m) => m.month === month && m.direction === "OUT").map((m) => m.total)),
        }));
    })();
    const g = totals.data?.GIVEN;
    const t = totals.data?.TAKEN;
    const byType = (type) => (open.data ?? []).filter((c) => c.loanType === type);
    const overdue = (open.data ?? []).filter((c) => daysBetween(c.cycleEnd, today) > OVERDUE_DAYS);
    const next = upcoming(loans.data ?? [], today);
    const topOutstanding = (loans.data ?? []).filter((l) => l.outstandingPrincipal > 0).toSorted((a, b) => b.outstandingPrincipal - a.outstandingPrincipal);
    return (<>
      <PageHeader title="Dashboard" description={`Position as of ${formatDate(today)}`} actions={<Button onClick={() => calc.mutate()} disabled={calc.isPending}>
            <RefreshCw className={calc.isPending ? "animate-spin" : ""} aria-hidden/> {calc.isPending ? "Calculating…" : "Calculate interest due"}
          </Button>}/>

      <section aria-label="Quick actions" className="mb-8 flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setDialog("person")}><UserPlus aria-hidden/> Add person</Button>
        <Button variant="outline" onClick={() => setDialog("given")}><HandCoins aria-hidden/> Create loan given</Button>
        <Button variant="outline" onClick={() => setDialog("taken")}><Wallet aria-hidden/> Create loan taken</Button>
        <Button variant="outline" onClick={() => setDialog("principal")}>Record principal payment</Button>
        <Button variant="outline" onClick={() => setDialog("interest-in")}><Percent aria-hidden/> Record interest received</Button>
        <Button variant="outline" onClick={() => setDialog("interest-out")}><Percent aria-hidden/> Record interest paid</Button>
        <Button variant="outline" asChild><Link to="/ledger"><BookText aria-hidden/> View ledger</Link></Button>
      </section>

      {totals.isPending ? <Loading /> : totals.isError || !g || !t ? <ErrorState error={totals.error} onRetry={() => void totals.refetch()}/> : (<div className="grid gap-8">
          <section aria-labelledby="given-h">
            <h2 id="given-h" className="mb-3 flex items-center gap-2 text-xl font-medium"><span className="size-2.5 rounded-full bg-receivable"/> Loans given</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Stat label="Total principal lent" value={formatINR(g.totalPrincipal)}/>
              <Stat label="Outstanding receivable" value={formatINR(g.outstandingPrincipal)} tone="receivable"/>
              <Stat label="Interest calculated" value={formatINR(g.interestCalculated)}/>
              <Stat label="Interest received" value={formatINR(g.interestSettled)}/>
              <Stat label="Pending interest receivable" value={formatINR(g.interestPending)} tone="receivable"/>
            </div>
          </section>
          <section aria-labelledby="taken-h">
            <h2 id="taken-h" className="mb-3 flex items-center gap-2 text-xl font-medium"><span className="size-2.5 rounded-full bg-payable"/> Loans taken</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Stat label="Total principal borrowed" value={formatINR(t.totalPrincipal)}/>
              <Stat label="Outstanding payable" value={formatINR(t.outstandingPrincipal)} tone="payable"/>
              <Stat label="Interest calculated" value={formatINR(t.interestCalculated)}/>
              <Stat label="Interest paid" value={formatINR(t.interestSettled)}/>
              <Stat label="Pending interest payable" value={formatINR(t.interestPending)} tone="payable"/>
            </div>
          </section>
          <section aria-labelledby="overall-h">
            <h2 id="overall-h" className="mb-3 text-xl font-medium">Overall position</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
              <Stat label="Net principal position" value={formatINR(sumMoney([g.outstandingPrincipal, -t.outstandingPrincipal]))} hint="Receivable minus payable"/>
              <Stat label="Net interest receivable" value={formatINR(g.interestPending)} tone="receivable"/>
              <Stat label="Net interest payable" value={formatINR(t.interestPending)} tone="payable"/>
              <Stat label="Net interest position" value={formatINR(sumMoney([g.interestPending, -t.interestPending]))} hint="To collect minus to pay"/>
              <Stat label="Active loans" value={g.activeLoans + t.activeLoans}/>
              <Stat label="Inactive loans" value={g.closedLoans + t.closedLoans}/>
            </div>
          </section>
        </div>)}

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <Panel title="Money in and out, by month">
          <div className="h-72 p-4">
            {monthly.isPending ? <Loading /> : monthly.isError ? <ErrorState error={monthly.error}/> : chart.length === 0 ? (<p className="py-10 text-center text-sm text-muted-foreground">Nothing recorded yet.</p>) : (<ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ left: 8, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)"/>
                  <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12}/>
                  <YAxis tickLine={false} axisLine={false} fontSize={12} width={64} tickFormatter={(v) => new Intl.NumberFormat("en-IN", { notation: "compact" }).format(v)}/>
                  <Tooltip formatter={(v) => formatINR(Number(v))} cursor={{ fill: "var(--muted)" }}/>
                  <Legend />
                  <Bar dataKey="Money in" fill="var(--receivable)" radius={[3, 3, 0, 0]}/>
                  <Bar dataKey="Money out" fill="var(--payable)" radius={[3, 3, 0, 0]}/>
                </BarChart>
              </ResponsiveContainer>)}
          </div>
        </Panel>

        <Panel title="Upcoming interest cycles" action={<Button variant="link" size="sm" asChild><Link to="/loans">All loans</Link></Button>}>
          {loans.isPending ? <Loading /> : loans.isError ? <ErrorState error={loans.error}/> : next.length === 0 ? (<p className="px-4 py-6 text-sm text-muted-foreground">No active loan has principal outstanding.</p>) : (<ul className="divide-y">
              {next.slice(0, 6).map((n) => (<li key={n.loan.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate"><LoanLink id={n.loan.id} loanNo={n.loan.loanNo}/> · {n.loan.personName} <TypeBadge type={n.loan.loanType}/></p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(n.start)} – {formatDate(n.end)} · {n.due ? "ended, ready to calculate" : `ends in ${daysBetween(today, n.end)} day(s)`}
                    </p>
                  </div>
                  <div className="text-right">
                    <Money value={n.expected} className="font-medium"/>
                    <p className="text-xs text-muted-foreground">expected</p>
                  </div>
                </li>))}
            </ul>)}
        </Panel>
      </div>

      <h2 className="mt-10 mb-3 text-xl font-medium">Pending actions</h2>
      {open.isPending ? <Loading /> : open.isError ? <ErrorState error={open.error} onRetry={() => void open.refetch()}/> : (<div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-4">
          <Panel title="Interest to collect" action={<Button variant="link" size="sm" asChild><Link to="/interest" search={{ type: "GIVEN", status: "OPEN" }}>View</Link></Button>}>
            <CycleList cycles={byType("GIVEN")} empty="Nothing to collect."/>
          </Panel>
          <Panel title="Interest to pay" action={<Button variant="link" size="sm" asChild><Link to="/interest" search={{ type: "TAKEN", status: "OPEN" }}>View</Link></Button>}>
            <CycleList cycles={byType("TAKEN")} empty="Nothing to pay."/>
          </Panel>
          <Panel title="Overdue interest" action={<span className="text-xs text-muted-foreground">Unsettled for over {OVERDUE_DAYS} days</span>}>
            <CycleList cycles={overdue} empty="Nothing overdue."/>
          </Panel>
          <Panel title="Outstanding principal" action={<Button variant="link" size="sm" asChild><Link to="/loans" search={{ status: "ACTIVE" }}>View</Link></Button>}>
            {loans.isPending ? <Loading /> : topOutstanding.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground">No principal outstanding.</p> : (<ul className="divide-y">
                {topOutstanding.slice(0, 6).map((l) => (<li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-sm">
                    <p className="min-w-0 truncate"><LoanLink id={l.id} loanNo={l.loanNo}/> · {l.personName}</p>
                    <Money value={l.outstandingPrincipal} tone={l.loanType === "GIVEN" ? "receivable" : "payable"} className="font-medium"/>
                  </li>))}
              </ul>)}
          </Panel>
        </div>)}

      {loans.isSuccess && loans.data.length === 0 && (<div className="mt-8">
          <Empty title="Your ledger is empty" text="Add a person, then create the first loan you gave or took. Interest is calculated once a month has ended." action={<Button onClick={() => setDialog("person")}>Add your first person</Button>}/>
        </div>)}

      <PersonDialog open={dialog === "person"} onOpenChange={close}/>
      <LoanDialog open={dialog === "given" || dialog === "taken"} onOpenChange={close} defaultType={dialog === "taken" ? "TAKEN" : "GIVEN"}/>
      <PrincipalPaymentDialog open={dialog === "principal"} onOpenChange={close}/>
      <InterestPaymentDialog open={dialog === "interest-in" || dialog === "interest-out"} onOpenChange={close} loanType={dialog === "interest-out" ? "TAKEN" : "GIVEN"}/>
    </>);
}
