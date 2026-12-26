// Rules about what may still be changed on a saved loan. Pure: the database function update_loan enforces the same rule.
/** A loan's date and original amount can be corrected only while no principal payment and no interest exists on it. */
export function canCorrectLoanStart(loan) {
    return loan.cyclesCount === 0 && loan.outstandingPrincipal === loan.originalPrincipal;
}
