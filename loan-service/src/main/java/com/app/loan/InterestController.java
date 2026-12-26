package com.app.loan;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.data.domain.Sort;
import org.springframework.http.*;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/loans")
public class InterestController {
    record SettleInput(BigDecimal amount, LocalDate date, String mode, String reference, String remarks) {}
    record UpToInput(LocalDate upTo, String mode, String remarks) {}
    record ReasonInput(String reason) {}
    record MarkInput(List<String> cycleIds, LocalDate paymentDate) {}

    private final LoanRepository loans;
    private final TxnRepository txns;
    private final LedgerRepository ledger;
    private final CycleRepository cycles;
    private final SettlementRepository settlements;
    private final LoanController loanApi;
    private final TransactionTemplate tx;

    InterestController(LoanRepository loans, TxnRepository txns, LedgerRepository ledger, CycleRepository cycles,
                       SettlementRepository settlements, LoanController loanApi, PlatformTransactionManager tm) {
        this.loans = loans; this.txns = txns; this.ledger = ledger; this.cycles = cycles;
        this.settlements = settlements; this.loanApi = loanApi; this.tx = new TransactionTemplate(tm);
    }

    @PostMapping("/interest/calculate")
    public Map<String, Object> calculate(@RequestParam(name = "loan_id", required = false) String loanId) {
        List<Loan> todo = loanId == null ? loans.findAll(Sort.by("loanNo")) : List.of(locate(loanId));
        int created = 0;
        List<Map<String, Object>> errors = new ArrayList<>();
        for (Loan loan : todo) {
            try { created += tx.execute(s -> calculateLoan(loan.id)); }
            catch (RuntimeException e) { errors.add(Map.of("loanNo", loan.loanNo, "message", "Calculation failed.")); }
        }
        return Map.of("loansChecked", todo.size(), "cyclesCreated", created, "errors", errors);
    }

    private int calculateLoan(String loanId) {
        Loan l = locked(loanId);
        List<Cycle> done = cycles.findByLoanIdOrderByCycleNo(loanId);
        Cycle last = done.isEmpty() ? null : done.get(done.size() - 1);
        int no = last == null ? 1 : last.cycleNo + 1, created = 0;
        BigDecimal opening = last == null ? l.originalPrincipal : last.closingPrincipal;
        List<PrincipalTxn> paid = txns.findByLoanIdOrderByPaymentDateAscCreatedAtAsc(loanId).stream()
            .filter(t -> t.kind.equals("REPAYMENT") && t.reversedAt == null).toList();
        LocalDate today = today();
        while (opening.signum() > 0 && created < 2400) {
            LocalDate start = l.loanDate.plusMonths(no - 1), end = l.loanDate.plusMonths(no).minusDays(1);
            if (start.isAfter(today)) break;
            BigDecimal principal = opening, weighted = BigDecimal.ZERO;
            LocalDate cursor = start;
            long total = ChronoUnit.DAYS.between(start, end) + 1;
            BigDecimal divisor = BigDecimal.valueOf(total * 100);
            List<Map<String, Object>> payments = new ArrayList<>(), intervals = new ArrayList<>(), partial = new ArrayList<>();
            for (PrincipalTxn p : paid) {
                if (p.paymentDate.isBefore(start) || p.paymentDate.isAfter(end)) continue;
                weighted = weighted.add(interval(intervals, cursor, p.paymentDate, principal, l.interestRate, divisor));
                cursor = p.paymentDate;
                BigDecimal after = principal.subtract(p.amount);
                payments.add(Map.of("paymentDate", p.paymentDate.toString(), "principalBefore", principal,
                    "paymentAmount", p.amount, "principalAfter", after));
                partial.add(Map.of("paymentDate", p.paymentDate.toString(), "amount", p.amount));
                principal = after;
            }
            if (end.isAfter(today) && principal.signum() > 0) break;
            weighted = weighted.add(interval(intervals, cursor, end.plusDays(1), principal, l.interestRate, divisor));
            Cycle c = new Cycle();
            c.loanId = l.id; c.cycleNo = no; c.cycleStart = start; c.cycleEnd = end; c.daysInCycle = (int) total;
            c.openingPrincipal = opening; c.closingPrincipal = principal; c.interestRate = l.interestRate;
            c.interestAmount = weighted.multiply(l.interestRate).divide(divisor, 2, RoundingMode.HALF_UP);
            c.status = c.interestAmount.signum() == 0 ? "FULLY_SETTLED" : "PENDING";
            c.breakdown = json(Map.of("openingPrincipal", opening, "payments", payments, "intervals", intervals,
                "totalInterest", c.interestAmount, "closingPrincipal", principal, "partialPayments", partial));
            cycles.save(c);
            DateTimeFormatter f = DateTimeFormatter.ofPattern("dd MMM yyyy", Locale.ENGLISH);
            post(l, "INTEREST_CALCULATED", end, c.interestAmount, "NONE", "Interest for " + f.format(start) + " – " + f.format(end), c.id);
            opening = principal; no++; created++;
        }
        return created;
    }

