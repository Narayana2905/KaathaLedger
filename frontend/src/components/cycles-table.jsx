import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Undo2 } from "lucide-react";
import { Fragment, useState } from "react";
import { z } from "zod";
import { ErrorState, Loading, LoanLink, Money, StatusBadge, TypeBadge } from "@/components/common";
import { InterestPaymentDialog, ReverseDialog } from "@/components/dialogs";
import { MarkInterestPaidDialog } from "@/components/record-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchSettlements } from "@/lib/data";
import { formatDate, formatINR, modeLabel } from "@/lib/format";
import { selectedPendingIds } from "@/lib/payment-status";
const breakdownSchema = z.object({
    intervals: z.array(z.object({ fromDate: z.string(), toDate: z.string(), days: z.number(), principal: z.number(), interest: z.number() })).default([]),
    payments: z.array(z.object({ paymentDate: z.string(), principalBefore: z.number(), paymentAmount: z.number(), principalAfter: z.number() })).default([]),
});
function CycleDetail({ cycle, onReverse }) {
    const settlements = useQuery({ queryKey: ["settlements", { cycleId: cycle.id }], queryFn: () => fetchSettlements({ cycleId: cycle.id }) });
    const parsed = breakdownSchema.safeParse(cycle.breakdown);
    const b = parsed.success ? parsed.data : { intervals: [], payments: [] };
    const verb = cycle.loanType === "GIVEN" ? "received" : "paid";
    return (<div className="grid gap-6 bg-muted/50 px-4 py-4 lg:grid-cols-2">
      <div>
        <h3 className="mb-2 font-sans text-sm font-semibold">How this interest was calculated</h3>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr><th className="py-1 font-medium">Period</th><th className="py-1 text-right font-medium">Days</th><th className="py-1 text-right font-medium">Principal</th><th className="py-1 text-right font-medium">Interest</th></tr>
          </thead>
          <tbody>
            {b.intervals.map((i) => (<tr key={i.fromDate} className="border-t">
                <td className="py-1.5">{formatDate(i.fromDate)} – {formatDate(i.toDate)}</td>
                <td className="num py-1.5 text-right">{i.days}</td>
                <td className="py-1.5 text-right"><Money value={i.principal}/></td>
                <td className="py-1.5 text-right"><Money value={i.interest}/></td>
              </tr>))}
            <tr className="border-t font-medium">
              <td className="py-1.5">Total ({cycle.rate}% for {cycle.days} days)</td><td className="num py-1.5 text-right">{cycle.days}</td><td /><td className="py-1.5 text-right"><Money value={cycle.interest}/></td>
            </tr>
          </tbody>
        </table>
        {b.payments.length > 0 && (<ul className="mt-3 grid gap-1 text-sm text-muted-foreground">
            {b.payments.map((p) => (<li key={`${p.paymentDate}-${p.principalBefore}`}>
                {formatDate(p.paymentDate)}: principal payment of {formatINR(p.paymentAmount)} · {formatINR(p.principalBefore)} → {formatINR(p.principalAfter)}
              </li>))}
          </ul>)}
      </div>
      <div>
        <h3 className="mb-2 font-sans text-sm font-semibold">Interest {verb} for this cycle</h3>
        {settlements.isPending ? <Loading /> : settlements.isError ? <ErrorState error={settlements.error}/> : settlements.data.length === 0 ? (<p className="text-sm text-muted-foreground">{cycle.paidDate ? `Marked paid on ${formatDate(cycle.paidDate)}. Payment status only; no separate payment or cash entry.` : `No separate interest payment recorded.`}</p>) : (<ul className="grid gap-2 text-sm">
            {settlements.data.map((s) => (<li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border bg-card px-3 py-2">
                <div className="min-w-0">
                  <p className={s.reversed || s.isReversal ? "text-muted-foreground" : ""}>
                    <Money value={s.amount} className="font-medium"/> · {formatDate(s.paymentDate)} · {modeLabel(s.paymentMode)}
                    {s.isReversal && " · reversal"}{s.reversed && " · reversed"}
                  </p>
                  {(s.referenceNo || s.remarks) && <p className="truncate text-xs text-muted-foreground">{[s.referenceNo, s.remarks].filter(Boolean).join(" · ")}</p>}
                </div>
                {!s.reversed && !s.isReversal && (<Button variant="ghost" size="sm" onClick={() => onReverse(s)}><Undo2 aria-hidden/> Reverse</Button>)}
              </li>))}
          </ul>)}
      </div>
    </div>);
}
export function CyclesTable({ cycles, showLoan, loadMoreRef }) {
    const [expanded, setExpanded] = useState(null);
    const [paying, setPaying] = useState(null);
    const [reversing, setReversing] = useState(null);
    const [selected, setSelected] = useState([]);
    const [marking, setMarking] = useState(null);
    const pending = cycles.filter((c) => c.outstanding > 0);
    const selectedIds = selectedPendingIds(cycles, selected);
    const columns = showLoan ? 12 : 10;
    return (<>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-3">
        <p className="text-sm text-muted-foreground">Select pending months to mark them paid together.</p>
        <Button size="sm" disabled={selectedIds.length === 0} onClick={() => setMarking(cycles.filter((c) => selectedIds.includes(c.id)))}>Mark selected as paid ({selectedIds.length})</Button>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead><Checkbox aria-label="Select all pending cycles loaded" disabled={pending.length === 0} checked={pending.length > 0 && selectedIds.length === pending.length} onCheckedChange={(checked) => setSelected(checked === true ? pending.map((c) => c.id) : [])}/></TableHead>
            <TableHead className="w-8"><span className="sr-only">Details</span></TableHead>
            {showLoan && <><TableHead>Loan</TableHead><TableHead>Person</TableHead></>}
            <TableHead>Interest cycle</TableHead><TableHead className="text-right">Opening principal</TableHead><TableHead className="text-right">Calculated</TableHead>
            <TableHead className="text-right">Settled</TableHead><TableHead className="text-right">Remaining</TableHead><TableHead>Status</TableHead><TableHead>Payment date</TableHead><TableHead><span className="sr-only">Actions</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {cycles.map((c, index) => (<Fragment key={c.id}>
              <TableRow ref={index === cycles.length - 3 ? loadMoreRef : undefined}>
                <TableCell><Checkbox aria-label={`Select ${c.personName} loan ${c.loanNo} cycle ${c.cycleNo}`} disabled={c.outstanding <= 0} checked={selectedIds.includes(c.id)} onCheckedChange={(checked) => setSelected((prev) => checked === true ? [...prev.filter((id) => id !== c.id), c.id] : prev.filter((id) => id !== c.id))}/></TableCell>
                <TableCell>
                  <Button variant="ghost" size="icon" className="size-7" aria-expanded={expanded === c.id} aria-label={`Details for cycle ${c.cycleNo}`} onClick={() => setExpanded(expanded === c.id ? null : c.id)}>
                    {expanded === c.id ? <ChevronDown /> : <ChevronRight />}
                  </Button>
                </TableCell>
                {showLoan && <><TableCell><LoanLink id={c.loanId} loanNo={c.loanNo}/></TableCell><TableCell>{c.personName} <TypeBadge type={c.loanType}/></TableCell></>}
                <TableCell className="whitespace-nowrap"><span className="num text-muted-foreground">#{c.cycleNo}</span> {formatDate(c.cycleStart)} – {formatDate(c.cycleEnd)}</TableCell>
                <TableCell className="text-right"><Money value={c.opening}/></TableCell>
                <TableCell className="text-right"><Money value={c.interest} className="font-medium"/></TableCell>
                <TableCell className="text-right"><Money value={c.settled}/></TableCell>
                <TableCell className="text-right"><Money value={c.outstanding} {...(c.outstanding > 0 ? { tone: c.loanType === "GIVEN" ? "receivable" : "payable" } : { tone: "muted" })}/></TableCell>
                <TableCell><StatusBadge status={c.status}/></TableCell>
                <TableCell className="whitespace-nowrap">{c.paidDate ? formatDate(c.paidDate) : "—"}</TableCell>
                <TableCell className="text-right">
                  {c.outstanding > 0 && <div className="flex flex-wrap justify-end gap-2"><Button size="sm" onClick={() => setMarking([c])}>Mark as paid</Button><Button size="sm" variant="outline" onClick={() => setPaying(c)}>Record partial payment</Button></div>}
                </TableCell>
              </TableRow>
              {expanded === c.id && (<TableRow className="hover:bg-transparent">
                  <TableCell colSpan={columns} className="p-0"><CycleDetail cycle={c} onReverse={setReversing}/></TableCell>
                </TableRow>)}
            </Fragment>))}
        </TableBody>
      </Table>
      <MarkInterestPaidDialog cycles={marking ?? []} open={marking !== null} onOpenChange={(open) => { if (!open)
        setMarking(null); }} onDone={() => setSelected([])}/>
      <InterestPaymentDialog open={paying !== null} onOpenChange={(o) => { if (!o)
        setPaying(null); }} {...(paying ? { cycle: paying } : {})}/>
      <ReverseDialog open={reversing !== null} onOpenChange={(o) => { if (!o)
        setReversing(null); }} kind="interest" id={reversing?.id ?? ""} summary={reversing ? `Interest payment of ${formatINR(reversing.amount)} dated ${formatDate(reversing.paymentDate)}` : ""}/>
    </>);
}
