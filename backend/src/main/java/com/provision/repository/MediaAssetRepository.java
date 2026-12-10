package com.provision.repository;

import com.provision.entity.MediaAsset;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface MediaAssetRepository extends JpaRepository<MediaAsset, Long> {

    /** Дедупликация по содержимому: один sha256 = одна строка байтов. */
    Optional<MediaAsset> findBySha256(String sha256);
}