    private static BigDecimal interval(List<Map<String, Object>> out, LocalDate from, LocalDate until,
                                       BigDecimal principal, BigDecimal rate, BigDecimal divisor) {
        long days = ChronoUnit.DAYS.between(from, until);
        if (days <= 0) return BigDecimal.ZERO;
        BigDecimal weighted = principal.multiply(BigDecimal.valueOf(days));
        out.add(Map.of("fromDate", from.toString(), "toDate", until.minusDays(1).toString(), "days", days,
            "principal", principal, "interest", weighted.multiply(rate).divide(divisor, 4, RoundingMode.HALF_UP)));
        return weighted;
    }

    @GetMapping("/cycles")
    public List<Cycle> list(@RequestParam(name = "loan_id", required = false) String loanId,
                            @RequestParam(required = false) String status) {
        Map<String, LoanController.LoanView> byId = new HashMap<>();
        loanApi.list(null).forEach(v -> byId.put(v.id(), v));
        List<Cycle> found = loanId == null ? cycles.findAll(Sort.by("cycleEnd", "loanId")) : cycles.findByLoanIdOrderByCycleNo(loanId);
        return found.stream().filter(c -> status == null || status.equals(c.status)).peek(c -> {
            var v = byId.get(c.loanId);
            c.loanNo = v.loanNo(); c.loanType = v.loanType(); c.personId = v.personId(); c.personName = v.personName();
            c.outstandingAmount = c.outstanding();
        }).toList();
    }

    @GetMapping("/settlements")
    public List<Settlement> history(@RequestParam(name = "loan_id", required = false) String loanId,
                                    @RequestParam(name = "cycle_id", required = false) String cycleId) {
        check(loanId != null || cycleId != null, "Give a loan_id or a cycle_id.");
        return cycleId != null ? settlements.findByCycleIdOrderByCreatedAt(cycleId) : settlements.findByLoanIdOrderByCreatedAt(loanId);
    }

    @PostMapping("/cycles/{cycleId}/settlements") @ResponseStatus(HttpStatus.CREATED) @Transactional
    public Settlement settle(@PathVariable String cycleId, @RequestBody SettleInput in) {
        Loan l = locked(cycle(cycleId).loanId);
        Cycle c = cycle(cycleId);
        check(in.amount() != null && in.amount().signum() > 0, "Amount must be more than zero.");
        check(in.amount().stripTrailingZeros().scale() <= 2, "Amount can have at most two decimal places.");
        check(in.amount().compareTo(c.outstanding()) <= 0, "Amount is more than the remaining interest.");
        check(in.date() != null && !in.date().isBefore(l.loanDate), "Payment date cannot be before the loan date.");
        check(!in.date().isAfter(today()), "Payment date cannot be in the future.");
        return pay(l, c, in.amount(), in.date(), in.mode(), in.reference(), in.remarks(), "");
    }

    @PostMapping("/{id}/settle-up-to") @Transactional
    public Map<String, Integer> settleUpTo(@PathVariable String id, @RequestBody UpToInput in) {
        Loan l = locked(id);
        check(in.upTo() != null, "Please give the date up to which interest is settled.");
        check(!in.upTo().isAfter(today()), "The date cannot be in the future.");
        int count = 0;
        for (Cycle c : cycles.findByLoanIdOrderByCycleNo(id)) {
            if (c.cycleEnd.isAfter(in.upTo()) || c.outstanding().signum() <= 0) continue;
            pay(l, c, c.outstanding(), c.cycleEnd, in.mode(), "", in.remarks(), " (earlier record)");
            count++;
        }
        check(count > 0, "No pending interest ends on or before that date. Calculate interest first.");
        return Map.of("count", count);
    }

