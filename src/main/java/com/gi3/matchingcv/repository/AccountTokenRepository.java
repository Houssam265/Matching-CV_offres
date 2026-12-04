package com.gi3.matchingcv.repository;

import com.gi3.matchingcv.model.AccountToken;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

import java.util.List;
import java.util.Optional;

public interface AccountTokenRepository extends JpaRepository<AccountToken, String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<AccountToken> findByHash(String hash);

    List<AccountToken> findByUserIdAndPurpose(Long userId, String purpose);

    void deleteByUserIdAndPurpose(Long userId, String purpose);
}
