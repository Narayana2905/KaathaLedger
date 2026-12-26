package com.app.loan;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.*;
import org.hibernate.annotations.Generated;

@Entity @Table(name = "loans")
class Loan {
    @Id @GeneratedValue(strategy = GenerationType.UUID) public String id;
    @Generated @Column(insertable = false, updatable = false, columnDefinition = "bigint not null auto_increment unique key") public Long loanNo;
    public String personId, loanType, remarks = "", frequency = "MONTHLY", status = "ACTIVE";
    public LocalDate loanDate, closedOn;
    @Column(precision = 16, scale = 2) public BigDecimal originalPrincipal, outstandingPrincipal;
    @Column(precision = 7, scale = 4) public BigDecimal interestRate;
    public Instant createdAt = Instant.now(), updatedAt = Instant.now();
}

@Entity @Table(name = "principal_transactions")
class PrincipalTxn {
    @Id @GeneratedValue(strategy = GenerationType.UUID) public String id;
    public String loanId, kind, paymentMode, referenceNo, remarks;
    @Column(precision = 16, scale = 2) public BigDecimal amount, balanceAfter;
    public LocalDate paymentDate;
    @Column(unique = true) public String reversesId;
    public Instant reversedAt, createdAt = Instant.now();
}

@Entity @Table(name = "ledger_entries")
class LedgerEntry {
    @Id @GeneratedValue(strategy = GenerationType.UUID) public String id;
    public String loanId, personId, entryType, direction, description, referenceId;
    @Generated @Column(insertable = false, updatable = false, columnDefinition = "bigint not null auto_increment unique") public Long entryNo;
    @Transient public Long loanNo;
    @Transient public String loanType, personName;
    public LocalDate entryDate;
    @Column(precision = 16, scale = 2) public BigDecimal amount;
    public Instant createdAt = Instant.now();
}
