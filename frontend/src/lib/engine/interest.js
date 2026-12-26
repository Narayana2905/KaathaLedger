// Monthly interest engine. Pure functions: no database, no UI, no loan direction.
// The same code serves loans given and loans taken.
//
// Rules (confirmed by the owner):
//  - No principal payment in the cycle: interest = opening principal x rate / 100.
//  - With payments: interest = sum(principal in interval x days in interval) x rate / (cycle days x 100).
//  - A payment reduces the principal FROM THE PAYMENT DAY ITSELF.
//  - Cycle days = end - start + 1 (both ends inclusive).
//  - Decimal arithmetic throughout; only the final interest is rounded, half-up, to 2 places.
import Decimal from "decimal.js";
import { addDays, cycleBounds, daysBetween, isIsoDate } from "./dates";
export class EngineValidationError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = "EngineValidationError";
        this.code = code;
    }
}
function dec(value, code, label) {
    let d;
    try {
        d = new Decimal(value);
    }
    catch {
        throw new EngineValidationError(code, `${label} is not a valid number.`);
    }
    if (!d.isFinite())
        throw new EngineValidationError(code, `${label} is not a valid number.`);
    return d;
}
const money = (d) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
/** Calculates one interest cycle, with any number of principal payments inside it. */
export function calculateCycle(input) {
    const opening = dec(input.openingPrincipal, "INVALID_PRINCIPAL", "Principal");
    const rate = dec(input.interestRate, "INVALID_RATE", "Interest rate");
    if (opening.isNegative())
        throw new EngineValidationError("NEGATIVE_PRINCIPAL", "Principal cannot be negative.");
    if (rate.isNegative())
        throw new EngineValidationError("NEGATIVE_RATE", "Interest rate cannot be negative.");
    const { cycleStartDate: start, cycleEndDate: end } = input;
    if (!isIsoDate(start) || !isIsoDate(end)) {
        throw new EngineValidationError("INVALID_DATE", "Cycle dates must be valid YYYY-MM-DD dates.");
    }
    if (daysBetween(start, end) < 0) {
        throw new EngineValidationError("INVALID_CYCLE", "Cycle end date cannot be before the cycle start date.");
    }
    const totalDays = daysBetween(start, end) + 1;
    // Validate payments; a zero payment means "no payment" and is dropped.
    const payments = [];
    for (const p of input.partialPayments ?? []) {
        const amount = dec(p.amount, "INVALID_PAYMENT", "Payment amount");
        if (amount.isNegative())
            throw new EngineValidationError("NEGATIVE_PAYMENT", "Payment amount cannot be negative.");
        if (amount.isZero())
            continue;
        if (!isIsoDate(p.paymentDate)) {
            throw new EngineValidationError("INVALID_DATE", "Payment date must be a valid YYYY-MM-DD date.");
        }
        if (daysBetween(start, p.paymentDate) < 0 || daysBetween(p.paymentDate, end) < 0) {
            throw new EngineValidationError("PAYMENT_OUTSIDE_CYCLE", `Payment dated ${p.paymentDate} is outside the cycle ${start} to ${end}.`);
        }
        payments.push({ amount, paymentDate: p.paymentDate });
    }
    const ordered = payments
        .map((p, index) => ({ ...p, index }))
        .toSorted((a, b) => daysBetween(b.paymentDate, a.paymentDate) || a.index - b.index);
    const intervals = [];
    const paymentRows = [];
    let principal = opening;
    let cursor = start;
    let weighted = new Decimal(0); // sum of principal x days
    const denominator = new Decimal(totalDays).times(100);
    const closeInterval = (untilExclusive) => {
        const days = daysBetween(cursor, untilExclusive);
        if (days <= 0)
            return;
        weighted = weighted.plus(principal.times(days));
        intervals.push({
            fromDate: cursor,
            toDate: addDays(untilExclusive, -1),
            days,
            principal: money(principal),
            interest: principal.times(days).times(rate).div(denominator).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toNumber(),
        });
        cursor = untilExclusive;
    };
    for (const p of ordered) {
        closeInterval(p.paymentDate);
        if (p.amount.greaterThan(principal)) {
            throw new EngineValidationError("PAYMENT_EXCEEDS_PRINCIPAL", `Payment of ${p.amount.toFixed(2)} on ${p.paymentDate} is more than the outstanding principal ${principal.toFixed(2)}.`);
        }
        const after = principal.minus(p.amount);
        paymentRows.push({
            paymentDate: p.paymentDate,
            principalBefore: money(principal),
            paymentAmount: money(p.amount),
            principalAfter: money(after),
        });
        principal = after;
    }
    closeInterval(addDays(end, 1));
    const interest = money(weighted.times(rate).div(denominator));
    const closing = money(principal);
    return {
        openingPrincipal: money(opening),
        interestRate: rate.toNumber(),
        interestAmount: interest,
        cycleStartDate: start,
        cycleEndDate: end,
        partialPayments: ordered.map((p) => ({ amount: money(p.amount), paymentDate: p.paymentDate })),
        numberOfDaysInCycle: totalDays,
        closingPrincipal: closing,
        calculationBreakdown: {
            openingPrincipal: money(opening),
            payments: paymentRows,
            intervals,
            totalInterest: interest,
            closingPrincipal: closing,
        },
    };
}
/**
 * Works out the cycles that are due but not yet calculated. Each cycle opens with the previous
 * cycle's closing principal. A cycle is due once it has ended, or as soon as the principal has
 * been repaid in full inside it (nothing more can change it). Calling it twice with the saved
 * `lastCycle` never repeats a cycle.
 */
