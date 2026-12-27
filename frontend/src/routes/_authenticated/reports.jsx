import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { FileSpreadsheet, FileText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Empty, ErrorState, Loading, NativeSelect, PageHeader, Panel } from "@/components/common";
import { PersonSelect } from "@/components/person-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchLoans, fetchPeople } from "@/lib/data";
import { exportExcel, exportPdf } from "@/lib/export";
import { errorMessage, formatAmount, loanCode } from "@/lib/format";
import { buildReport, REPORTS } from "@/lib/reports";
export const Route = createFileRoute("/_authenticated/reports")({
    validateSearch: z.object({
        report: z.string().optional(), from: z.string().optional(), to: z.string().optional(),
        loanId: z.string().optional(), personId: z.string().optional(),
    }),
    head: () => ({
        meta: [
            { title: "Reports — Srinivasa Finances" },
            { name: "description", content: "Interest, principal, cash flow and ledger reports, with PDF and Excel export." },
            { property: "og:title", content: "Reports — Srinivasa Finances" },
            { property: "og:description", content: "Interest, principal, cash flow and ledger reports, with PDF and Excel export." },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary" },
        ],
    }),
    component: ReportsPage,
});
function cellText(row, c) {
    const v = row[c.key] ?? "";
    return c.type === "money" && typeof v === "number" ? formatAmount(v) : String(v);
}
function ReportsPage() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const [exporting, setExporting] = useState(null);
    const def = REPORTS.find((r) => r.id === search.report) ?? REPORTS[0];
    const loans = useQuery({ queryKey: ["loans"], queryFn: () => fetchLoans(), enabled: def.needs === "loan" });
    const people = useQuery({ queryKey: ["people"], queryFn: fetchPeople, enabled: def.needs === "person" });
    const loan = loans.data?.find((l) => l.id === search.loanId);
    const person = people.data?.find((p) => p.id === search.personId);
    const label = def.needs === "loan" ? (loan ? `${loanCode(loan.loanNo)} · ${loan.personName}` : "") : def.needs === "person" ? (person?.fullName ?? "") : "";
    const ready = def.needs === "none" || (def.needs === "loan" ? Boolean(search.loanId && loan) : Boolean(search.personId && person));
    const params = { from: search.from, to: search.to, loanId: search.loanId, personId: search.personId };
    const report = useQuery({ queryKey: ["report", def.id, params, label], queryFn: () => buildReport(def.id, params, label), enabled: ready });
    const set = (key, value) => void navigate({ to: ".", search: (prev) => ({ ...prev, [key]: value || undefined }) });
    const run = (kind, data) => {
        setExporting(kind);
        (kind === "pdf" ? exportPdf(data) : exportExcel(data))
            .then(() => toast.success(kind === "pdf" ? "PDF downloaded" : "Excel file downloaded"))
            .catch((e) => toast.error(`Export failed. ${errorMessage(e)}`))
            .finally(() => setExporting(null));
    };
    return (<>
      <PageHeader title="Reports" description="Pick a report and a date range, then export it to PDF or Excel." actions={report.data && report.data.rows.length > 0 ? <>
          <Button variant="outline" disabled={exporting !== null} onClick={() => run("pdf", report.data)}><FileText aria-hidden/> {exporting === "pdf" ? "Preparing…" : "Export PDF"}</Button>
          <Button variant="outline" disabled={exporting !== null} onClick={() => run("excel", report.data)}><FileSpreadsheet aria-hidden/> {exporting === "excel" ? "Preparing…" : "Export Excel"}</Button>
        </> : undefined}/>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid gap-1.5"><Label htmlFor="r-report">Report</Label>
          <NativeSelect id="r-report" value={def.id} onChange={(e) => set("report", e.target.value)}>
            {REPORTS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </NativeSelect>
        </div>
        {def.needs === "loan" && (<div className="grid gap-1.5"><Label htmlFor="r-loan">Loan</Label>
            <NativeSelect id="r-loan" value={search.loanId ?? ""} disabled={loans.isPending} onChange={(e) => set("loanId", e.target.value)}>
              <option value="">{loans.isPending ? "Loading…" : "Choose a loan…"}</option>
              {(loans.data ?? []).map((l) => <option key={l.id} value={l.id}>{loanCode(l.loanNo)} · {l.personName} · {l.loanType === "GIVEN" ? "Given" : "Taken"}</option>)}
            </NativeSelect>
          </div>)}
        {def.needs === "person" && (<div className="grid gap-1.5"><Label htmlFor="r-person">Person</Label>
          <PersonSelect id="r-person" value={search.personId ?? ""} people={people.data ?? []} onChange={(value) => set("personId", value)} placeholder="Choose a person…" disabled={people.isPending}/>
          </div>)}
        {def.id !== "principal-outstanding" && <>
          <div className="grid gap-1.5"><Label htmlFor="r-from">From</Label><Input id="r-from" type="date" className="bg-card" value={search.from ?? ""} onChange={(e) => set("from", e.target.value)}/></div>
          <div className="grid gap-1.5"><Label htmlFor="r-to">To</Label><Input id="r-to" type="date" className="bg-card" value={search.to ?? ""} onChange={(e) => set("to", e.target.value)}/></div>
        </>}
      </div>

      {!ready ? <Empty title={def.needs === "loan" ? "Choose a loan" : "Choose a person"} text="The statement is prepared as soon as you pick one."/>
            : report.isPending ? <Loading label="Preparing the report…"/>
                : report.isError ? <ErrorState error={report.error} onRetry={() => void report.refetch()}/>
                    : report.data.rows.length === 0 ? <Empty title="Nothing to report" text="There are no records for this report and date range."/>
                        : (<Panel title={report.data.title} action={<span className="text-xs text-muted-foreground">{report.data.subtitle} · {report.data.rows.length} row{report.data.rows.length === 1 ? "" : "s"}</span>}>
            <Table>
              <TableHeader>
                <TableRow>{report.data.columns.map((c) => <TableHead key={c.key} className={c.type === "text" ? "" : "text-right"}>{c.label}</TableHead>)}</TableRow>
              </TableHeader>
              <TableBody>
                {report.data.rows.slice(0, 500).map((row, i) => (<TableRow key={`${i}-${String(row[report.data.columns[0]?.key ?? ""])}`}>
                    {report.data.columns.map((c) => <TableCell key={c.key} className={c.type === "text" ? "" : "num text-right"}>{cellText(row, c)}</TableCell>)}
                  </TableRow>))}
              </TableBody>
              {report.data.totals && (<TableFooter>
                  <TableRow>
                    {report.data.columns.map((c) => <TableCell key={c.key} className={c.type === "text" ? "font-medium" : "num text-right font-medium"}>{cellText(report.data.totals ?? {}, c)}</TableCell>)}
                  </TableRow>
                </TableFooter>)}
            </Table>
            {report.data.rows.length > 500 && <p className="border-t px-4 py-3 text-sm text-muted-foreground">Showing the first 500 rows. The exported file contains all {report.data.rows.length}.</p>}
          </Panel>)}
    </>);
}
