import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { FileBarChart } from "lucide-react";
import { z } from "zod";
import { Empty, ErrorState, InfiniteListFooter, Loading, NativeSelect, PageHeader, Panel } from "@/components/common";
import { LedgerTable } from "@/components/ledger-table";
import { PersonSelect } from "@/components/person-select";
import { useLoadMore } from "@/hooks/use-load-more";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchLedgerPage, fetchPeople } from "@/lib/data";
import { ENTRY_TYPES } from "@/lib/format";
export const Route = createFileRoute("/_authenticated/ledger")({
    validateSearch: z.object({
        type: z.string().optional(), loanType: z.string().optional(), person: z.string().optional(),
        from: z.string().optional(), to: z.string().optional(),
    }),
    head: () => ({
        meta: [
            { title: "Ledger — Srinivasa Finances" },
            { name: "description", content: "The permanent record of every loan, repayment and interest entry." },
            { property: "og:title", content: "Ledger — Srinivasa Finances" },
            { property: "og:description", content: "The permanent record of every loan, repayment and interest entry." },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary" },
        ],
    }),
    component: LedgerPage,
});
const PAGE_SIZE = 10;
function LedgerPage() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const filter = {
        entryType: search.type, loanType: search.loanType === "GIVEN" || search.loanType === "TAKEN" ? search.loanType : undefined,
        personId: search.person, from: search.from, to: search.to,
    };
    const ledger = useInfiniteQuery({
        queryKey: ["ledger", "infinite", filter],
        queryFn: ({ pageParam }) => fetchLedgerPage(filter, pageParam, PAGE_SIZE),
        initialPageParam: 1,
        getNextPageParam: (lastPage, pages) => {
            const loaded = pages.reduce((total, page) => total + page.rows.length, 0);
            return lastPage.rows.length > 0 && loaded < lastPage.count ? pages.length + 1 : undefined;
        },
    });
    const rows = ledger.data?.pages.flatMap((page) => page.rows) ?? [];
    const total = ledger.data?.pages.at(-1)?.count ?? 0;
    const loadMoreRef = useLoadMore({ hasNextPage: ledger.hasNextPage, isFetchingNextPage: ledger.isFetchingNextPage, fetchNextPage: ledger.fetchNextPage });
    const people = useQuery({ queryKey: ["people"], queryFn: fetchPeople });
    const set = (key, value) => void navigate({ to: ".", search: (prev) => ({ ...prev, [key]: value || undefined }) });
    const filtered = Boolean(search.type ?? search.loanType ?? search.person ?? search.from ?? search.to);
    return (<>
      <PageHeader title="Ledger" description="Every money event, in order. Entries are never edited or deleted; corrections appear as adjustments." actions={<Button variant="outline" asChild><Link to="/reports" search={{ report: "ledger", from: search.from, to: search.to }}><FileBarChart aria-hidden/> Export</Link></Button>}/>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="grid gap-1.5"><Label htmlFor="l-type">Entry type</Label>
          <NativeSelect id="l-type" value={search.type ?? ""} onChange={(e) => set("type", e.target.value)}>
            <option value="">All types</option>
            {Object.entries(ENTRY_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </NativeSelect>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="l-loan">Loan type</Label>
          <NativeSelect id="l-loan" value={search.loanType ?? ""} onChange={(e) => set("loanType", e.target.value)}>
            <option value="">Given and taken</option><option value="GIVEN">Given</option><option value="TAKEN">Taken</option>
          </NativeSelect>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="l-person">Person</Label>
          <PersonSelect id="l-person" value={search.person ?? ""} people={people.data ?? []} onChange={(value) => set("person", value)}/>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="l-from">From</Label><Input id="l-from" type="date" className="bg-card" value={search.from ?? ""} onChange={(e) => set("from", e.target.value)}/></div>
        <div className="grid gap-1.5"><Label htmlFor="l-to">To</Label><Input id="l-to" type="date" className="bg-card" value={search.to ?? ""} onChange={(e) => set("to", e.target.value)}/></div>
      </div>
      {ledger.isPending ? <Loading /> : ledger.isError && !ledger.data ? <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()}/> : rows.length === 0 ? (<Empty title={filtered ? "No entry matches" : "The ledger is empty"} text={filtered ? "Change the filters to see more." : "Entries appear here as you create loans and record payments."}/>) : (<Panel>
          <LedgerTable entries={rows} loadMoreRef={loadMoreRef}/>
          <InfiniteListFooter loaded={rows.length} total={total} isLoading={ledger.isFetchingNextPage} error={ledger.isError ? ledger.error : null} onRetry={() => void ledger.fetchNextPage()}/>
        </Panel>)}
    </>);
}
