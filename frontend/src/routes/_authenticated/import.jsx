import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, Upload } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState, LoanLink, Loading, Money, PageHeader, Panel, TypeBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchLoans, fetchPeople } from "@/lib/data";
import { todayInIndia } from "@/lib/engine/dates";
import { downloadBlob } from "@/lib/export";
import { errorMessage, formatDate, formatINR, loanCode, sumMoney } from "@/lib/format";
import { parseImportSheet } from "@/lib/import-rows";
import { buildImportTemplate, findExistingLoan, importRow, readImportFile } from "@/lib/import-run";
import { calculateInterest } from "@/lib/interest.functions";
const DESCRIPTION = "Bring loans from your notebook or Excel sheet into the ledger in one go, with principal already repaid and interest already settled.";
export const Route = createFileRoute("/_authenticated/import")({
    head: () => ({
        meta: [
            { title: "Load old records — Srinivasa Finances" },
            { name: "description", content: DESCRIPTION },
            { property: "og:title", content: "Load old records — Srinivasa Finances" },
            { property: "og:description", content: DESCRIPTION },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary" },
        ],
    }),
    component: ImportPage,
});
const TONE = {
    READY: "text-foreground", PROBLEM: "text-destructive", LOADED: "text-receivable", SKIPPED: "text-muted-foreground",
    PARTIAL: "text-destructive", FAILED: "text-destructive",
};
const DONE = new Set(["LOADED", "SKIPPED", "PARTIAL"]);
function RowStatus({ row, outcome, existing, working }) {
    if (working)
        return <span className="text-muted-foreground">Loading…</span>;
    if (outcome) {
        const label = outcome.status === "LOADED" ? "Loaded" : outcome.status === "SKIPPED" ? "Skipped" : outcome.status === "PARTIAL" ? "Needs attention" : "Not loaded";
        return (<span className={TONE[outcome.status]}>
        <span className="font-medium">{label}</span>
        {outcome.loanId && outcome.loanNo !== undefined && <> · <LoanLink id={outcome.loanId} loanNo={outcome.loanNo}/></>}
        <span className="block text-xs">{outcome.message}</span>
      </span>);
    }
    if (row.errors.length > 0) {
        return <span className={TONE.PROBLEM}><span className="font-medium">Fix in the sheet</span>{row.errors.map((e) => <span key={e} className="block text-xs">{e}</span>)}</span>;
    }
    if (existing)
        return <span className={TONE.SKIPPED}><span className="font-medium">Already in the ledger</span><span className="block text-xs">{loanCode(existing.loanNo)} · will be skipped</span></span>;
    return <span className="font-medium">Ready</span>;
}
function PreviewTable({ rows, outcomes, people, loans, workingRow }) {
    return (<Table>
      <TableHeader>
        <TableRow>
          <TableHead>Row</TableHead><TableHead>Person</TableHead><TableHead>Type</TableHead><TableHead>Loan date</TableHead>
          <TableHead className="text-right">Principal</TableHead><TableHead className="text-right">Rate</TableHead>
          <TableHead className="text-right">Repaid</TableHead><TableHead>Interest settled up to</TableHead><TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (<TableRow key={r.rowNo} data-testid={`import-row-${r.rowNo}`}>
            <TableCell className="num">{r.rowNo}</TableCell>
            <TableCell>{r.fullName || "—"}{r.phone && <span className="block text-xs text-muted-foreground">{r.phone}</span>}</TableCell>
            <TableCell><TypeBadge type={r.loanType}/></TableCell>
            <TableCell className="whitespace-nowrap">{formatDate(r.loanDate)}</TableCell>
            <TableCell className="text-right"><Money value={r.amount}/></TableCell>
            <TableCell className="num text-right">{r.rate}%</TableCell>
            <TableCell className="text-right">
              <Money value={sumMoney(r.repayments.map((p) => p.amount))}/>
              {r.repayments.length > 0 && <span className="block text-xs text-muted-foreground">{r.repayments.length} payment{r.repayments.length === 1 ? "" : "s"}</span>}
            </TableCell>
            <TableCell className="whitespace-nowrap">{r.settledUpTo ? formatDate(r.settledUpTo) : "Nothing settled"}</TableCell>
            <TableCell className="min-w-56 text-sm"><RowStatus row={r} outcome={outcomes[r.rowNo]} existing={findExistingLoan(r, people, loans)} working={workingRow === r.rowNo}/></TableCell>
          </TableRow>))}
      </TableBody>
    </Table>);
}
function downloadTemplate() {
    buildImportTemplate().then((blob) => downloadBlob(blob, "srinivasa-finances-old-loans.xlsx")).catch((e) => toast.error(errorMessage(e)));
}
function ImportPage() {
    const queryClient = useQueryClient();
    const calculate = useServerFn(calculateInterest);
    const people = useQuery({ queryKey: ["people"], queryFn: fetchPeople });
    const loans = useQuery({ queryKey: ["loans"], queryFn: () => fetchLoans() });
    const [fileName, setFileName] = useState("");
    const [rows, setRows] = useState([]);
    const [problem, setProblem] = useState(null);
    const [outcomes, setOutcomes] = useState({});
    const [workingRow, setWorkingRow] = useState(null);
    const [running, setRunning] = useState(false);
    const choose = (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file)
            return;
        setFileName(file.name);
        setRows([]);
        setOutcomes({});
        setProblem(null);
        if (!file.name.toLowerCase().endsWith(".xlsx")) {
            setProblem("Please choose an Excel file ending in .xlsx.");
            return;
        }
        readImportFile(file)
            .then((sheet) => { const parsed = parseImportSheet(sheet, todayInIndia()); setRows(parsed.rows); setProblem(parsed.problem); })
            .catch(() => setProblem("This file could not be read. Save it as an Excel workbook (.xlsx) and try again."));
    };
    const todo = rows.filter((r) => {
        const o = outcomes[r.rowNo];
        return r.errors.length === 0 && !(o && DONE.has(o.status)) && !findExistingLoan(r, people.data ?? [], loans.data ?? []);
    });
    const withErrors = rows.filter((r) => r.errors.length > 0).length;
    const results = Object.values(outcomes);
    const loaded = results.filter((o) => o.status === "LOADED").length;
    const attention = results.filter((o) => o.status === "PARTIAL" || o.status === "FAILED").length;
    const run = async () => {
        setRunning(true);
        const ctx = { people: [...(people.data ?? [])], loans: [...(loans.data ?? [])], calculate: (loanId) => calculate({ data: { loanId } }) };
        let ok = 0;
        for (const row of todo) {
            setWorkingRow(row.rowNo);
            const outcome = await importRow(row, ctx);
            if (outcome.status === "LOADED")
                ok += 1;
            setOutcomes((prev) => ({ ...prev, [row.rowNo]: outcome }));
        }
        setWorkingRow(null);
        await queryClient.invalidateQueries();
        setRunning(false);
        if (ok === todo.length)
            toast.success(`Loaded ${ok} loan${ok === 1 ? "" : "s"}.`);
        else
            toast.error(`Loaded ${ok} of ${todo.length} loans. Check the rows marked in red.`);
    };
    return (<>
      <PageHeader title="Load old records" description="Bring the loans from your notebook or Excel sheet into the ledger in one go. You normally do this only once."/>
      <Panel className="mb-6">
        <ol className="grid gap-5 p-4 text-sm md:grid-cols-3">
          <li className="grid content-start gap-2">
            <p className="font-medium">1. Download the sheet</p>
            <p className="text-muted-foreground">An empty Excel sheet with the right titles and a tab that explains each one.</p>
            <div><Button variant="outline" onClick={downloadTemplate}><Download aria-hidden/> Download the sheet</Button></div>
          </li>
          <li className="grid content-start gap-2">
            <p className="font-medium">2. Fill one loan per row</p>
            <p className="text-muted-foreground">
              The loan as it started, the principal already repaid with dates, and the date up to which interest is already received or paid. Interest after that date stays pending.
            </p>
          </li>
          <li className="grid content-start gap-2">
            <Label htmlFor="import-file" className="font-medium">3. Choose the filled sheet</Label>
            <p className="text-muted-foreground">Nothing is saved until you check the rows and press Load.</p>
            <Input id="import-file" type="file" accept=".xlsx" className="bg-card" disabled={running} onChange={choose}/>
          </li>
        </ol>
      </Panel>

      {problem && <p role="alert" className="mb-6 rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{problem}</p>}

      {rows.length > 0 && (people.isPending || loans.isPending ? <Loading /> : people.isError || loans.isError ? (<ErrorState error={people.error ?? loans.error} onRetry={() => { void people.refetch(); void loans.refetch(); }}/>) : (<Panel title={`${fileName} · ${rows.length} loan${rows.length === 1 ? "" : "s"}`} action={<Button onClick={() => void run()} disabled={running || todo.length === 0}><Upload aria-hidden/> {running ? "Loading…" : `Load ${todo.length} loan${todo.length === 1 ? "" : "s"}`}</Button>}>
          <PreviewTable rows={rows} outcomes={outcomes} people={people.data} loans={loans.data} workingRow={workingRow}/>
          <p className="border-t px-4 py-3 text-sm text-muted-foreground" role="status">
            {results.length > 0
                ? <>{loaded} loaded{attention > 0 ? ` · ${attention} need attention` : ""} · principal in this sheet {formatINR(sumMoney(rows.map((r) => r.amount)))}. <Link to="/loans" className="text-primary underline-offset-4 hover:underline">See all loans</Link></>
                : <>{todo.length} ready to load{withErrors > 0 ? ` · ${withErrors} to fix in the sheet and choose again` : ""} · principal in this sheet {formatINR(sumMoney(rows.map((r) => r.amount)))}</>}
          </p>
        </Panel>))}
    </>);
}
