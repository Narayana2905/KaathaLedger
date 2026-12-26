package com.app.loan;

import jakarta.persistence.LockModeType;
import java.util.*;
import org.springframework.data.jpa.repository.*;

interface LoanRepository extends JpaRepository<Loan, String> {
    List<Loan> findByPersonIdOrderByLoanNo(String personId);
    @Lock(LockModeType.PESSIMISTIC_WRITE) @Query("select l from Loan l where l.id = :id")
    Optional<Loan> lock(String id);
}

interface TxnRepository extends JpaRepository<PrincipalTxn, String> {
    List<PrincipalTxn> findByLoanIdOrderByPaymentDateAscCreatedAtAsc(String loanId);
}

interface LedgerRepository extends JpaRepository<LedgerEntry, String> {
    List<LedgerEntry> findByLoanIdOrderByEntryDateAscCreatedAtAsc(String loanId);
}
