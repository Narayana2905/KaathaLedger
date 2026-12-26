const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
export const formatINR = (value) => inr.format(value ?? 0);
export const formatAmount = (value) => plain.format(value ?? 0);
export function formatDate(value) {
    if (!value)
        return "—";
    const d = new Date(`${value.slice(0, 10)}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? "—" : dateFmt.format(d);
}
export function formatMonth(value) {
    return monthFmt.format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}
export const loanCode = (no) => `L-${String(no).padStart(4, "0")}`;
export const personCode = (no) => `P-${String(no).padStart(4, "0")}`;
/** Adds money values without floating-point drift (works in paise). */
export function sumMoney(values) {
    return values.reduce((total, v) => total + Math.round(v * 100), 0) / 100;
}
export const PAYMENT_MODES = [
    { value: "CASH", label: "Cash" },
    { value: "BANK_TRANSFER", label: "Bank transfer" },
    { value: "UPI", label: "UPI" },
    { value: "CHEQUE", label: "Cheque" },
    { value: "OTHER", label: "Other" },
];
export const modeLabel = (mode) => PAYMENT_MODES.find((m) => m.value === mode)?.label ?? mode;
export const ENTRY_TYPES = {
    LOAN_DISBURSEMENT: "Loan given",
    LOAN_RECEIVED: "Loan taken",
    PRINCIPAL_REPAYMENT: "Principal repaid",
    PRINCIPAL_RECEIVED: "Principal received",
    INTEREST_CALCULATED: "Interest calculated",
    INTEREST_RECEIVED: "Interest received",
    INTEREST_PAID: "Interest paid",
    LOAN_CLOSURE: "Loan closed",
    ADJUSTMENT: "Adjustment",
};
export const entryTypeLabel = (type) => ENTRY_TYPES[type] ?? type;
export function errorMessage(error) {
    if (error instanceof Error)
        return error.message;
    if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
        return error.message;
    }
    return "Something went wrong. Please try again.";
}
