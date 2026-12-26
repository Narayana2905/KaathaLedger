package com.app.people;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PersonRepository extends JpaRepository<Person, String> {
    List<Person> findByFullNameAndPhone(String fullName, String phone);
}
