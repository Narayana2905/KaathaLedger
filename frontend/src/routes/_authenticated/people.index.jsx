import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Search, UserPlus } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Empty, ErrorState, Loading, Money, NativeSelect, PageHeader, Panel, StatusBadge } from "@/components/common";
import { PersonDialog } from "@/components/dialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchLoans, fetchPeople } from "@/lib/data";
import { formatDate, personCode, sumMoney } from "@/lib/format";
export const Route = createFileRoute("/_authenticated/people/")({
    validateSearch: z.object({ q: z.string().optional(), status: z.string().optional() }),
    head: () => ({
        meta: [
            { title: "People — Srinivasa Finances" },
            { name: "description", content: "Everyone you lend to or borrow from, with their balances." },
            { property: "og:title", content: "People — Srinivasa Finances" },
            { property: "og:description", content: "Everyone you lend to or borrow from, with their balances." },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary" },
        ],
    }),
    component: PeoplePage,
});
function PeoplePage() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const [adding, setAdding] = useState(false);
    const people = useQuery({ queryKey: ["people"], queryFn: fetchPeople });
    const loans = useQuery({ queryKey: ["loans"], queryFn: () => fetchLoans() });
    const q = (search.q ?? "").trim().toLowerCase();
    const rows = (people.data ?? []).filter((p) => (!search.status || p.status === search.status) && (q === "" || p.fullName.toLowerCase().includes(q) || p.phone.includes(q) || personCode(p.personNo).toLowerCase().includes(q)));
    const balance = (personId, type) => sumMoney((loans.data ?? []).filter((l) => l.personId === personId && l.loanType === type).map((l) => l.outstandingPrincipal + l.interestPending));
    const count = (personId) => (loans.data ?? []).filter((l) => l.personId === personId).length;
    return (<>
      <PageHeader title="People" description="One record per person, for lending and borrowing alike." actions={<Button onClick={() => setAdding(true)}><UserPlus aria-hidden/> Add person</Button>}/>
      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" aria-hidden/>
          <Input aria-label="Search people" placeholder="Search by name, phone or ID" className="bg-card pl-9" value={search.q ?? ""} onChange={(e) => void navigate({ to: ".", search: (prev) => ({ ...prev, q: e.target.value || undefined }), replace: true })}/>
        </div>
        <NativeSelect aria-label="Status" value={search.status ?? ""} onChange={(e) => void navigate({ to: ".", search: (prev) => ({ ...prev, status: e.target.value || undefined }) })}>
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </NativeSelect>
      </div>
      {people.isPending ? <Loading /> : people.isError ? <ErrorState error={people.error} onRetry={() => void people.refetch()}/> : people.data.length === 0 ? (<Empty title="No people yet" text="Add the people you lend to or borrow from. Each person is added once, even if they are on both sides." action={<Button onClick={() => setAdding(true)}>Add person</Button>}/>) : rows.length === 0 ? <Empty title="No one matches" text="Try a different search or status."/> : (<Panel>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead><TableHead>Name</TableHead><TableHead>Phone</TableHead><TableHead>Registered</TableHead>
                <TableHead className="text-right">Loans</TableHead><TableHead className="text-right">They owe me</TableHead><TableHead className="text-right">I owe them</TableHead><TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => (<TableRow key={p.id}>
                  <TableCell className="num text-muted-foreground">{personCode(p.personNo)}</TableCell>
                  <TableCell><Link to="/people/$personId" params={{ personId: p.id }} className="font-medium text-primary underline-offset-4 hover:underline">{p.fullName}</Link></TableCell>
                  <TableCell className="num">{p.phone || "—"}</TableCell>
                  <TableCell>{formatDate(p.registrationDate)}</TableCell>
                  <TableCell className="num text-right">{count(p.id)}</TableCell>
                  <TableCell className="text-right"><Money value={balance(p.id, "GIVEN")} tone="receivable"/></TableCell>
                  <TableCell className="text-right"><Money value={balance(p.id, "TAKEN")} tone="payable"/></TableCell>
                  <TableCell><StatusBadge status={p.status}/></TableCell>
                </TableRow>))}
            </TableBody>
          </Table>
        </Panel>)}
      <PersonDialog open={adding} onOpenChange={setAdding}/>
    </>);
}
