package com.app.loan;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/loans/reports")
public class ReportController {
    private final LedgerRepository ledger;
    private final LoanController loans;
    private final InterestController interest;

    ReportController(LedgerRepository ledger, LoanController loans, InterestController interest) {
        this.ledger = ledger; this.loans = loans; this.interest = interest;
    }

    @GetMapping("/ledger")
    public Map<String, Object> ledger(@RequestParam Map<String, String> q) {
        Map<String, LoanController.LoanView> byId = byId();
        List<LedgerEntry> rows = ledger.findAll().stream().peek(e -> {
                var l = byId.get(e.loanId);
                e.loanNo = l.loanNo(); e.loanType = l.loanType(); e.personName = l.personName();
            })
            .filter(e -> is(q, "entry_type", e.entryType) && is(q, "loan_type", e.loanType)
                && is(q, "person_id", e.personId) && is(q, "loan_id", e.loanId) && between(q, e.entryDate))
            .sorted(Comparator.comparing((LedgerEntry e) -> e.entryDate).thenComparing(e -> e.entryNo).reversed())
            .toList();
        return page(rows, q);
    }

    @GetMapping("/cycles")
    public Map<String, Object> cycles(@RequestParam Map<String, String> q) {
        String status = q.get("status");
        List<Cycle> rows = interest.list(q.get("loan_id"), null).stream()
            .filter(c -> (status == null || (status.equals("OPEN") ? !c.status.equals("FULLY_SETTLED") : status.equals(c.status)))
                && is(q, "loan_type", c.loanType) && is(q, "person_id", c.personId) && between(q, c.cycleEnd))
            .sorted(Comparator.comparing((Cycle c) -> c.cycleEnd).reversed().thenComparing(c -> c.id))
            .toList();
        return page(rows, q);
    }

    @GetMapping("/totals")
    public List<Map<String, Object>> totals() {
        return loans.list(null).stream().collect(Collectors.groupingBy(l -> l.loanType())).entrySet().stream().map(g -> {
            var list = g.getValue();
            return Map.<String, Object>of("loan_type", g.getKey(),
                "total_principal", sum(list, l -> l.originalPrincipal()),
                "outstanding_principal", sum(list, l -> l.outstandingPrincipal()),
                "interest_calculated", sum(list, l -> l.interestCalculated()),
                "interest_settled", sum(list, l -> l.interestSettled()),
                "interest_pending", sum(list, l -> l.interestPending()),
                "active_loans", list.stream().filter(l -> l.status().equals("ACTIVE")).count(),
                "closed_loans", list.stream().filter(l -> l.status().equals("CLOSED")).count());
        }).toList();
    }

    @GetMapping("/monthly")
    public List<Map<String, Object>> monthly() {
        Map<String, LoanController.LoanView> byId = byId();
        Map<String, List<LedgerEntry>> groups = ledger.findAll().stream().collect(Collectors.groupingBy(
            e -> String.join("|", e.entryDate.withDayOfMonth(1).toString(), byId.get(e.loanId).loanType(), e.entryType, e.direction),
            TreeMap::new, Collectors.toList()));
        return groups.entrySet().stream().map(g -> {
            String[] k = g.getKey().split("\\|");
            return Map.<String, Object>of("month", k[0], "loan_type", k[1], "entry_type", k[2], "direction", k[3],
                "total_amount", sum(g.getValue(), e -> e.amount), "entries", g.getValue().size());
        }).toList();
    }

    private Map<String, LoanController.LoanView> byId() {
        return loans.list(null).stream().collect(Collectors.toMap(l -> l.id(), l -> l));
    }
    private static <T> BigDecimal sum(List<T> list, Function<T, BigDecimal> field) {
        return list.stream().map(field).reduce(BigDecimal.ZERO, BigDecimal::add);
    }
    private static boolean is(Map<String, String> q, String key, String value) {
        return q.get(key) == null || q.get(key).equals(value);
    }
    private static boolean between(Map<String, String> q, LocalDate date) {
        return (q.get("from") == null || !date.isBefore(LocalDate.parse(q.get("from"))))
            && (q.get("to") == null || !date.isAfter(LocalDate.parse(q.get("to"))));
    }
    private static Map<String, Object> page(List<?> rows, Map<String, String> q) {
        int size = Math.min(1000, Math.max(1, Integer.parseInt(q.getOrDefault("page_size", "1000"))));
        long from = (long) (Math.max(1, Integer.parseInt(q.getOrDefault("page", "1"))) - 1) * size;
        return Map.of("rows", rows.stream().skip(from).limit(size).toList(), "count", rows.size());
    }
}
