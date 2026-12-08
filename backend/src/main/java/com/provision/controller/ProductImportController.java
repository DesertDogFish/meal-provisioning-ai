package com.provision.controller;

import com.provision.exception.ValidationException;
import com.provision.service.ProductImportService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * k708: импорт номенклатуры файлом и скачиваемый шаблон.
 *
 * <p>Шаблон — одновременно контракт автоматизации: робот/скрипт кладёт тот же файл,
 * поэтому формат колонок меняется только вместе с версией (см. javadoc
 * {@link ProductImportService}).</p>
 */
@RestController
@RequestMapping("/api/v1/admin/products")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class ProductImportController {

    private final ProductImportService productImportService;

    /** Скачать шаблон: CSV, UTF-8 BOM, разделитель «;», заголовок + 3 строки примера. */
    @GetMapping(value = "/import-template", produces = "text/csv;charset=UTF-8")
    public ResponseEntity<byte[]> downloadTemplate() {
        byte[] body = productImportService.templateCsv().getBytes(StandardCharsets.UTF_8);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"" + ProductImportService.TEMPLATE_FILENAME + "\"")
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .body(body);
    }

    /**
     * Загрузить файл. Ответ — сводка {@code created/updated/skipped} и построчные
     * {@code errors[{row, field, message}]}; валидные строки применяются, даже если
     * часть строк битая. Файл больше 5 МБ → 413.
     */
    @PostMapping(value = "/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ProductImportService.ImportReport importFile(
            @RequestParam("file") MultipartFile file
    ) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new ValidationException("VALIDATION_ERROR: файл пуст");
        }
        if (file.getSize() > ProductImportService.MAX_FILE_BYTES) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,
                    "FILE_TOO_LARGE: файл больше " + (ProductImportService.MAX_FILE_BYTES / (1024 * 1024))
                            + " МБ — разделите импорт на части");
        }
        String text = new String(file.getBytes(), StandardCharsets.UTF_8);
        return productImportService.importCsv(text);
    }
}
