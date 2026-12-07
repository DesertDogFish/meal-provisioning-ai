package com.provision.repository;

import com.provision.entity.SyncLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface SyncLogRepository extends JpaRepository<SyncLog, Long>,
        org.springframework.data.jpa.repository.JpaSpecificationExecutor<SyncLog> {
    List<SyncLog> findByProviderOrderByStartedAtDesc(String provider);
    List<SyncLog> findAllByOrderByStartedAtDesc();
    
    @Query("SELECT s FROM SyncLog s WHERE s.provider = :provider AND s.status = 'RUNNING'")
    Optional<SyncLog> findRunningByProvider(@Param("provider") String provider);
    
    @Query("SELECT s FROM SyncLog s WHERE s.status = 'RUNNING'")
    List<SyncLog> findAllRunning();

    /**
     * Аудит 2026-12 (P1-3): KPI считается одним агрегатом в БД, без загрузки
     * всех SyncLog (включая JSONB details) в память.
     *
     * Два метода вместо «(:provider IS NULL OR ...)»: NULL-параметр в JPQL на
     * Hibernate 6 + PostgreSQL падает «could not determine data type» (см. комментарий
     * выше про удалённый findByFilters).
     *
     * Возвращает одну строку: [totalRuns, successfulRuns, totalUpdated, totalErrors].
     */
    @Query("SELECT COUNT(s), " +
           "COALESCE(SUM(CASE WHEN s.status = 'SUCCESS' THEN 1 ELSE 0 END), 0), " +
           "COALESCE(SUM(s.updatedCount), 0), COALESCE(SUM(s.errorCount), 0) " +
           "FROM SyncLog s WHERE s.startedAt >= :since")
    List<Object[]> aggregateKpiSince(@Param("since") LocalDateTime since);

    @Query("SELECT COUNT(s), " +
           "COALESCE(SUM(CASE WHEN s.status = 'SUCCESS' THEN 1 ELSE 0 END), 0), " +
           "COALESCE(SUM(s.updatedCount), 0), COALESCE(SUM(s.errorCount), 0) " +
           "FROM SyncLog s WHERE s.provider = :provider AND s.startedAt >= :since")
    List<Object[]> aggregateKpiByProviderSince(@Param("provider") String provider,
                                               @Param("since") LocalDateTime since);
}
