package com.app.loan;

import com.fasterxml.jackson.annotation.JsonRawValue;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.springframework.data.jpa.repository.JpaRepository;

@Entity @Table(name = "interest_cycles", uniqueConstraints = @UniqueConstraint(columnNames = {"loan_id", "cycle_no"}))
class Cycle {
    @Id @GeneratedValue(strategy = GenerationType.UUID) public String id;
    public String loanId, status;
    public int cycleNo, daysInCycle;
    public LocalDate cycleStart, cycleEnd, paidDate;
    @Column(precision = 16, scale = 2) public BigDecimal openingPrincipal, closingPrincipal, interestAmount, settledAmount = BigDecimal.ZERO;
    @Column(precision = 7, scale = 4) public BigDecimal interestRate;
    @Column(columnDefinition = "json") @JsonRawValue public String breakdown;
    public Instant createdAt = Instant.now();
    @Transient public Long loanNo;
    @Transient public String loanType, personId, personName;
    @Transient public BigDecimal outstandingAmount;
    BigDecimal outstanding() { return interestAmount.subtract(settledAmount); }
}

@Entity @Table(name = "interest_settlements")
class Settlement {
    @Id @GeneratedValue(strategy = GenerationType.UUID) public String id;
    public String cycleId, loanId, paymentMode, referenceNo, remarks;
    @Column(precision = 16, scale = 2) public BigDecimal amount;
    public LocalDate paymentDate;
    @Column(unique = true) public String reversesId;
    public Instant reversedAt, createdAt = Instant.now();
}

interface CycleRepository extends JpaRepository<Cycle, String> {
    List<Cycle> findByLoanIdOrderByCycleNo(String loanId);
}

interface SettlementRepository extends JpaRepository<Settlement, String> {
    List<Settlement> findByLoanIdOrderByCreatedAt(String loanId);
    List<Settlement> findByCycleIdOrderByCreatedAt(String cycleId);
}
