package com.provision.security;

import com.provision.entity.User;
import com.provision.entity.UserRole;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Step 7: CHARACTERIZATION-тесты текущего поведения IdempotencyFilter (код не меняется).
 *
 * <p>Фильтр уже делает нужное: не-2xx (включая 412 VERSION_CONFLICT) снимает захват
 * через {@code release(key)} и НЕ кэширует ответ; чужой ключ на другом пути даёт 422
 * и оставляет исходный захват; 2xx кэшируется через {@code complete}; повтор с тем же
 * ключом отдаёт сохранённый ответ (create/delete replay). Тесты фиксируют это, чтобы
 * будущие правки не сломали досылку.</p>
 *
 * <p>Правило «клиент генерирует НОВЫЙ Idempotency-Key, когда тело изменилось после
 * merge» — КЛИЕНТСКОЕ, сервером не проверяется (нет body-hash в ключе). Это остаётся
 * работой frontend (steps 8–9), здесь не тестируется.</p>
 */
@ExtendWith(MockitoExtension.class)
@DisplayName("IdempotencyFilter: characterization не-2xx/422/2xx/replay (step 7)")
class IdempotencyFilterTest {

    private static final String KEY = "sync-key-1";
    private static final String PATH = "/api/v1/trips/1/checklist-bought";

    @Mock private IdempotencyService service;
    @Mock private ObjectProvider<IdempotencyService> provider;

    private IdempotencyFilter filter;

    @BeforeEach
    void setUp() {
        when(provider.getIfAvailable()).thenReturn(service);
        filter = new IdempotencyFilter(provider, new ObjectMapper());
        ReflectionTestUtils.setField(filter, "ttl", Duration.ofHours(24));
        ReflectionTestUtils.setField(filter, "maxWaitMs", 10L);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(user(), null, java.util.List.of()));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private User user() {
        return User.builder().id(7L).email("idem@test.com")
                .firstName("Idem").lastName("User").role(UserRole.USER).build();
    }

    private MockHttpServletRequest request(String method) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, PATH);
        request.addHeader(IdempotencyFilter.HEADER, KEY);
        return request;
    }

    private MockFilterChain chainWithStatus(int status) {
        return new MockFilterChain() {
            @Override
            public void doFilter(jakarta.servlet.ServletRequest req, jakarta.servlet.ServletResponse resp) {
                ((jakarta.servlet.http.HttpServletResponse) resp).setStatus(status);
                resp.setContentType("application/json");
                resp.setCharacterEncoding("UTF-8");
                try {
                    resp.getWriter().write("{\"status\":" + status + "}");
                } catch (java.io.IOException e) {
                    throw new IllegalStateException(e);
                }
            }
        };
    }

    @Test
    @DisplayName("400 — release(key), успешный ответ не кэшируется")
    void non2xx_releasesClaim() throws Exception {
        when(service.tryClaim(KEY, 7L, "PUT", PATH, Duration.ofHours(24))).thenReturn(true);

        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request("PUT"), response, chainWithStatus(400));

        assertThat(response.getStatus()).isEqualTo(400);
        verify(service).release(KEY);
        verify(service, never()).complete(anyString(), org.mockito.ArgumentMatchers.anyInt(),
                anyString(), any());
    }

    @Test
    @DisplayName("412 VERSION_CONFLICT — release(key), «залипшего» 2xx нет")
    void preconditionFailed_releasesClaimNoCache() throws Exception {
        when(service.tryClaim(KEY, 7L, "PATCH", PATH, Duration.ofHours(24))).thenReturn(true);

        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request("PATCH"), response, chainWithStatus(412));

        assertThat(response.getStatus()).isEqualTo(412);
        verify(service).release(KEY);
        verify(service, never()).complete(anyString(), org.mockito.ArgumentMatchers.anyInt(),
                anyString(), any());
    }

    @Test
    @DisplayName("422 чужой ключ на другом пути — исходный claim не тронут")
    void foreignClaim_returns422AndKeepsClaim() throws Exception {
        when(service.tryClaim(KEY, 7L, "PUT", PATH, Duration.ofHours(24))).thenReturn(false);
        when(service.find(KEY)).thenReturn(Optional.of(new IdempotencyService.Stored(
                200, "{\"ok\":true}", "application/json", java.time.OffsetDateTime.now().plusHours(1))));
        when(service.findClaim(KEY)).thenReturn(Optional.of(
                new IdempotencyService.Claim(7L, "PUT", "/api/v1/trips/2/checklist-bought")));

        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request("PUT"), response, chainWithStatus(200));

        assertThat(response.getStatus()).isEqualTo(422);
        assertThat(response.getContentAsString(StandardCharsets.UTF_8)).contains("IDEMPOTENCY_KEY_REUSED");
        verify(service, never()).release(KEY);
        verify(service, never()).complete(anyString(), org.mockito.ArgumentMatchers.anyInt(),
                anyString(), any());
    }

    @Test
    @DisplayName("2xx — complete(key): ответ сохраняется для повтора")
    void success_completesClaim() throws Exception {
        when(service.tryClaim(KEY, 7L, "PUT", PATH, Duration.ofHours(24))).thenReturn(true);

        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request("PUT"), response, chainWithStatus(200));

        assertThat(response.getStatus()).isEqualTo(200);
        verify(service).complete(eq(KEY), eq(200), anyString(), any());
        verify(service, never()).release(KEY);
    }

    @Test
    @DisplayName("повтор create/delete со стабильным ключом — replay сохранённого ответа")
    void replay_stableKeyReturnsStoredBody() throws Exception {
        when(service.tryClaim(KEY, 7L, "DELETE", PATH, Duration.ofHours(24))).thenReturn(false);
        when(service.find(KEY)).thenReturn(Optional.of(new IdempotencyService.Stored(
                204, "{\"deleted\":true}", "application/json",
                java.time.OffsetDateTime.now().plusHours(1))));
        when(service.findClaim(KEY)).thenReturn(Optional.of(
                new IdempotencyService.Claim(7L, "DELETE", PATH)));

        MockFilterChain chain = new MockFilterChain();
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request("DELETE"), response, chain);

        assertThat(response.getStatus()).isEqualTo(204);
        assertThat(response.getContentAsString(StandardCharsets.UTF_8)).contains("\"deleted\":true");
        assertThat(chain.getRequest()).isNull(); // цепочка не вызвана — ответ из кэша
        verify(service, never()).release(KEY);
    }
}
