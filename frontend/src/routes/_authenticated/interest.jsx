import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { z } from "zod";
import { Empty, ErrorState, InfiniteListFooter, Loading, NativeSelect, PageHeader, Panel } from "@/components/common";
import { CyclesTable } from "@/components/cycles-table";
import { PersonSelect } from "@/components/person-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCalculateInterest } from "@/hooks/use-calculate-interest";
import { useLoadMore } from "@/hooks/use-load-more";
import { fetchCyclesPage, fetchPeople } from "@/lib/data";
export const Route = createFileRoute("/_authenticated/interest")({
    validateSearch: z.object({
        status: z.string().optional(), type: z.string().optional(), person: z.string().optional(),
        from: z.string().optional(), to: z.string().optional(),
    }),
    head: () => ({
        meta: [
            { title: "Interest — Srinivasa Finances" },
            { name: "description", content: "Monthly interest cycles: what is calculated, what is settled and what is still pending." },
            { property: "og:title", content: "Interest — Srinivasa Finances" },
            { property: "og:description", content: "Monthly interest cycles: what is calculated, what is settled and what is still pending." },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary" },
        ],
    }),
    component: InterestPage,
});
const PAGE_SIZE = 10;
const STATUSES = ["OPEN", "PENDING", "PARTIALLY_SETTLED", "FULLY_SETTLED"];
function InterestPage() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const status = STATUSES.find((s) => s === search.status);
    const filter = {
        status, loanType: search.type === "GIVEN" || search.type === "TAKEN" ? search.type : undefined,
        personId: search.person, from: search.from, to: search.to,
    };
    const cycles = useInfiniteQuery({
        queryKey: ["cycles", "infinite", filter],
        queryFn: ({ pageParam }) => fetchCyclesPage(filter, pageParam, PAGE_SIZE),
        initialPageParam: 1,
        getNextPageParam: (lastPage, pages) => {
            const loaded = pages.reduce((total, page) => total + page.rows.length, 0);
            return lastPage.rows.length > 0 && loaded < lastPage.count ? pages.length + 1 : undefined;
        },
    });
    const rows = cycles.data?.pages.flatMap((page) => page.rows) ?? [];
    const total = cycles.data?.pages.at(-1)?.count ?? 0;
    const loadMoreRef = useLoadMore({ hasNextPage: cycles.hasNextPage, isFetchingNextPage: cycles.isFetchingNextPage, fetchNextPage: cycles.fetchNextPage });
    const people = useQuery({ queryKey: ["people"], queryFn: fetchPeople });
    const calc = useCalculateInterest();
    const set = (key, value) => void navigate({ to: ".", search: (prev) => ({ ...prev, [key]: value || undefined }) });
    const filtered = Boolean(search.status ?? search.type ?? search.person ?? search.from ?? search.to);
    return (<>
      <PageHeader title="Interest" description="Calculated interest stays pending until you record that it was actually received or paid." actions={<Button onClick={() => calc.mutate()} disabled={calc.isPending}><RefreshCw className={calc.isPending ? "animate-spin" : ""} aria-hidden/> {calc.isPending ? "Calculating…" : "Calculate interest due"}</Button>}/>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="grid gap-1.5"><Label htmlFor="i-status">Settlement status</Label>
          <NativeSelect id="i-status" value={search.status ?? ""} onChange={(e) => set("status", e.target.value)}>
            <option value="">Any status</option><option value="OPEN">Not fully settled</option><option value="PENDING">Pending</option>
            <option value="PARTIALLY_SETTLED">Partly settled</option><option value="FULLY_SETTLED">Settled</option>
          </NativeSelect>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="i-type">Loan type</Label>
          <NativeSelect id="i-type" value={search.type ?? ""} onChange={(e) => set("type", e.target.value)}>
            <option value="">Given and taken</option><option value="GIVEN">Given (to collect)</option><option value="TAKEN">Taken (to pay)</option>
          </NativeSelect>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="i-person">Person</Label>
          <PersonSelect id="i-person" value={search.person ?? ""} people={people.data ?? []} onChange={(value) => set("person", value)}/>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="i-from">Cycle ends from</Label><Input id="i-from" type="date" className="bg-card" value={search.from ?? ""} onChange={(e) => set("from", e.target.value)}/></div>
        <div className="grid gap-1.5"><Label htmlFor="i-to">Cycle ends to</Label><Input id="i-to" type="date" className="bg-card" value={search.to ?? ""} onChange={(e) => set("to", e.target.value)}/></div>
      </div>
      {cycles.isPending ? <Loading /> : cycles.isError && !cycles.data ? <ErrorState error={cycles.error} onRetry={() => void cycles.refetch()}/> : rows.length === 0 ? (<Empty title={filtered ? "No interest cycle matches" : "No interest calculated yet"} text={filtered ? "Change the filters to see more." : "Once a loan's monthly cycle has ended, use Calculate interest due to create its interest entry."}/>) : (<Panel>
          <CyclesTable cycles={rows} showLoan loadMoreRef={loadMoreRef}/>
          <InfiniteListFooter loaded={rows.length} total={total} isLoading={cycles.isFetchingNextPage} error={cycles.isError ? cycles.error : null} onRetry={() => void cycles.fetchNextPage()}/>
        </Panel>)}
    </>);
}
