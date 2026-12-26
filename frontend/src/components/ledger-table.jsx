import { ArrowDownLeft, ArrowUpRight, Minus } from "lucide-react";
import { LoanLink, Money } from "@/components/common";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { entryTypeLabel, formatDate } from "@/lib/format";
export function LedgerTable({ entries, showLoan = true, showPerson = true, loadMoreRef }) {
    return (<Table>
      <TableHeader>
        <TableRow>
          <TableHead>No.</TableHead><TableHead>Date</TableHead>
          {showLoan && <TableHead>Loan</TableHead>}
          {showPerson && <TableHead>Person</TableHead>}
          <TableHead>Type</TableHead><TableHead>Description</TableHead><TableHead>Direction</TableHead><TableHead className="text-right">Amount</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((e, index) => (<TableRow key={e.id} ref={index === entries.length - 3 ? loadMoreRef : undefined}>
            <TableCell className="num text-muted-foreground">{e.entryNo}</TableCell>
            <TableCell className="whitespace-nowrap">{formatDate(e.entryDate)}</TableCell>
            {showLoan && <TableCell><LoanLink id={e.loanId} loanNo={e.loanNo}/></TableCell>}
            {showPerson && <TableCell>{e.personName}</TableCell>}
            <TableCell className="whitespace-nowrap">{entryTypeLabel(e.entryType)}</TableCell>
            <TableCell className="max-w-xs text-muted-foreground">{e.description}</TableCell>
            <TableCell className="whitespace-nowrap">
              {e.direction === "IN" ? <span className="inline-flex items-center gap-1 text-receivable"><ArrowDownLeft className="size-4" aria-hidden/> Money in</span>
                : e.direction === "OUT" ? <span className="inline-flex items-center gap-1 text-payable"><ArrowUpRight className="size-4" aria-hidden/> Money out</span>
                    : <span className="inline-flex items-center gap-1 text-muted-foreground"><Minus className="size-4" aria-hidden/> No cash</span>}
            </TableCell>
            <TableCell className="text-right"><Money value={e.amount} {...(e.direction === "IN" ? { tone: "receivable" } : e.direction === "OUT" ? { tone: "payable" } : { tone: "muted" })}/></TableCell>
          </TableRow>))}
      </TableBody>
    </Table>);
}
