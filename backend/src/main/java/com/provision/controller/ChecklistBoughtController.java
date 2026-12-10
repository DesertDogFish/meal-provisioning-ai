package com.provision.controller;

import com.provision.dto.trip.ChecklistBoughtDtos;
import com.provision.entity.User;
import com.provision.service.TripChecklistBoughtService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * KB-15: серверные отметки «взято» в чеклисте похода.
 *
 * Раньше отметки жили только в localStorage браузера — теперь frontend
 * синхронизирует стейдж идемпотентным PUT всего набора.
 */
@RestController
@RequestMapping("/api/v1/trips/{tripId}/checklist-bought")
@RequiredArgsConstructor
public class ChecklistBoughtController {

    private final TripChecklistBoughtService boughtService;

    @GetMapping
    public List<ChecklistBoughtDtos.Item> list(@PathVariable Long tripId, @AuthenticationPrincipal User user) {
        return boughtService.list(tripId, user.getId());
    }

    /** PUT полного набора с If-Match (step 5): 412 при устаревшей версии. */
    @PutMapping
    public List<ChecklistBoughtDtos.Item> replaceAll(
            @PathVariable Long tripId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @Valid @RequestBody ChecklistBoughtDtos.ItemsBody body,
            @AuthenticationPrincipal User user
    ) {
        Long expectedVersion = com.provision.util.IfMatchVersion.optional(ifMatch);
        return boughtService.replaceAll(tripId, body, user.getId(), expectedVersion);
    }
}
