import Decimal from "decimal.js";
/** Which pending interest cycles are covered when interest is marked settled up to a date (inclusive), and their total. */
export function pendingUpTo(cycles, upTo) {
    const covered = cycles.filter((c) => c.outstanding > 0 && c.cycleEnd <= upTo);
    const total = covered.reduce((sum, c) => sum.plus(c.outstanding), new Decimal(0));
    return { count: covered.length, total: total.toDecimalPlaces(2).toNumber() };
}
