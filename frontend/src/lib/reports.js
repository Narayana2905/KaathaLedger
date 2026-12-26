// Builds each report as plain columns + rows, so the screen, the PDF and the Excel file all show the same data.
import { fetchCycles, fetchLedger, fetchLoans, fetchMonthly } from "@/lib/data";
import { daysBetween, todayInIndia } from "@/lib/engine/dates";
import { entryTypeLabel, formatDate, formatMonth, loanCode, sumMoney } from "@/lib/format";
export const REPORTS = [
    { id: "interest-receivable", label: "Monthly interest receivable", needs: "none" },
    { id: "interest-payable", label: "Monthly interest payable", needs: "none" },
    { id: "pending-collection", label: "Pending interest collection", needs: "none" },
    { id: "pending-payment", label: "Pending interest payment", needs: "none" },
    { id: "principal-outstanding", label: "Principal outstanding", needs: "none" },
    { id: "loan-statement", label: "Individual loan statement", needs: "loan" },
    { id: "person-statement", label: "Person financial statement", needs: "person" },
    { id: "cash-flow", label: "Monthly cash flow", needs: "none" },
    { id: "yearly-summary", label: "Yearly financial summary", needs: "none" },
    { id: "ledger", label: "Complete transaction ledger", needs: "none" },
];
const col = (key, label, type = "text") => ({ key, label, type });
const range = (p) => p.from || p.to ? `${p.from ? formatDate(p.from) : "Start"} to ${p.to ? formatDate(p.to) : "today"}` : "All dates";
function totalsFor(columns, rows, label = "Total") {
    if (rows.length === 0)
        return null;
    const out = {};
    columns.forEach((c, i) => {
        if (c.type === "money")
            out[c.key] = sumMoney(rows.map((r) => Number(r[c.key] ?? 0)));
        else
            out[c.key] = i === 0 ? label : "";
    });
    return out;
}
async function monthlyInterest(type, p) {
    const cycles = await fetchCycles({ loanType: type, from: p.from, to: p.to });
    const settledLabel = type === "GIVEN" ? "Received" : "Paid";
    const columns = [col("month", "Month"), col("cycles", "Cycles", "number"), col("calculated", "Interest calculated", "money"), col("settled", settledLabel, "money"), col("pending", "Pending", "money")];
    const byMonth = new Map();
    for (const c of cycles) {
        const key = `${c.cycleEnd.slice(0, 7)}-01`;
        byMonth.set(key, [...(byMonth.get(key) ?? []), c]);
    }
    const rows = [...byMonth.entries()].toSorted(([a], [b]) => a.localeCompare(b)).map(([month, list]) => ({
        month: formatMonth(month), cycles: list.length, calculated: sumMoney(list.map((c) => c.interest)),
        settled: sumMoney(list.map((c) => c.settled)), pending: sumMoney(list.map((c) => c.outstanding)),
    }));
    return { title: type === "GIVEN" ? "Monthly interest receivable" : "Monthly interest payable", subtitle: `Cycles ending ${range(p)}`, columns, rows, totals: totalsFor(columns, rows) };
}
async function pendingInterest(type, p) {
    const cycles = await fetchCycles({ loanType: type, status: "OPEN", from: p.from, to: p.to });
    const today = todayInIndia();
    const columns = [col("loan", "Loan"), col("person", "Person"), col("cycle", "Interest cycle"), col("calculated", "Calculated", "money"), col("settled", type === "GIVEN" ? "Received" : "Paid", "money"), col("pending", "Pending", "money"), col("age", "Days since cycle end", "number")];
    const rows = cycles.toReversed().map((c) => ({
        loan: loanCode(c.loanNo), person: c.personName, cycle: `${formatDate(c.cycleStart)} – ${formatDate(c.cycleEnd)}`,
        calculated: c.interest, settled: c.settled, pending: c.outstanding, age: Math.max(0, daysBetween(c.cycleEnd, today)),
    }));
    return { title: type === "GIVEN" ? "Pending interest collection" : "Pending interest payment", subtitle: `Cycles ending ${range(p)}`, columns, rows, totals: totalsFor(columns, rows) };
}
async function principalOutstanding() {
    const loans = (await fetchLoans()).filter((l) => l.outstandingPrincipal > 0);
    const columns = [col("loan", "Loan"), col("person", "Person"), col("type", "Type"), col("date", "Loan date"), col("rate", "Rate % / month", "number"), col("original", "Original principal", "money"), col("receivable", "Receivable", "money"), col("payable", "Payable", "money")];
    const rows = loans.toReversed().map((l) => ({
        loan: loanCode(l.loanNo), person: l.personName, type: l.loanType === "GIVEN" ? "Given" : "Taken", date: formatDate(l.loanDate), rate: l.interestRate,
        original: l.originalPrincipal, receivable: l.loanType === "GIVEN" ? l.outstandingPrincipal : 0, payable: l.loanType === "TAKEN" ? l.outstandingPrincipal : 0,
    }));
    return { title: "Principal outstanding", subtitle: `As of ${formatDate(todayInIndia())}`, columns, rows, totals: totalsFor(columns, rows) };
}
function ledgerRows(entries) {
    return entries.toReversed().map((e) => ({
        no: e.entryNo, date: formatDate(e.entryDate), loan: loanCode(e.loanNo), person: e.personName, type: entryTypeLabel(e.entryType), description: e.description,
        moneyIn: e.direction === "IN" ? e.amount : 0, moneyOut: e.direction === "OUT" ? e.amount : 0, accrued: e.entryType === "INTEREST_CALCULATED" ? e.amount : 0,
    }));
}
const LEDGER_COLUMNS = [col("no", "No.", "number"), col("date", "Date"), col("loan", "Loan"), col("person", "Person"), col("type", "Type"), col("description", "Description"), col("moneyIn", "Money in", "money"), col("moneyOut", "Money out", "money"), col("accrued", "Interest calculated", "money")];
async function ledgerReport(title, p, label) {
    const rows = ledgerRows(await fetchLedger({ from: p.from, to: p.to, loanId: p.loanId, personId: p.personId }));
    return { title, subtitle: `${label}${label ? " · " : ""}${range(p)}`, columns: LEDGER_COLUMNS, rows, totals: totalsFor(LEDGER_COLUMNS, rows) };
}
const inRange = (month, p) => (!p.from || month >= `${p.from.slice(0, 7)}-01`) && (!p.to || month <= p.to);
async function cashFlow(p) {
    const monthly = (await fetchMonthly()).filter((m) => inRange(m.month, p) && m.direction !== "NONE");
    const columns = [col("month", "Month"), col("principalIn", "Principal in", "money"), col("interestIn", "Interest in", "money"), col("otherIn", "Adjustments in", "money"), col("principalOut", "Principal out", "money"), col("interestOut", "Interest out", "money"), col("otherOut", "Adjustments out", "money"), col("net", "Net cash flow", "money")];
    const months = [...new Set(monthly.map((m) => m.month))].toSorted();
    const rows = months.map((month) => {
        const pick = (dir, types) => sumMoney(monthly.filter((m) => m.month === month && m.direction === dir && types.includes(m.entryType)).map((m) => m.total));
        const r = {
            principalIn: pick("IN", ["LOAN_RECEIVED", "PRINCIPAL_RECEIVED"]), interestIn: pick("IN", ["INTEREST_RECEIVED"]), otherIn: pick("IN", ["ADJUSTMENT"]),
            principalOut: pick("OUT", ["LOAN_DISBURSEMENT", "PRINCIPAL_REPAYMENT"]), interestOut: pick("OUT", ["INTEREST_PAID"]), otherOut: pick("OUT", ["ADJUSTMENT"]),
        };
        return { month: formatMonth(month), ...r, net: sumMoney([r.principalIn, r.interestIn, r.otherIn, -r.principalOut, -r.interestOut, -r.otherOut]) };
    });
    return { title: "Monthly cash flow", subtitle: range(p), columns, rows, totals: totalsFor(columns, rows) };
}
async function yearly(p) {
    const monthly = (await fetchMonthly()).filter((m) => inRange(m.month, p));
    const columns = [col("year", "Year"), col("lent", "Lent", "money"), col("principalReceived", "Principal received", "money"), col("interestEarned", "Interest earned", "money"), col("interestReceived", "Interest received", "money"), col("borrowed", "Borrowed", "money"), col("principalRepaid", "Principal repaid", "money"), col("interestCharged", "Interest charged", "money"), col("interestPaid", "Interest paid", "money")];
    const years = [...new Set(monthly.map((m) => m.month.slice(0, 4)))].toSorted();
    const rows = years.map((year) => {
        const pick = (type, loanType) => sumMoney(monthly.filter((m) => m.month.startsWith(year) && m.entryType === type && (!loanType || m.loanType === loanType)).map((m) => m.total));
        return {
            year, lent: pick("LOAN_DISBURSEMENT"), principalReceived: pick("PRINCIPAL_RECEIVED"), interestEarned: pick("INTEREST_CALCULATED", "GIVEN"), interestReceived: pick("INTEREST_RECEIVED"),
            borrowed: pick("LOAN_RECEIVED"), principalRepaid: pick("PRINCIPAL_REPAYMENT"), interestCharged: pick("INTEREST_CALCULATED", "TAKEN"), interestPaid: pick("INTEREST_PAID"),
        };
    });
    return { title: "Yearly financial summary", subtitle: `${range(p)} · reversals appear as adjustments in the ledger`, columns, rows, totals: totalsFor(columns, rows) };
}
export async function buildReport(id, p, label) {
    switch (id) {
        case "interest-receivable": return monthlyInterest("GIVEN", p);
        case "interest-payable": return monthlyInterest("TAKEN", p);
        case "pending-collection": return pendingInterest("GIVEN", p);
        case "pending-payment": return pendingInterest("TAKEN", p);
        case "principal-outstanding": return principalOutstanding();
        case "loan-statement": return ledgerReport("Loan statement", { ...p, personId: undefined }, label);
        case "person-statement": return ledgerReport("Person financial statement", { ...p, loanId: undefined }, label);
        case "cash-flow": return cashFlow(p);
        case "yearly-summary": return yearly(p);
        case "ledger": return ledgerReport("Complete transaction ledger", { from: p.from, to: p.to }, "");
    }
}
