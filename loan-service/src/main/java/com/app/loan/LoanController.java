package com.app.loan;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.data.domain.Sort;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/loans")
public class LoanController {
    record LoanInput(String personId, String loanType, LocalDate loanDate, BigDecimal amount, BigDecimal rate,
                     String mode, String reference, String remarks) {}
    record PaymentInput(BigDecimal amount, LocalDate date, String mode, String reference, String remarks) {}
    record ReverseInput(String reason) {}
    record LoanView(String id, Long loanNo, String personId, String personName, String loanType, LocalDate loanDate,
                    BigDecimal originalPrincipal, BigDecimal outstandingPrincipal, BigDecimal interestRate,
                    String status, LocalDate closedOn, String remarks, BigDecimal interestCalculated, BigDecimal interestSettled,
                    BigDecimal interestPending, int cyclesCount, LocalDate lastCycleEnd) {}

    private final LoanRepository loans;
    private final TxnRepository txns;
    private final LedgerRepository ledger;
    private final RestClient people;
    @org.springframework.beans.factory.annotation.Autowired private CycleRepository cycles;

    LoanController(LoanRepository loans, TxnRepository txns, LedgerRepository ledger,
                   @Value("${PEOPLE_URL:http://localhost:8082}") String peopleUrl) {
        this.loans = loans; this.txns = txns; this.ledger = ledger;
        this.people = RestClient.create(peopleUrl);
    }

    @GetMapping public List<LoanView> list(@RequestParam(name = "person_id", required = false) String personId) {
        List<Map<String, Object>> all = people.get().uri("/api/v1/people").retrieve()
            .body(new ParameterizedTypeReference<List<Map<String, Object>>>() {});
        Map<String, String> names = all.stream()
            .collect(Collectors.toMap(p -> (String) p.get("id"), p -> (String) p.get("full_name")));
        List<Loan> found = personId == null ? loans.findAll(Sort.by("loanNo")) : loans.findByPersonIdOrderByLoanNo(personId);
        return found.stream().map(l -> view(l, names.getOrDefault(l.personId, ""))).toList();
    }

