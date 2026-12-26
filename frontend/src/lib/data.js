// Read access to the finance data. Every query runs as the signed-in admin (row-level security applies).
import { supabase } from "@/integrations/supabase/client";
const PAGE = 1000;
const loanType = (v) => (v === "TAKEN" ? "TAKEN" : "GIVEN");
const cycleStatus = (v) => v === "FULLY_SETTLED" ? "FULLY_SETTLED" : v === "PARTIALLY_SETTLED" ? "PARTIALLY_SETTLED" : "PENDING";
function unwrap(res) {
    if (res.error)
        throw new Error(res.error.message);
    if (res.data === null)
        throw new Error("No data returned.");
    return res.data;
}
/** Reads every row of a query, page by page, so long lists are never cut short. */
async function readAll(page) {
    const out = [];
    for (;;) {
        const rows = unwrap(await page(out.length, out.length + PAGE - 1));
        out.push(...rows);
        if (rows.length === 0 || rows.length < PAGE)
            return out;
    }
}
const toPerson = (r) => ({
    id: r.id, personNo: r.person_no, fullName: r.full_name, phone: r.phone, address: r.address, notes: r.notes,
    registrationDate: r.registration_date, status: r.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
});
const toLoan = (r) => ({
    id: r.id ?? "", loanNo: r.loan_no ?? 0, personId: r.person_id ?? "", personName: r.person_name ?? "",
    loanType: loanType(r.loan_type), loanDate: r.loan_date ?? "", originalPrincipal: r.original_principal ?? 0,
    outstandingPrincipal: r.outstanding_principal ?? 0, interestRate: r.interest_rate ?? 0,
    status: r.status === "CLOSED" ? "CLOSED" : "ACTIVE", closedOn: r.closed_on, remarks: r.remarks ?? "",
    interestCalculated: r.interest_calculated ?? 0, interestSettled: r.interest_settled ?? 0,
    interestPending: r.interest_pending ?? 0, cyclesCount: r.cycles_count ?? 0, lastCycleEnd: r.last_cycle_end,
});
const toCycle = (r) => ({
    id: r.id ?? "", loanId: r.loan_id ?? "", loanNo: r.loan_no ?? 0, loanType: loanType(r.loan_type),
    personId: r.person_id ?? "", personName: r.person_name ?? "", cycleNo: r.cycle_no ?? 0,
    cycleStart: r.cycle_start ?? "", cycleEnd: r.cycle_end ?? "", days: r.days_in_cycle ?? 0,
    opening: r.opening_principal ?? 0, closing: r.closing_principal ?? 0, rate: r.interest_rate ?? 0,
    interest: r.interest_amount ?? 0, settled: r.settled_amount ?? 0, outstanding: r.outstanding_amount ?? 0,
    status: cycleStatus(r.status), breakdown: r.breakdown, paidDate: r.paid_date,
});
const toLedger = (r) => ({
    id: r.id ?? "", entryNo: r.entry_no ?? 0, loanId: r.loan_id ?? "", loanNo: r.loan_no ?? 0,
    loanType: loanType(r.loan_type), personId: r.person_id ?? "", personName: r.person_name ?? "",
    entryType: r.entry_type ?? "", entryDate: r.entry_date ?? "", amount: r.amount ?? 0,
    direction: r.direction === "IN" ? "IN" : r.direction === "OUT" ? "OUT" : "NONE",
    description: r.description ?? "", referenceId: r.reference_id, createdAt: r.created_at ?? "",
});
export async function fetchPeople() {
    const res = await fetch("/api/v1/people");
    if (!res.ok) throw new Error("Could not load people.");
    return (await res.json()).map(toPerson);
}
export async function fetchPerson(id) {
    const row = await supabase.from("people").select("*").eq("id", id).maybeSingle();
    if (row.error)
        throw new Error(row.error.message);
    return row.data ? toPerson(row.data) : null;
}
export async function fetchLoans(personId) {
    const rows = await readAll((from, to) => {
        let q = supabase.from("loan_overview").select("*");
        if (personId)
            q = q.eq("person_id", personId);
        return q.order("loan_no", { ascending: false }).range(from, to);
    });
    return rows.map(toLoan);
}
export async function fetchLoan(id) {
    const row = await supabase.from("loan_overview").select("*").eq("id", id).maybeSingle();
    if (row.error)
        throw new Error(row.error.message);
    return row.data ? toLoan(row.data) : null;
}
function cycleQuery(f, count) {
    let q = supabase.from("cycle_overview").select("*", count ? { count: "exact" } : {});
    if (f.status === "OPEN")
        q = q.in("status", ["PENDING", "PARTIALLY_SETTLED"]);
    else if (f.status)
        q = q.eq("status", f.status);
    if (f.loanType)
        q = q.eq("loan_type", f.loanType);
    if (f.personId)
        q = q.eq("person_id", f.personId);
    if (f.loanId)
        q = q.eq("loan_id", f.loanId);
    if (f.from)
        q = q.gte("cycle_end", f.from);
    if (f.to)
        q = q.lte("cycle_end", f.to);
    return q.order("cycle_end", { ascending: false }).order("id");
}
export async function fetchCyclesPage(f, page, pageSize) {
    const res = await cycleQuery(f, true).range((page - 1) * pageSize, page * pageSize - 1);
    if (res.error)
        throw new Error(res.error.message);
    return { rows: (res.data ?? []).map(toCycle), count: res.count ?? 0 };
}
export async function fetchCycles(f) {
    return (await readAll((from, to) => cycleQuery(f, false).range(from, to))).map(toCycle);
}
function ledgerQuery(f, count) {
    let q = supabase.from("ledger_overview").select("*", count ? { count: "exact" } : {});
    if (f.entryType)
        q = q.eq("entry_type", f.entryType);
    if (f.loanType)
        q = q.eq("loan_type", f.loanType);
    if (f.personId)
        q = q.eq("person_id", f.personId);
    if (f.loanId)
        q = q.eq("loan_id", f.loanId);
    if (f.from)
        q = q.gte("entry_date", f.from);
    if (f.to)
        q = q.lte("entry_date", f.to);
    return q.order("entry_date", { ascending: false }).order("entry_no", { ascending: false });
}
export async function fetchLedgerPage(f, page, pageSize) {
    const res = await ledgerQuery(f, true).range((page - 1) * pageSize, page * pageSize - 1);
    if (res.error)
        throw new Error(res.error.message);
    return { rows: (res.data ?? []).map(toLedger), count: res.count ?? 0 };
}
export async function fetchLedger(f) {
    return (await readAll((from, to) => ledgerQuery(f, false).range(from, to))).map(toLedger);
}
export async function fetchPrincipalTxns(loanId) {
    const rows = await readAll((from, to) => supabase.from("principal_transactions").select("*").eq("loan_id", loanId).order("payment_date").order("created_at").range(from, to));
    return rows.map((r) => ({
        id: r.id, loanId: r.loan_id, kind: r.kind === "DISBURSEMENT" ? "DISBURSEMENT" : r.kind === "REVERSAL" ? "REVERSAL" : "REPAYMENT",
        amount: r.amount, paymentDate: r.payment_date, paymentMode: r.payment_mode, referenceNo: r.reference_no,
        remarks: r.remarks, balanceAfter: r.balance_after, reversed: r.reversed_at !== null, createdAt: r.created_at,
    }));
}
export async function fetchSettlements(filter) {
    const rows = await readAll((from, to) => {
        let q = supabase.from("interest_settlements").select("*");
        if (filter.loanId)
            q = q.eq("loan_id", filter.loanId);
        if (filter.cycleId)
            q = q.eq("cycle_id", filter.cycleId);
        return q.order("payment_date").order("created_at").range(from, to);
    });
    return rows.map((r) => ({
        id: r.id, cycleId: r.cycle_id, loanId: r.loan_id, amount: r.amount, paymentDate: r.payment_date,
        paymentMode: r.payment_mode, referenceNo: r.reference_no, remarks: r.remarks,
        reversed: r.reversed_at !== null, isReversal: r.reverses_id !== null, createdAt: r.created_at,
    }));
}
const EMPTY_TOTALS = {
    totalPrincipal: 0, outstandingPrincipal: 0, interestCalculated: 0, interestSettled: 0, interestPending: 0,
    activeLoans: 0, closedLoans: 0,
};
export async function fetchTotals() {
    const rows = unwrap(await supabase.from("loan_type_totals").select("*"));
    const out = { GIVEN: { ...EMPTY_TOTALS }, TAKEN: { ...EMPTY_TOTALS } };
    for (const r of rows) {
        out[loanType(r.loan_type)] = {
            totalPrincipal: r.total_principal ?? 0, outstandingPrincipal: r.outstanding_principal ?? 0,
            interestCalculated: r.interest_calculated ?? 0, interestSettled: r.interest_settled ?? 0,
            interestPending: r.interest_pending ?? 0, activeLoans: r.active_loans ?? 0, closedLoans: r.closed_loans ?? 0,
        };
    }
    return out;
}
export async function fetchMonthly() {
    const rows = await readAll((from, to) => supabase.from("monthly_ledger_summary").select("*").order("month").order("loan_type").order("entry_type").order("direction").range(from, to));
    return rows.map((r) => ({
        month: r.month ?? "", loanType: loanType(r.loan_type), entryType: r.entry_type ?? "", direction: r.direction ?? "NONE",
        total: r.total_amount ?? 0, entries: r.entries ?? 0,
    }));
}
export async function fetchIsAdmin(userId) {
    return unwrap(await supabase.rpc("has_role", { _user_id: userId, _role: "admin" }));
}
const AUDIT_FIELDS = { loan_date: "Loan date", original_principal: "Original principal", interest_rate: "Interest rate", remarks: "Remarks", status: "Status", outstanding_principal: "Outstanding principal", closed_on: "Closed on" };
const text = (v) => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "");
const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
export async function fetchAudit(recordId) {
    const rows = unwrap(await supabase.from("audit_log").select("*").eq("record_id", recordId).order("created_at", { ascending: false }).limit(100));
    return rows.map((r) => {
        const before = isRecord(r.old_data) ? r.old_data : {};
        const after = isRecord(r.new_data) ? r.new_data : {};
        const changes = Object.entries(AUDIT_FIELDS)
            .filter(([key]) => r.action === "UPDATE" && text(before[key]) !== text(after[key]))
            .map(([key, field]) => ({ field, from: text(before[key]), to: text(after[key]) }));
        return { id: r.id, action: r.action, createdAt: r.created_at, changes };
    });
}
