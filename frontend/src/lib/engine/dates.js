// Calendar-date helpers. Dates are ISO strings (YYYY-MM-DD) and all maths is done in UTC,
// so a date never shifts with the viewer's timezone.
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;
export function isIsoDate(value) {
    const m = ISO.exec(value);
    if (!m)
        return false;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return d.toISOString().slice(0, 10) === value;
}
function toUtc(value) {
    if (!isIsoDate(value))
        throw new RangeError(`Invalid date: ${value}`);
    return Date.parse(`${value}T00:00:00Z`);
}
function fromUtc(ms) {
    return new Date(ms).toISOString().slice(0, 10);
}
/** Whole days from a to b (b - a). */
export function daysBetween(a, b) {
    return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}
export function addDays(value, days) {
    return fromUtc(toUtc(value) + days * DAY_MS);
}
/** Adds calendar months, clamping the day to the month's length (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(value, months) {
    const base = new Date(toUtc(value));
    const day = base.getUTCDate();
    const first = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + months, 1));
    const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    first.setUTCDate(Math.min(day, lastDay));
    return fromUtc(first.getTime());
}
/** Today's date in India (the business timezone), as YYYY-MM-DD. */
export function todayInIndia(now = new Date()) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}
/** Monthly cycle number `cycleNo` (1-based) for a loan: starts on the loan-date anniversary. */
export function cycleBounds(loanDate, cycleNo) {
    const start = addMonths(loanDate, cycleNo - 1);
    const end = addDays(addMonths(loanDate, cycleNo), -1);
    return { start, end };
}
