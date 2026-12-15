package com.provision.controller;

import com.provision.dto.log.ClientLogBatch;
import com.provision.service.ClientLogService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Приём пачки логов фронтенда (frontend-logging). Эндпоинт аутентифицирован:
 * обычный пользователь шлёт ошибки своего сценария, админский доступ не нужен.
 */
@RestController
@RequestMapping("/api/v1/client-logs")
public class ClientLogController {

    private final ClientLogService clientLogService;

    public ClientLogController(ClientLogService clientLogService) {
        this.clientLogService = clientLogService;
    }

    @PostMapping
    public ResponseEntity<Void> ingest(@Valid @RequestBody ClientLogBatch batch) {
        clientLogService.ingest(batch);
        return ResponseEntity.accepted().build();
    }
}
