package com.provision.security;

import com.provision.dto.error.ErrorResponse;
import com.provision.entity.User;
import com.provision.exception.ErrorResponseFactory;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.lang.NonNull;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ContentCachingResponseWrapper;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Set;

/**
 * k939: серверная идемпотентность mutation по заголовку {@code Idempotency-Key}.
 *
 * <p>Офлайн-очередь клиента (k704) может повторить PUT/POST после обрыва сети.
 * Без серверной защиты повтор создавал бы вторую запись. Правила:</p>
 * <ul>
 *   <li>ключ читается только у mutation (POST/PUT/PATCH/DELETE) под {@code /api/v1/};
 *       {@code /api/v1/auth/**} и multipart-загрузки не кэшируются (в первом — токены,
 *       во втором — большие тела);</li>
 *   <li>первый запрос с ключом атомарно захватывает строку в БД и выполняется;</li>
 *   <li>успешный (2xx) ответ сохраняется вместе со статусом и Content-Type на TTL
 *       (по умолчанию 24 ч) — повтор получает его байт в байт и операция не повторяется;</li>
 *   <li>не-2xx снимает захват: ошибку нельзя «залипить» на сутки, повтор должен уметь
 *       выполниться заново;</li>
 *   <li>конкурентный повтор ждёт результата (короткий poll) и отдаёт его же; если первый
 *       запрос ещё выполняется дольше лимита — 409 {@code IDEMPOTENCY_IN_PROGRESS};</li>
 *   <li>тот же ключ на другом пути/методе/пользователе — 422: ключ переиспользован
 *       не по назначению (иначе можно было бы подменить ответ чужой операцией).</li>
 * </ul>
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class IdempotencyFilter extends OncePerRequestFilter {

    static final String HEADER = "Idempotency-Key";
    private static final Set<String> MUTATION_METHODS = Set.of("POST", "PUT", "PATCH", "DELETE");
    /** Лимит на запросы, у которых сервер рестартует/долго выполняет операцию. */
    private static final long POLL_INTERVAL_MS = 50;

    /**
     * ObjectProvider, а не прямой бин: в @WebMvcTest-срезах (например EmisControllerTest)
     * сервисы не поднимаются, и жёсткая зависимость ломала бы их контекст. Нет сервиса —
     * фильтр просто пропускает запрос (в срезе идемпотентность не нужна).
     */
    private final org.springframework.beans.factory.ObjectProvider<IdempotencyService> idempotencyServiceProvider;
    private final ObjectMapper objectMapper;

    @Value("${app.idempotency.ttl:PT24H}")
    private Duration ttl;

    @Value("${app.idempotency.max-wait-ms:3000}")
    private long maxWaitMs;

    @Override
    protected boolean shouldNotFilter(@NonNull HttpServletRequest request) {
        if (!MUTATION_METHODS.contains(request.getMethod())) return true;
        String key = request.getHeader(HEADER);
        if (key == null || key.isBlank()) return true;
        String uri = request.getRequestURI();
        if (uri == null || !uri.startsWith("/api/v1/")) return true;
        // Логин/регистрация/refresh выдают токены — кэшировать такие тела нельзя.
        if (uri.startsWith("/api/v1/auth/")) return true;
        // Импорт файлов: тело может быть десятками МБ, буферизовать его в память нельзя.
        String contentType = request.getContentType();
        return contentType != null && contentType.toLowerCase().startsWith("multipart/");
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain filterChain)
            throws ServletException, IOException {
        IdempotencyService idempotencyService = idempotencyServiceProvider.getIfAvailable();
        if (idempotencyService == null) {
            filterChain.doFilter(request, response);
            return;
        }
        Long userId = currentUserId();
        if (userId == null) {
            // Анонимный запрос всё равно получит 401 от security; ключ не наш.
            filterChain.doFilter(request, response);
            return;
        }

        String key = request.getHeader(HEADER).trim();
        String method = request.getMethod();
        String path = request.getRequestURI();

        ContentCachingResponseWrapper cachedResponse = new ContentCachingResponseWrapper(response);

        boolean claimed = idempotencyService.tryClaim(key, userId, method, path, ttl);
        if (!claimed) {
            IdempotencyService.Stored stored = awaitResult(idempotencyService, key);
            if (stored != null) {
                if (stored.status() < 0) {
                    writeError(response, request, 409, "Conflict",
                            "IDEMPOTENCY_IN_PROGRESS: первый запрос с этим ключом ещё выполняется");
                    return;
                }
                if (!claimMatches(idempotencyService, key, userId, method, path)) {
                    writeError(response, request, 422, "Unprocessable Entity",
                            "IDEMPOTENCY_KEY_REUSED: ключ уже использован для другого запроса");
                    return;
                }
                replay(response, stored);
                return;
            }
            // Строка исчезла (первый запрос упал и снял захват) — честно пробуем ещё раз.
            if (!idempotencyService.tryClaim(key, userId, method, path, ttl)) {
                writeError(response, request, 409, "Conflict",
                        "IDEMPOTENCY_IN_PROGRESS: первый запрос с этим ключом ещё выполняется");
                return;
            }
        }

        try {
            filterChain.doFilter(request, cachedResponse);
            int status = cachedResponse.getStatus();
            if (status >= 200 && status < 300) {
                String body = new String(cachedResponse.getContentAsByteArray(), StandardCharsets.UTF_8);
                idempotencyService.complete(key, status, body, cachedResponse.getContentType());
                log.debug("Idempotency: сохранён ответ {} {} ({} байт)", method, path, body.length());
            } else {
                // Ошибка не должна «залипать» на TTL — повтор вправе попробовать снова.
                idempotencyService.release(key);
            }
        } catch (RuntimeException | Error e) {
            idempotencyService.release(key);
            throw e;
        } finally {
            cachedResponse.copyBodyToResponse();
        }
    }

    /** Ждём завершения первого запроса (пока статус не записан) в пределах maxWaitMs. */
    private IdempotencyService.Stored awaitResult(IdempotencyService idempotencyService, String key) {
        long deadline = System.currentTimeMillis() + maxWaitMs;
        while (true) {
            IdempotencyService.Stored stored = idempotencyService.find(key).orElse(null);
            if (stored == null || stored.status() >= 0) {
                return stored;
            }
            if (System.currentTimeMillis() >= deadline) {
                return stored;
            }
            try {
                Thread.sleep(POLL_INTERVAL_MS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return stored;
            }
        }
    }

    private boolean claimMatches(IdempotencyService idempotencyService, String key,
                                 Long userId, String method, String path) {
        return idempotencyService.findClaim(key)
                .map(c -> c.userId().equals(userId)
                        && c.method().equals(method)
                        && c.path().equals(path))
                .orElse(false);
    }

    private void replay(HttpServletResponse response, IdempotencyService.Stored stored)
            throws IOException {
        response.setStatus(stored.status());
        if (stored.contentType() != null) {
            response.setContentType(stored.contentType());
        }
        byte[] body = stored.body() == null ? new byte[0] : stored.body().getBytes(StandardCharsets.UTF_8);
        response.setContentLength(body.length);
        response.getOutputStream().write(body);
    }

    private void writeError(HttpServletResponse response, HttpServletRequest request,
                            int status, String title, String detail) throws IOException {
        ObjectMapper mapper = objectMapper;
        ErrorResponse body = ErrorResponseFactory.body(title, status, detail, request, null, null);
        byte[] json = mapper.writeValueAsString(body).getBytes(StandardCharsets.UTF_8);
        response.setStatus(status);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.setContentLength(json.length);
        response.getOutputStream().write(json);
    }

    private Long currentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof User user)) {
            return null;
        }
        return user.getId();
    }
}
