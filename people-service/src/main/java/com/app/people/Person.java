package com.app.people;

import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import jakarta.persistence.*;
import java.time.*;
import org.hibernate.annotations.Generated;

@Entity @Table(name = "people", uniqueConstraints = @UniqueConstraint(columnNames = {"full_name", "phone"}))
@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public class Person {
    @Id @GeneratedValue(strategy = GenerationType.UUID) public String id;
    @Generated @Column(insertable = false, updatable = false, columnDefinition = "bigint not null auto_increment unique key") public Long personNo;
    @Column(nullable = false) public String fullName;
    public String phone = "", address = "", notes = "", status = "ACTIVE";
    public LocalDate registrationDate = LocalDate.now(ZoneId.of("Asia/Kolkata"));
    public Instant createdAt = Instant.now(), updatedAt = Instant.now();
}
