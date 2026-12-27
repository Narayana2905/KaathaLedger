import { createFileRoute } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Money, PageHeader, Panel } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { todayInIndia } from "@/lib/engine/dates";
import { EngineValidationError, generateTransactionHistory } from "@/lib/engine/interest";
import { formatDate } from "@/lib/format";
export const Route = createFileRoute("/_authenticated/calculator")({
    head: () => ({
        meta: [
            { title: "Interest calculator — Srinivasa Finances" },
            { name: "description", content: "Try the monthly interest rules on any loan and see the month-by-month result." },
            { property: "og:title", content: "Interest calculator — Srinivasa Finances" },
            { property: "og:description", content: "Try the monthly interest rules on any loan and see the month-by-month result." },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary" },
        ],
    }),
    component: CalculatorPage,
});
function compute(form) {
    if (!form.loanDate || !form.asOf || form.amount.trim() === "" || form.rate.trim() === "")
        return { rows: [], error: null };
    try {
        const rows = generateTransactionHistory({
            userId: /^\d+$/.test(form.userId) ? Number(form.userId) : form.userId, userName: form.userName, loanDate: form.loanDate,
            originalAmount: form.amount.trim(), interestRate: form.rate.trim(), asOfDate: form.asOf,
            payments: form.payments.filter((p) => p.amount.trim() !== "" && p.paymentDate !== "").map((p) => ({ amount: p.amount.trim(), paymentDate: p.paymentDate })),
        });
        return { rows, error: null };
    }
    catch (e) {
        return { rows: [], error: e instanceof EngineValidationError ? e.message : "These values cannot be calculated. Please check them." };
    }
}
function CalculatorPage() {
    const [form, setForm] = useState({ userName: "", userId: "1", loanDate: "", amount: "", rate: "", asOf: todayInIndia(), payments: [] });
    const result = useMemo(() => compute(form), [form]);
    const setPayment = (key, patch) => setForm({ ...form, payments: form.payments.map((p) => (p.key === key ? { ...p, ...patch } : p)) });
    return (<>
      <PageHeader title="Interest calculator" description="Try the interest rules on any figures. Nothing here is saved to your ledger."/>
      <div className="grid gap-6 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <Panel title="Loan">
          <div className="grid gap-4 p-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5"><Label htmlFor="c-name">Customer name</Label><Input id="c-name" value={form.userName} onChange={(e) => setForm({ ...form, userName: e.target.value })}/></div>
              <div className="grid gap-1.5"><Label htmlFor="c-id">Customer ID</Label><Input id="c-id" value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })}/></div>
            </div>
            <div className="grid gap-1.5"><Label htmlFor="c-date">Loan date</Label><Input id="c-date" type="date" value={form.loanDate} onChange={(e) => setForm({ ...form, loanDate: e.target.value })}/></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5"><Label htmlFor="c-amount">Loan amount (₹)</Label><Input id="c-amount" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })}/></div>
              <div className="grid gap-1.5"><Label htmlFor="c-rate">Rate (% / month)</Label><Input id="c-rate" inputMode="decimal" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })}/></div>
            </div>
            <div className="grid gap-1.5"><Label htmlFor="c-asof">Calculate up to</Label><Input id="c-asof" type="date" value={form.asOf} onChange={(e) => setForm({ ...form, asOf: e.target.value })}/></div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium">Principal payments</p>
                <Button type="button" size="sm" variant="outline" onClick={() => setForm({ ...form, payments: [...form.payments, { key: Math.max(0, ...form.payments.map((p) => p.key)) + 1, amount: "", paymentDate: "" }] })}>
                  <Plus aria-hidden/> Add
                </Button>
              </div>
              {form.payments.length === 0 ? <p className="text-sm text-muted-foreground">None. Interest is the full monthly amount.</p> : (<ul className="grid gap-2">
                  {form.payments.map((p, i) => (<li key={p.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
                      <Input aria-label={`Payment ${i + 1} amount`} inputMode="decimal" placeholder="Amount" value={p.amount} onChange={(e) => setPayment(p.key, { amount: e.target.value })}/>
                      <Input aria-label={`Payment ${i + 1} date`} type="date" value={p.paymentDate} onChange={(e) => setPayment(p.key, { paymentDate: e.target.value })}/>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove payment ${i + 1}`} onClick={() => setForm({ ...form, payments: form.payments.filter((x) => x.key !== p.key) })}><Trash2 /></Button>
                    </li>))}
                </ul>)}
            </div>
          </div>
        </Panel>

        <div className="grid min-w-0 gap-6">
          <Panel title="Month-by-month result">
            {result.error ? <p role="alert" className="px-4 py-6 text-sm text-destructive">{result.error}</p> : result.rows.length === 0 ? (<p className="px-4 py-6 text-sm text-muted-foreground">Enter a loan date, amount and rate. Months that have ended by the "calculate up to" date are shown.</p>) : (<Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead><TableHead>Interest cycle</TableHead><TableHead className="text-right">Days</TableHead><TableHead className="text-right">Opening principal</TableHead>
                    <TableHead>Principal payments</TableHead><TableHead className="text-right">Interest</TableHead><TableHead className="text-right">Closing principal</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.rows.map((r) => (<TableRow key={r.id}>
                      <TableCell className="num text-muted-foreground">{r.id}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDate(r.cycleStartDate)} – {formatDate(r.cycleEndDate)}</TableCell>
                      <TableCell className="num text-right">{r.numberOfDaysInCycle}</TableCell>
                      <TableCell className="text-right"><Money value={r.openingPrincipal}/></TableCell>
                      <TableCell className="text-sm">
                        {r.partialPayments.length === 0 ? <span className="text-muted-foreground">—</span> : r.partialPayments.map((p) => (<div key={`${p.paymentDate}-${p.amount}`}><Money value={p.amount}/> on {formatDate(p.paymentDate)}</div>))}
                      </TableCell>
                      <TableCell className="text-right"><Money value={r.interestAmount} className="font-medium"/></TableCell>
                      <TableCell className="text-right"><Money value={r.closingPrincipal}/></TableCell>
                    </TableRow>))}
                </TableBody>
              </Table>)}
          </Panel>

        </div>
      </div>
    </>);
}
