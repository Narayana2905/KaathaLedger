package com.app.people;

import java.util.*;
import org.springframework.web.bind.annotation.*;

@RestController
public class SearchController {
    private final PersonRepository repo;
    SearchController(PersonRepository repo) { this.repo = repo; }

    @GetMapping("/api/v1/people/search")
    public List<Person> search(@RequestParam(defaultValue = "") String q,
                               @RequestParam(name = "include_inactive", defaultValue = "true") boolean includeInactive) {
        String text = q.trim().toLowerCase();
        return repo.findAll().stream()
            .filter(p -> includeInactive || p.status.equals("ACTIVE"))
            .filter(p -> p.fullName.toLowerCase().contains(text) || p.phone.contains(text)
                || String.format("p-%04d", p.personNo).contains(text))
            .sorted(Comparator.comparing((Person p) -> p.fullName, String.CASE_INSENSITIVE_ORDER).thenComparing(p -> p.id))
            .limit(50).toList();
    }
}
