import { isIsoDate, todayInIndia } from "@/lib/engine/dates";
export function selectedPendingIds(cycles, selected) {
    return cycles.filter((c) => c.outstanding > 0 && selected.includes(c.id)).map((c) => c.id);
}
export function paymentDateError(date, today = todayInIndia()) {
    if (!isIsoDate(date))
        return "Enter a valid payment date.";
    if (date > today)
        return "Payment date cannot be in the future.";
    return null;
}
export function canDeletePerson(loansCount) {
    return loansCount === 0;
}
