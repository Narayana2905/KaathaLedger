import { Link } from "@tanstack/react-router";
import { AlertCircle, Inbox, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage, formatINR, loanCode } from "@/lib/format";
import { cn } from "@/lib/utils";
export function PageHeader({ title, description, actions }) {
    return (<header className="mb-6 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-3xl font-medium">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>);
}
export function Money({ value, className, tone }) {
    return (<span className={cn("num whitespace-nowrap", tone === "receivable" && "text-receivable", tone === "payable" && "text-payable", tone === "muted" && "text-muted-foreground", className)}>
      {formatINR(value)}
    </span>);
}
export function Stat({ label, value, hint, tone }) {
    return (<div className="min-w-0 rounded-lg border bg-card p-3 [container-type:inline-size] sm:p-4">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className={cn("num mt-2 whitespace-nowrap font-sans text-[clamp(0.75rem,7cqi,1.5rem)] leading-tight", tone === "receivable" && "text-receivable", tone === "payable" && "text-payable")}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>);
}
export function TypeBadge({ type }) {
    return (<span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", type === "GIVEN" ? "bg-receivable-soft text-receivable" : "bg-payable-soft text-payable")}>
      {type === "GIVEN" ? "Given" : "Taken"}
    </span>);
}
const STATUS_LABEL = {
    PENDING: "Pending", PARTIALLY_SETTLED: "Partly settled", FULLY_SETTLED: "Settled", ACTIVE: "Active", CLOSED: "Inactive", INACTIVE: "Inactive",
};
export function StatusBadge({ status }) {
    const cls = status === "PENDING" ? "bg-warning-soft text-warning"
        : status === "PARTIALLY_SETTLED" ? "bg-payable-soft text-payable"
            : status === "FULLY_SETTLED" || status === "ACTIVE" ? "bg-receivable-soft text-receivable"
                : "bg-muted text-muted-foreground";
    return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", cls)}>{STATUS_LABEL[status]}</span>;
}
export function LoanLink({ id, loanNo }) {
    return (<Link to="/loans/$loanId" params={{ loanId: id }} className="num font-medium text-primary underline-offset-4 hover:underline">
      {loanCode(loanNo)}
    </Link>);
}
export function Loading({ label = "Loading…" }) {
    return (<div role="status" className="flex items-center justify-center gap-2 py-14 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden/> {label}
    </div>);
}
export function ErrorState({ error, onRetry }) {
    return (<div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-10 text-center">
      <AlertCircle className="size-6 text-destructive" aria-hidden/>
      <p className="text-sm">Could not load this. {errorMessage(error)}</p>
      {onRetry && <Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>}
    </div>);
}
export function Empty({ title, text, action }) {
    return (<div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-12 text-center">
      <Inbox className="size-6 text-muted-foreground" aria-hidden/>
      <p className="font-medium">{title}</p>
      {text && <p className="max-w-md text-sm text-muted-foreground">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>);
}
export function Panel({ title, action, children, className }) {
    return (<section className={cn("rounded-lg border bg-card", className)}>
      {(title || action) && (<div className="flex items-center justify-between gap-3 border-b px-4 py-3">
          {title && <h2 className="text-lg font-medium">{title}</h2>}
          {action}
        </div>)}
      {children}
    </section>);
}
export function NativeSelect({ className, ...props }) {
    return (<select className={cn("h-9 w-full rounded-md border border-input bg-card px-3 text-sm shadow-xs focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-hidden disabled:opacity-50", className)} {...props}/>);
}
export function Pager({ page, pageSize, count, onPage }) {
    const pages = Math.max(1, Math.ceil(count / pageSize));
    if (count <= pageSize)
        return null;
    return (<div className="flex items-center justify-between gap-3 border-t px-4 py-3 text-sm">
      <span className="text-muted-foreground">
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, count)} of {count}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>);
}
export function InfiniteListFooter({ loaded, total, isLoading, error, onRetry }) {
    return (<div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground">
      <span>{loaded} of {total} loaded</span>
      {error ? (<div className="flex items-center gap-2">
          <span role="alert" className="text-destructive">Could not load more.</span>
          <Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>
        </div>) : isLoading ? (<span role="status" className="inline-flex items-center gap-2"><Loader2 className="size-4 animate-spin" aria-hidden/> Loading more…</span>) : loaded < total ? <span>Scroll down for more</span> : <span>All records loaded</span>}
    </div>);
}
