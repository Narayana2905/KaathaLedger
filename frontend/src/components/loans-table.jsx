import { Link } from "@tanstack/react-router";
import { LoanLink, Money, StatusBadge, TypeBadge } from "@/components/common";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
export function LoansTable({ loans, showPerson = true, showType = true }) {
    return (<Table>
      <TableHeader>
        <TableRow>
          <TableHead>Loan</TableHead>
          {showPerson && <TableHead>Person</TableHead>}
          {showType && <TableHead>Type</TableHead>}
          <TableHead>Loan date</TableHead><TableHead className="text-right">Rate / month</TableHead><TableHead className="text-right">Original</TableHead>
          <TableHead className="text-right">Outstanding</TableHead><TableHead className="text-right">Interest pending</TableHead><TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {loans.map((l) => (<TableRow key={l.id}>
            <TableCell><LoanLink id={l.id} loanNo={l.loanNo}/></TableCell>
            {showPerson && <TableCell><Link to="/people/$personId" params={{ personId: l.personId }} className="underline-offset-4 hover:underline">{l.personName}</Link></TableCell>}
            {showType && <TableCell><TypeBadge type={l.loanType}/></TableCell>}
            <TableCell className="whitespace-nowrap">{formatDate(l.loanDate)}</TableCell>
            <TableCell className="num text-right">{l.interestRate}%</TableCell>
            <TableCell className="text-right"><Money value={l.originalPrincipal}/></TableCell>
            <TableCell className="text-right"><Money value={l.outstandingPrincipal} tone={l.loanType === "GIVEN" ? "receivable" : "payable"} className="font-medium"/></TableCell>
            <TableCell className="text-right"><Money value={l.interestPending}/></TableCell>
            <TableCell><StatusBadge status={l.status}/></TableCell>
          </TableRow>))}
      </TableBody>
    </Table>);
}
