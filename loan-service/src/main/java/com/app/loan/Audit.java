package com.app.loan;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import java.util.stream.*;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

// Database triggers, like the original: every insert and update is recorded.
@RestController
public class Audit implements ApplicationRunner {
    private final JdbcTemplate db;
    Audit(JdbcTemplate db) { this.db = db; }

    @Override
    public void run(ApplicationArguments args) {
        db.execute("""
            create table if not exists audit_log (id char(36) primary key, table_name varchar(40), record_id varchar(255),
            action varchar(10), old_data json, new_data json, created_at datetime(6), index (record_id, created_at))""");
        trigger("loans", "insert", null);
        trigger("loans", "update", "old");
        trigger("interest_cycles", "update", "old");
    }

    private void trigger(String table, String event, String old) {
        String fields = table.equals("loans")
            ? "loan_date,original_principal,outstanding_principal,interest_rate,remarks,status,closed_on"
            : "settled_amount,status,paid_date";
        String name = table + "_audit_" + event;
        db.execute("drop trigger if exists " + name);
        db.execute("create trigger " + name + " after " + event + " on " + table + " for each row insert into audit_log values (uuid(), '"
            + table + "', new.id, '" + event.toUpperCase() + "', " + (old == null ? "null" : json("old", fields)) + ", "
            + json("new", fields) + ", utc_timestamp(6))");
    }

    private static String json(String row, String fields) {
        return Arrays.stream(fields.split(",")).map(f -> "'" + f + "', " + row + "." + f)
            .collect(Collectors.joining(", ", "json_object(", ")"));
    }

    @GetMapping("/api/v1/loans/{id}/audit")
    public List<Map<String, Object>> history(@PathVariable String id) {
        List<Map<String, Object>> rows = db.queryForList("""
            select id, action, old_data, new_data, date_format(created_at, '%Y-%m-%dT%H:%i:%sZ') as created_at
            from audit_log where record_id = ? order by audit_log.created_at desc limit 100""", id);
        ObjectMapper mapper = new ObjectMapper();
        for (var row : rows) for (String key : List.of("old_data", "new_data")) {
            if (row.get(key) == null) continue;
            try { row.put(key, mapper.readTree(row.get(key).toString())); }
            catch (JsonProcessingException e) { throw new IllegalStateException(e); }
        }
        return rows;
    }
}
