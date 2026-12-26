// Reads the rows of the "old loans" sheet and checks each one before anything is saved. Pure: no database access.
import Decimal from "decimal.js";
import { isValidMobileNumber, MOBILE_NUMBER_ERROR } from "@/lib/mobile-number";
export const MAX_REPAYMENTS = 3;
export const MAX_ROWS = 500;
const REPAYMENT_NOS = Array.from({ length: MAX_REPAYMENTS }, (_, i) => i + 1);
export const IMPORT_COLUMNS = [
    "Person name", "Phone", "Given or Taken", "Loan date", "Principal amount", "Interest % per month",
    ...REPAYMENT_NOS.flatMap((n) => [`Repayment ${n} amount`, `Repayment ${n} date`]),
    "Interest settled up to", "Remarks",
];
const REQUIRED = ["Person name", "Given or Taken", "Loan date", "Principal amount", "Interest % per month"];
const norm = (v) => (v instanceof Date ? "" : String(v ?? "").trim().toLowerCase().replaceAll(/\s+/g, " "));
const isEmpty = (v) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
const pad = (n) => String(n).padStart(2, "0");
function iso(y, m, d) {
    const date = new Date(Date.UTC(y, m - 1, d));
    if (y < 1900 || date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d)
        return null;
    return `${y}-${pad(m)}-${pad(d)}`;
}
/** A date cell as YYYY-MM-DD. Typed dates are read day first (15/03/2025). Returns null when it is not a real date. */
export function cellToDate(v) {
    if (v instanceof Date)
        return Number.isNaN(v.getTime()) ? null : iso(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
    if (typeof v === "number") {
        if (!Number.isInteger(v) || v < 1 || v > 100_000)
            return null;
        const d = new Date(Math.round((v - 25_569) * 86_400_000));
        return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
    if (typeof v !== "string")
        return null;
    const text = v.trim();
    const ymd = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
    if (ymd)
        return iso(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
    const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
    return dmy ? iso(Number(dmy[3]), Number(dmy[2]), Number(dmy[1])) : null;
}
/** A money cell as a number with at most two decimals, or null when it is not a valid amount. */
export function cellToAmount(v) {
    const text = typeof v === "number" ? String(v) : typeof v === "string" ? v.replaceAll(/[₹,\s]/g, "") : "";
    if (!/^\d+(\.\d+)?$/.test(text))
        return null;
    const d = new Decimal(text);
    return d.decimalPlaces() <= 2 ? d.toNumber() : null;
}
function loanTypeOf(v) {
    const t = norm(v);
    return t === "given" || t === "g" ? "GIVEN" : t === "taken" || t === "t" ? "TAKEN" : null;
}
function parseRow(at, rowNo, today) {
    const errors = [];
    const fullName = String(at("Person name") ?? "").trim();
    const phone = String(at("Phone") ?? "").trim();
    const type = loanTypeOf(at("Given or Taken"));
    const loanDate = cellToDate(at("Loan date"));
    const amount = cellToAmount(at("Principal amount"));
    const rateCell = at("Interest % per month");
    const rate = typeof rateCell === "number" ? rateCell : typeof rateCell === "string" && rateCell.trim() !== "" ? Number(rateCell.replace("%", "")) : Number.NaN;
    if (fullName === "")
        errors.push("Person name is missing.");
    if (!isValidMobileNumber(phone))
        errors.push(MOBILE_NUMBER_ERROR);
    if (type === null)
        errors.push("Write Given or Taken.");
    if (loanDate === null)
        errors.push("Loan date is missing or not a date (use 15/03/2025).");
    else if (loanDate > today)
        errors.push("Loan date is in the future.");
    if (amount === null || amount <= 0)
        errors.push("Principal amount must be more than zero, with at most two decimals.");
    if (!Number.isFinite(rate) || rate < 0 || rate > 100)
        errors.push("Interest % per month must be between 0 and 100.");
    const repayments = [];
    for (const n of REPAYMENT_NOS) {
        const a = at(`Repayment ${n} amount`);
        const d = at(`Repayment ${n} date`);
        if (isEmpty(a) && isEmpty(d))
            continue;
        const value = cellToAmount(a);
        const date = cellToDate(d);
        if (value === null || value <= 0)
            errors.push(`Repayment ${n} amount is missing or not valid.`);
        else if (date === null)
            errors.push(`Repayment ${n} date is missing or not a date.`);
        else if (date > today)
            errors.push(`Repayment ${n} date is in the future.`);
        else if (loanDate !== null && date < loanDate)
            errors.push(`Repayment ${n} is dated before the loan date.`);
        else
            repayments.push({ amount: value, date });
    }
    const repaid = repayments.reduce((sum, r) => sum.plus(r.amount), new Decimal(0));
    if (amount !== null && repaid.greaterThan(amount))
        errors.push("Repayments add up to more than the principal amount.");
    const settledCell = at("Interest settled up to");
    const settledUpTo = isEmpty(settledCell) ? null : cellToDate(settledCell);
    if (!isEmpty(settledCell) && settledUpTo === null)
        errors.push("Interest settled up to is not a date.");
    else if (settledUpTo !== null && settledUpTo > today)
        errors.push("Interest settled up to is in the future.");
    else if (settledUpTo !== null && loanDate !== null && settledUpTo < loanDate)
        errors.push("Interest settled up to is before the loan date.");
    return {
        rowNo, fullName, phone, loanType: type ?? "GIVEN", loanDate: loanDate ?? "", amount: amount ?? 0, rate: Number.isFinite(rate) ? rate : 0,
        repayments: repayments.toSorted((a, b) => a.date.localeCompare(b.date)), settledUpTo,
        remarks: String(at("Remarks") ?? "").trim().slice(0, 500), errors,
    };
}
/** Turns the sheet (first row = column titles) into checked rows. `problem` is set when the sheet itself cannot be used. */
export function parseImportSheet(sheet, today) {
    const header = sheet[0] ?? [];
    const index = new Map();
    header.forEach((title, i) => { if (!index.has(norm(title)))
        index.set(norm(title), i); });
    const missing = REQUIRED.filter((title) => !index.has(norm(title)));
    if (missing.length > 0) {
        return { rows: [], problem: `This does not look like the old-loans sheet. Missing column: ${missing.join(", ")}. Download the sheet from this page and fill that one.` };
    }
    const rows = [];
    sheet.slice(1).forEach((cells, i) => {
        if (cells.every(isEmpty))
            return;
        const at = (title) => { const col = index.get(norm(title)); return col === undefined ? null : cells[col]; };
        rows.push(parseRow(at, i + 2, today));
    });
    if (rows.length === 0)
        return { rows, problem: "The sheet has no loans in it. Fill one loan per row below the titles." };
    if (rows.length > MAX_ROWS)
        return { rows: [], problem: `The sheet has ${rows.length} loans. Load at most ${MAX_ROWS} at a time.` };
    return { rows, problem: null };
}
