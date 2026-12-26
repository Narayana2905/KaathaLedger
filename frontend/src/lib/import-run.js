// Saves checked rows of the "old loans" sheet. Every money write goes through the same database functions as the forms.
import { supabase } from "@/integrations/supabase/client";
import { fetchCycles, fetchLoan } from "@/lib/data";
import { pendingUpTo } from "@/lib/engine/settle";
import { errorMessage, loanCode } from "@/lib/format";
import { IMPORT_COLUMNS } from "@/lib/import-rows";
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The person a row belongs to: "NEW" when nobody matches, "AMBIGUOUS" when several share the name and the row has no phone. */
export function matchPerson(row, people) {
    const named = people.filter((p) => same(p.fullName, row.fullName));
    const exact = named.find((p) => p.phone.trim() === row.phone);
    if (exact)
        return exact;
    if (row.phone !== "" || named.length === 0)
        return "NEW";
    return named.length === 1 && named[0] ? named[0] : "AMBIGUOUS";
}
/** The loan already in the ledger with the same person, type, date and amount, if any. */
export function findExistingLoan(row, people, loans) {
    const person = matchPerson(row, people);
    if (person === "NEW" || person === "AMBIGUOUS")
        return undefined;
    return loans.find((l) => l.personId === person.id && l.loanType === row.loanType && l.loanDate === row.loanDate && l.originalPrincipal === row.amount);
}
async function personFor(row, ctx) {
    const match = matchPerson(row, ctx.people);
    if (match === "AMBIGUOUS")
        throw new Error(`More than one person is named ${row.fullName}. Add the phone number in the sheet.`);
    if (match !== "NEW")
        return match;
    const res = await supabase.from("people").insert({ full_name: row.fullName, phone: row.phone }).select("*").single();
    if (res.error)
        throw new Error(res.error.message);
    const r = res.data;
    const person = {
        id: r.id, personNo: r.person_no, fullName: r.full_name, phone: r.phone, address: r.address, notes: r.notes,
        registrationDate: r.registration_date, status: r.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
    };
    ctx.people.push(person);
    return person;
}
async function finish(row, loanId, ctx) {
    for (const r of row.repayments) {
        const paid = await supabase.rpc("record_principal_payment", { p_loan_id: loanId, p_amount: r.amount, p_date: r.date, p_mode: "CASH", p_reference: "", p_remarks: "Earlier record" });
        if (paid.error)
            throw new Error(paid.error.message);
    }
    const calc = await ctx.calculate(loanId);
    const failed = calc.errors[0];
    if (failed)
        throw new Error(failed.message);
    let settled = 0;
    const settledUpTo = row.settledUpTo;
    if (settledUpTo) {
        const open = await fetchCycles({ loanId, status: "OPEN" });
        if (pendingUpTo(open, settledUpTo).count > 0) {
            const res = await supabase.rpc("mark_interest_paid", { p_cycle_ids: open.filter((c) => c.cycleEnd <= settledUpTo).map((c) => c.id), p_payment_date: settledUpTo });
            if (res.error)
                throw new Error(res.error.message);
            settled = res.data;
        }
    }
    const pending = calc.cyclesCreated - settled;
    return `${calc.cyclesCreated} month${calc.cyclesCreated === 1 ? "" : "s"} of interest calculated, ${settled} settled, ${pending} pending`;
}
/** Saves one row: person, loan, principal repayments, interest up to today, then interest already settled. */
export async function importRow(row, ctx) {
    let loanId;
    try {
        const existing = findExistingLoan(row, ctx.people, ctx.loans);
        if (existing)
            return { status: "SKIPPED", message: `Already in the ledger as ${loanCode(existing.loanNo)}`, loanId: existing.id, loanNo: existing.loanNo };
        const person = await personFor(row, ctx);
        const created = await supabase.rpc("create_loan", {
            p_person_id: person.id, p_loan_type: row.loanType, p_loan_date: row.loanDate, p_amount: row.amount, p_rate: row.rate,
            p_mode: "CASH", p_reference: "", p_remarks: row.remarks,
        });
        if (created.error)
            throw new Error(created.error.message);
        loanId = created.data;
    }
    catch (error) {
        return { status: "FAILED", message: errorMessage(error) };
    }
    let outcome;
    try {
        outcome = { status: "LOADED", message: await finish(row, loanId, ctx), loanId };
    }
    catch (error) {
        outcome = { status: "PARTIAL", message: `The loan was saved but not completed: ${errorMessage(error)} Open the loan to finish it.`, loanId };
    }
    const loan = await fetchLoan(loanId).catch(() => null);
    if (loan) {
        ctx.loans.push(loan);
        outcome.loanNo = loan.loanNo;
    }
    return outcome;
}
const NOTES = [
    "How to fill the Loans tab",
    "One loan per row. Do not change the titles in the first row.",
    "Person name: the same spelling for the same person. A person not yet in the ledger is added for you.",
    "Phone: optional. Needed only when two people have the same name.",
    "Given or Taken: write Given for money you lent, Taken for money you borrowed.",
    "Loan date: the real date of the loan, day first, for example 15/03/2025.",
    "Principal amount: the amount first given or taken, not what is left today.",
    "Interest % per month: for example 2.",
    "Repayment amount and date: principal already returned, with the real date of each payment. Leave empty if none. For more than three repayments, enter that loan by hand.",
    "Interest settled up to: interest is counted month by month from the loan date. Every month ending on or before this date is recorded as fully received or paid. The cutoff is also saved as the payment date; no separate interest payment or cash entry is added. For different actual payment dates, leave empty and mark the months paid on the loan page. Later months stay pending. Leave empty if no interest has been settled.",
    "A month whose interest was only partly paid: leave it pending here and record the part payment on the loan page afterwards.",
];
/** The empty sheet the user fills with old loans. */
export async function buildImportTemplate() {
    const { default: writeExcelFile } = await import("write-excel-file/browser");
    const titles = IMPORT_COLUMNS.map((c) => ({ value: c, type: String, fontWeight: "bold" }));
    return writeExcelFile([
        { sheet: "Loans", data: [titles], columns: IMPORT_COLUMNS.map(() => ({ width: 22 })), stickyRowsCount: 1 },
        { sheet: "How to fill", data: NOTES.map((n, i) => [{ value: n, type: String, ...(i === 0 ? { fontWeight: "bold" } : {}) }]), columns: [{ width: 140 }] },
    ]).toBlob();
}
/** Reads the first tab of an .xlsx file as rows of cells. */
export async function readImportFile(file) {
    const { readSheet } = await import("read-excel-file/browser");
    return readSheet(file);
}
