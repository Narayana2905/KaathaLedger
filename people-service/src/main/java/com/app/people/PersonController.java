package com.app.people;

import java.time.Instant;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Sort;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/people")
public class PersonController {
    private final PersonRepository repo;
    public PersonController(PersonRepository repo) { this.repo = repo; }

    @GetMapping public List<Person> list() { return repo.findAll(Sort.by("personNo")); }

    @GetMapping("/{id}") public Person get(@PathVariable String id) {
        return repo.findById(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Person not found."));
    }

    @PostMapping @ResponseStatus(HttpStatus.CREATED)
    public Person create(@RequestBody Person in) { return save(new Person(), in); }

    @PutMapping("/{id}")
    public Person update(@PathVariable String id, @RequestBody Person in) { return save(get(id), in); }

    @DeleteMapping("/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String id) {
        Person p = get(id);
        var loans = org.springframework.web.client.RestClient.create(System.getenv().getOrDefault("LOAN_URL", "http://localhost:8083"))
            .get().uri("/api/v1/loans?person_id={id}", id).retrieve().body(java.util.List.class);
        if (!loans.isEmpty()) throw error(HttpStatus.CONFLICT, "This person has loans. Keep the contact or mark it inactive to preserve loan history.");
        repo.delete(p);
    }

    private Person save(Person p, Person in) {
        String name = clean(in.fullName), phone = clean(in.phone);
        if (name.isEmpty()) throw error(HttpStatus.BAD_REQUEST, "Name is required.");
        String digits = phone.replaceAll("[\\s-]", "");
        if (!phone.equals(p.phone) && !digits.isEmpty() && !digits.matches("(\\+91)?[6-9][0-9]{9}"))
            throw error(HttpStatus.BAD_REQUEST, "Enter a valid 10-digit Indian mobile number, optionally with +91.");
        if (repo.findByFullNameAndPhone(name, phone).stream().anyMatch(o -> !o.id.equals(p.id)))
            throw error(HttpStatus.CONFLICT, "A person with this name and mobile already exists.");
        String status = in.status == null ? "ACTIVE" : in.status;
        if (!Set.of("ACTIVE", "INACTIVE").contains(status)) throw error(HttpStatus.BAD_REQUEST, "Invalid status.");
        p.fullName = name;
        p.phone = phone;
        p.address = clean(in.address);
        p.notes = clean(in.notes);
        p.status = status;
        if (p.id == null && in.registrationDate != null) p.registrationDate = in.registrationDate;
        p.updatedAt = Instant.now();
        return repo.saveAndFlush(p);
    }

    private static String clean(String s) { return s == null ? "" : s.trim(); }

    private static ResponseStatusException error(HttpStatus status, String message) {
        return new ResponseStatusException(status, message);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> handle(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message", e.getReason()));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, String>> conflict() {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", "This record conflicts with existing data."));
    }
}