    @PostMapping("/settlements/{settlementId}/reverse") @Transactional
    public Settlement reverse(@PathVariable String settlementId, @RequestBody ReasonInput in) {
        Settlement s = settlements.findById(settlementId).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Payment not found."));
        Loan l = locked(s.loanId);
        check(s.reversesId == null && s.amount.signum() > 0, "A reversal cannot be reversed.");
        check(s.reversedAt == null, "This payment is already reversed.");
        check(in.reason() != null && !in.reason().isBlank(), "Please give a reason for the reversal.");
        Cycle c = cycle(s.cycleId);
        Settlement r = save(c, s.amount.negate(), s.paymentDate, s.paymentMode, s.referenceNo, in.reason().trim());
        r.reversesId = s.id;
        s.reversedAt = Instant.now();
        c.settledAmount = c.settledAmount.subtract(s.amount);
        c.status = c.settledAmount.signum() <= 0 ? "PENDING" : c.outstanding().signum() <= 0 ? "FULLY_SETTLED" : "PARTIALLY_SETTLED";
        post(l, "ADJUSTMENT", today(), s.amount, l.loanType.equals("GIVEN") ? "OUT" : "IN",
             "Reversal of interest payment (cycle " + c.cycleNo + "): " + r.remarks, r.id);
        return r;
    }

    // Status only, as in the original: no settlement or ledger entry.
    @PostMapping("/cycles/mark-paid") @Transactional
    public Map<String, Integer> markPaid(@RequestBody MarkInput in) {
        check(in.cycleIds() != null && !in.cycleIds().isEmpty() && in.cycleIds().size() <= 500, "Choose between 1 and 500 interest cycles.");
        check(in.paymentDate() != null && !in.paymentDate().isAfter(today()), "Enter a payment date that is not in the future.");
        int count = 0;
        for (String id : in.cycleIds().stream().sorted().distinct().toList()) {
            Loan l = locked(cycle(id).loanId);
            check(!l.loanDate.isAfter(in.paymentDate()), "Payment date cannot be before a selected loan date.");
            Cycle c = cycle(id);
            if (c.outstanding().signum() <= 0) continue;
            c.settledAmount = c.interestAmount; c.status = "FULLY_SETTLED"; c.paidDate = in.paymentDate();
            count++;
        }
        return Map.of("count", count);
    }

    private Settlement pay(Loan l, Cycle c, BigDecimal amount, LocalDate date, String mode, String ref, String remarks, String suffix) {
        Settlement s = save(c, amount, date, mode, ref, remarks);
        c.settledAmount = c.settledAmount.add(amount);
        c.status = c.outstanding().signum() <= 0 ? "FULLY_SETTLED" : "PARTIALLY_SETTLED";
        boolean given = l.loanType.equals("GIVEN");
        post(l, given ? "INTEREST_RECEIVED" : "INTEREST_PAID", date, amount, given ? "IN" : "OUT",
             "Interest " + (given ? "received" : "paid") + " for cycle " + c.cycleNo + suffix, s.id);
        return s;
    }

    private Settlement save(Cycle c, BigDecimal amount, LocalDate date, String mode, String ref, String remarks) {
        Settlement s = new Settlement();
        s.cycleId = c.id; s.loanId = c.loanId; s.amount = amount; s.paymentDate = date;
        s.paymentMode = mode == null ? "CASH" : mode;
        check(Set.of("CASH", "BANK_TRANSFER", "UPI", "CHEQUE", "OTHER").contains(s.paymentMode), "Invalid payment mode.");
        s.referenceNo = ref == null ? "" : ref; s.remarks = remarks == null ? "" : remarks;
        return settlements.save(s);
    }

    private void post(Loan l, String type, LocalDate date, BigDecimal amount, String direction, String description, String ref) {
        LedgerEntry e = new LedgerEntry();
        e.loanId = l.id; e.personId = l.personId; e.entryType = type; e.entryDate = date;
        e.amount = amount; e.direction = direction; e.description = description; e.referenceId = ref;
        ledger.save(e);
    }

    private static String json(Object value) {
        try { return new ObjectMapper().writeValueAsString(value); }
        catch (JsonProcessingException e) { throw new IllegalStateException(e); }
    }
    private Cycle cycle(String id) { return cycles.findById(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Interest cycle not found.")); }
    private Loan locate(String id) { return loans.findById(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Loan not found.")); }
    private Loan locked(String id) { return loans.lock(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Loan not found.")); }
    private static LocalDate today() { return LocalDate.now(ZoneId.of("Asia/Kolkata")); }
    private static void check(boolean ok, String message) { if (!ok) throw error(HttpStatus.BAD_REQUEST, message); }
    private static ResponseStatusException error(HttpStatus s, String m) { return new ResponseStatusException(s, m); }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> handle(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message", e.getReason()));
    }
}