    @GetMapping("/{id}") public LoanView get(@PathVariable String id) {
        Loan l = loans.findById(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Loan not found."));
        return view(l, personName(l.personId));
    }

    @GetMapping("/{id}/payments") public List<PrincipalTxn> payments(@PathVariable String id) {
        return txns.findByLoanIdOrderByPaymentDateAscCreatedAtAsc(id);
    }

    @GetMapping("/{id}/ledger") public List<LedgerEntry> entries(@PathVariable String id) {
        return ledger.findByLoanIdOrderByEntryDateAscCreatedAtAsc(id);
    }

    @PostMapping @ResponseStatus(HttpStatus.CREATED) @Transactional
    public LoanView create(@RequestBody LoanInput in) {
        check("GIVEN".equals(in.loanType()) || "TAKEN".equals(in.loanType()), "Loan type must be GIVEN or TAKEN.");
        money(in.amount(), "Principal");
        rate(in.rate());
        check(in.loanDate() != null && !in.loanDate().isAfter(today()), "Loan date cannot be in the future.");
        String name = personName(in.personId());
        Loan l = new Loan();
        l.personId = in.personId();
        l.loanType = in.loanType();
        l.loanDate = in.loanDate();
        l.originalPrincipal = l.outstandingPrincipal = in.amount();
        l.interestRate = in.rate();
        l.remarks = text(in.remarks());
        loans.saveAndFlush(l);
        PrincipalTxn t = txn(l, "DISBURSEMENT", in.amount(), in.loanDate(), in.mode(), in.reference(), in.remarks(), in.amount());
        boolean given = l.loanType.equals("GIVEN");
        post(l, given ? "LOAN_DISBURSEMENT" : "LOAN_RECEIVED", l.loanDate, in.amount(), given ? "OUT" : "IN",
             given ? "Loan given" : "Loan taken", t.id);
        return view(l, name);
    }

    @PutMapping("/{id}") @Transactional
    public LoanView update(@PathVariable String id, @RequestBody LoanInput in) {
        Loan l = locked(id);
        rate(in.rate());
        LocalDate date = in.loanDate() == null ? l.loanDate : in.loanDate();
        BigDecimal amount = in.amount() == null ? l.originalPrincipal : in.amount();
        if (!date.equals(l.loanDate) || amount.compareTo(l.originalPrincipal) != 0) {
            money(amount, "Principal");
            check(cycles.findByLoanIdOrderByCycleNo(id).isEmpty(), "Interest is already calculated on this loan, so its date and amount cannot be changed.");
            check(!date.isAfter(today()), "Loan date cannot be in the future.");
            var all = payments(id);
            check(all.stream().noneMatch(t -> t.kind.equals("REPAYMENT") && t.reversedAt == null),
                  "A principal payment is recorded on this loan, so its date and amount cannot be changed. Reverse the payment first.");
            check(all.stream().noneMatch(t -> !t.kind.equals("DISBURSEMENT") && date.isAfter(t.paymentDate)),
                  "The loan date cannot be later than a reversed payment on this loan.");
            for (PrincipalTxn t : all) if (t.kind.equals("DISBURSEMENT")) {
                t.amount = t.balanceAfter = amount;
                t.paymentDate = date;
                for (LedgerEntry e : entries(id)) if (t.id.equals(e.referenceId)) { e.amount = amount; e.entryDate = date; }
            }
            l.loanDate = date;
            l.originalPrincipal = l.outstandingPrincipal = amount;
        }
        l.interestRate = in.rate();
        l.remarks = text(in.remarks());
        l.updatedAt = Instant.now();
        return view(l, personName(l.personId));
    }

    @PostMapping("/{id}/payments") @ResponseStatus(HttpStatus.CREATED) @Transactional
    public PrincipalTxn pay(@PathVariable String id, @RequestBody PaymentInput in) {
        Loan l = locked(id);
        check(l.status.equals("ACTIVE"), "This loan is closed.");
        money(in.amount(), "Payment amount");
        check(in.amount().compareTo(l.outstandingPrincipal) <= 0, "Payment is more than the outstanding principal.");
        check(in.date() != null && !in.date().isBefore(l.loanDate), "Payment date cannot be before the loan date.");
        check(!in.date().isAfter(today()), "Payment date cannot be in the future.");
        check(cycles.findByLoanIdOrderByCycleNo(id).stream().noneMatch(c -> !in.date().isAfter(c.cycleEnd)), "Interest is already calculated for that date. A principal payment must be dated after it.");
        l.outstandingPrincipal = l.outstandingPrincipal.subtract(in.amount());
        PrincipalTxn t = txn(l, "REPAYMENT", in.amount(), in.date(), in.mode(), in.reference(), in.remarks(), l.outstandingPrincipal);
        boolean given = l.loanType.equals("GIVEN");
        post(l, given ? "PRINCIPAL_RECEIVED" : "PRINCIPAL_REPAYMENT", in.date(), in.amount(), given ? "IN" : "OUT",
             given ? "Principal received" : "Principal repaid", t.id);
        refreshStatus(l);
        return t;
    }

    @PostMapping("/{id}/payments/{txnId}/reverse") @Transactional
    public PrincipalTxn reverse(@PathVariable String id, @PathVariable String txnId, @RequestBody ReverseInput in) {
        Loan l = locked(id);
        PrincipalTxn t = txns.findById(txnId).filter(x -> x.loanId.equals(id))
            .orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Payment not found."));
        check(t.kind.equals("REPAYMENT"), "Only a principal payment can be reversed.");
        check(t.reversedAt == null, "This payment is already reversed.");
        check(!text(in.reason()).isBlank(), "Please give a reason for the reversal.");
        check(cycles.findByLoanIdOrderByCycleNo(id).stream().noneMatch(c -> !t.paymentDate.isAfter(c.cycleEnd)), "Interest was already calculated using this payment, so it cannot be reversed.");
        l.outstandingPrincipal = l.outstandingPrincipal.add(t.amount);
        PrincipalTxn r = txn(l, "REVERSAL", t.amount, t.paymentDate, t.paymentMode, t.referenceNo, in.reason().trim(), l.outstandingPrincipal);
        r.reversesId = t.id;
        t.reversedAt = Instant.now();
        boolean given = l.loanType.equals("GIVEN");
        post(l, "ADJUSTMENT", today(), t.amount, given ? "OUT" : "IN", "Principal payment reversed", r.id);
        refreshStatus(l);
        return r;
    }

    private void refreshStatus(Loan l) {
        boolean close = l.outstandingPrincipal.signum() == 0;
        if (close && l.status.equals("ACTIVE")) {
            l.status = "CLOSED"; l.closedOn = today();
            post(l, "LOAN_CLOSURE", today(), BigDecimal.ZERO, "NONE", "Loan inactive: principal fully repaid; any remaining interest is still due", l.id);
        } else if (!close && l.status.equals("CLOSED")) {
            l.status = "ACTIVE"; l.closedOn = null;
            post(l, "ADJUSTMENT", today(), BigDecimal.ZERO, "NONE", "Loan reactivated after a principal correction", l.id);
        }
    }

    private PrincipalTxn txn(Loan l, String kind, BigDecimal amount, LocalDate date, String mode, String ref, String remarks, BigDecimal after) {
        PrincipalTxn t = new PrincipalTxn();
        t.loanId = l.id; t.kind = kind; t.amount = amount; t.paymentDate = date;
        t.paymentMode = mode == null ? "CASH" : mode;
        check(Set.of("CASH", "BANK_TRANSFER", "UPI", "CHEQUE", "OTHER").contains(t.paymentMode), "Invalid payment mode.");
        t.referenceNo = text(ref); t.remarks = text(remarks); t.balanceAfter = after;
        return txns.save(t);
    }

    private void post(Loan l, String type, LocalDate date, BigDecimal amount, String direction, String description, String ref) {
        LedgerEntry e = new LedgerEntry();
        e.loanId = l.id; e.personId = l.personId; e.entryType = type; e.entryDate = date;
        e.amount = amount; e.direction = direction; e.description = description; e.referenceId = ref;
        ledger.save(e);
    }

    // Interest totals stay zero until interest cycles are ported.
    private LoanView view(Loan l, String name) {
        var all = cycles.findByLoanIdOrderByCycleNo(l.id);
        BigDecimal total = all.stream().map(c -> c.interestAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal settled = all.stream().map(c -> c.settledAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new LoanView(l.id, l.loanNo, l.personId, name, l.loanType, l.loanDate, l.originalPrincipal,
            l.outstandingPrincipal, l.interestRate, l.status, l.closedOn, l.remarks, total, settled,
            total.subtract(settled), all.size(), all.isEmpty() ? null : all.get(all.size() - 1).cycleEnd);
    }

    private String personName(String personId) {
        check(personId != null && !personId.isBlank(), "Person not found.");
        Map<?, ?> p = people.get().uri("/api/v1/people/{id}", personId).retrieve()
            .onStatus(s -> s.value() == 404, (req, res) -> { throw error(HttpStatus.BAD_REQUEST, "Person not found."); })
            .body(Map.class);
        return (String) p.get("full_name");
    }

    private Loan locked(String id) { return loans.lock(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Loan not found.")); }
    private static LocalDate today() { return LocalDate.now(ZoneId.of("Asia/Kolkata")); }
    private static String text(String s) { return s == null ? "" : s; }
    private static void money(BigDecimal v, String label) {
        check(v != null && v.signum() > 0, label + " must be more than zero.");
        check(v.stripTrailingZeros().scale() <= 2, label + " can have at most two decimal places.");
    }
    private static void rate(BigDecimal r) {
        check(r != null && r.signum() >= 0 && r.compareTo(BigDecimal.valueOf(100)) <= 0, "Interest rate must be between 0 and 100.");
    }
    private static void check(boolean ok, String message) { if (!ok) throw error(HttpStatus.BAD_REQUEST, message); }
    private static ResponseStatusException error(HttpStatus s, String m) { return new ResponseStatusException(s, m); }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> handle(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message", e.getReason()));
    }
}