export function generateDueCycles(input) {
    if (!isIsoDate(input.loanDate) || !isIsoDate(input.asOfDate)) {
        throw new EngineValidationError("INVALID_DATE", "Dates must be valid YYYY-MM-DD dates.");
    }
    const out = [];
    let cycleNo = (input.lastCycle?.cycleNo ?? 0) + 1;
    let opening = dec(input.lastCycle?.closingPrincipal ?? input.originalAmount, "INVALID_PRINCIPAL", "Principal");
    const coveredUntil = input.lastCycle?.cycleEndDate ?? addDays(input.loanDate, -1);
    for (const p of input.payments) {
        if (isIsoDate(p.paymentDate) && daysBetween(input.loanDate, p.paymentDate) < 0) {
            throw new EngineValidationError("PAYMENT_BEFORE_LOAN", "A payment cannot be dated before the loan date.");
        }
    }
    for (let guard = 0; guard < 2400; guard += 1) {
        if (opening.lessThanOrEqualTo(0))
            break;
        const { start, end } = cycleBounds(input.loanDate, cycleNo);
        if (daysBetween(coveredUntil, start) <= 0) {
            throw new EngineValidationError("DUPLICATE_CYCLE", `Interest for the cycle starting ${start} is already calculated.`);
        }
        if (daysBetween(start, input.asOfDate) < 0)
            break; // cycle has not started yet
        const inCycle = input.payments.filter((p) => daysBetween(start, p.paymentDate) >= 0 && daysBetween(p.paymentDate, end) >= 0);
        const result = calculateCycle({
            openingPrincipal: opening.toString(),
            interestRate: input.interestRate,
            cycleStartDate: start,
            cycleEndDate: end,
            partialPayments: inCycle,
        });
        const ended = daysBetween(end, input.asOfDate) >= 0;
        if (!ended && result.closingPrincipal > 0)
            break; // still running
        out.push({ cycleNo, ...result });
        opening = new Decimal(result.closingPrincipal);
        cycleNo += 1;
    }
    return out;
}
/** Month-wise transaction history in the agreed JSON shape. */
export function generateTransactionHistory(input) {
    const original = money(dec(input.originalAmount, "INVALID_PRINCIPAL", "Principal"));
    const firstId = input.firstId ?? 1;
    return generateDueCycles(input).map(({ cycleNo, ...cycle }) => ({
        id: firstId + cycleNo - 1,
        userId: input.userId,
        userName: input.userName,
        loanDate: input.loanDate,
        originalAmount: original,
        ...cycle,
    }));
}
