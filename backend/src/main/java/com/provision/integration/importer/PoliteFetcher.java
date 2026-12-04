package com.provision.integration.importer;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Загрузчик страниц с соблюдением правил раздела B задачи
 * (recipe-import-sources): robots.txt, User-Agent, пауза между запросами.
 *
 * Почему это отдельный компонент, а не «просто HttpClient в импортёре»:
 * правила соблюдения сайтов должны применяться К ЛЮБОМУ источнику, а не
 * зависеть от того, вспомнил ли их автор конкретного импортёра. Здесь они
 * зашиты в единственный путь получения HTML.
 *
 * Явно НЕ делаем: не обходим запрет robots, не притворяемся браузером
 * (User-Agent честный), не ускоряемся при 429 — уважаем отказ.
 */
@Component
@Slf4j
public class PoliteFetcher {

    /** Честный User-Agent: сайт должен понимать, кто его читает. */
    public static final String USER_AGENT = "MealProvisioningBot/1.0 (+personal meal planner; contact via repo)";

    /** Минимальная пауза между запросами к одному хосту (раздел B: ≥ 1 сек). */
    public static final long MIN_DELAY_MS = 1000;

    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    /** host → время последнего запроса (мс). */
    private final Map<String, Long> lastRequestAt = new HashMap<>();
    /** host → содержимое robots.txt (кэш: не дёргать повторно). */
    private final Map<String, String> robotsCache = new HashMap<>();

    /**
     * Скачать страницу.
     *
     * @throws FetchDenied если robots.txt запрещает обход
     * @throws FetchFailed если сеть/статус/тип ответа не дали HTML
     */
    public String fetch(String url) throws FetchDenied, FetchFailed {
        URI uri;
        try {
            uri = URI.create(url);
        } catch (Exception e) {
            throw new FetchFailed("Некорректный URL: " + url);
        }
        if (!"http".equalsIgnoreCase(uri.getScheme()) && !"https".equalsIgnoreCase(uri.getScheme())) {
            throw new FetchFailed("Поддерживаются только http/https: " + url);
        }

        String host = uri.getHost();
        String path = uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();

        if (!isAllowed(host, path)) {
            throw new FetchDenied("robots.txt запрещает обход " + url);
        }

        throttle(host);

        HttpRequest request = HttpRequest.newBuilder(uri)
                .header("User-Agent", USER_AGENT)
                .header("Accept", "text/html,application/xhtml+xml")
                .timeout(Duration.ofSeconds(20))
                .GET()
                .build();

        try {
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            int status = response.statusCode();
            if (status == 429) {
                // Не «пробуем ещё раз побыстрее»: сервер просит остановиться.
                throw new FetchFailed("Сайт ограничил частоту (429) — импорт остановлен для " + url);
            }
            if (status < 200 || status >= 300) {
                throw new FetchFailed("HTTP " + status + " для " + url);
            }
            String contentType = response.headers().firstValue("content-type").orElse("");
            if (!contentType.contains("html")) {
                throw new FetchFailed("Не HTML (" + contentType + ") для " + url);
            }
            return response.body();
        } catch (FetchFailed e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new FetchFailed("Загрузка прервана: " + url);
        } catch (Exception e) {
            throw new FetchFailed("Сеть недоступна для " + url + ": " + e.getMessage());
        }
    }

    /**
     * Уважает `Disallow:` и `User-agent: *` из robots.txt.
     *
     * public — осознанно: это правило соблюдения прав, и его поведение
     * должно быть проверяемо тестом со стороны, а не скрыто в классе.
     */
    public boolean isAllowed(String host, String path) {
        String robots = robotsFor(host);
        if (robots == null || robots.isBlank()) return true; // нет robots — обход разрешён

        boolean appliesToUs = false;
        boolean disallowed = false;
        for (String line : robots.split("\\r?\\n")) {
            String clean = line.split("#", 2)[0].trim();
            if (clean.isEmpty()) continue;
            int colon = clean.indexOf(':');
            if (colon < 0) continue;
            String key = clean.substring(0, colon).trim().toLowerCase();
            String value = clean.substring(colon + 1).trim();

            if ("user-agent".equals(key)) {
                // Нас интересует общий блок «*»; именованные блоки не наши.
                appliesToUs = "*".equals(value);
                continue;
            }
            if (!appliesToUs) continue;
            if ("disallow".equals(key) && !value.isEmpty() && matchesPath(value, path)) {
                disallowed = true;
            }
            if ("allow".equals(key) && !value.isEmpty() && matchesPath(value, path)) {
                disallowed = false; // более конкретное Allow важнее
            }
        }
        return !disallowed;
    }

    /** Простое сопоставление с правилами вида `/recepty/` и `*.php`. */
    private boolean matchesPath(String rule, String path) {
        String r = rule.endsWith("*") ? rule.substring(0, rule.length() - 1) : rule;
        if (r.isEmpty()) return false;
        return path.startsWith(r) || path.contains(r);
    }

    private String robotsFor(String host) {
        if (robotsCache.containsKey(host)) return robotsCache.get(host);
        singleFlight(host);
        String body = null;
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create("https://" + host + "/robots.txt"))
                    .header("User-Agent", USER_AGENT)
                    .timeout(Duration.ofSeconds(10))
                    .GET().build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() >= 200 && res.statusCode() < 300) body = res.body();
        } catch (Exception e) {
            log.debug("robots.txt недоступен для {}: {}", host, e.getMessage());
        }
        robotsCache.put(host, body);
        return body;
    }

    private static final Pattern HOST_RE = Pattern.compile("^[a-zA-Z0-9.-]+$");

    /** Пауза ≥ MIN_DELAY_MS между запросами к одному хосту (provеряется тестом). */
    public void throttle(String host) {
        if (host == null || !HOST_RE.matcher(host).matches()) return;
        long now = System.currentTimeMillis();
        Long last = lastRequestAt.get(host);
        if (last != null) {
            long wait = last + MIN_DELAY_MS - now;
            if (wait > 0) {
                try {
                    Thread.sleep(wait);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                now = System.currentTimeMillis();
            }
        }
        lastRequestAt.put(host, now);
    }

    private void singleFlight(String host) {
        // Загрузка robots.txt тоже уважает паузу: два запроса подряд к одному
        // хосту — уже невежливо, даже если один из них служебный.
        throttle(host);
    }

    /** Сброс кэша — нужен тестам и после смены настроек. */
    public void resetCache() {
        synchronized (robotsCache) {
            robotsCache.clear();
            lastRequestAt.clear();
        }
    }

    /** Для диагностики. */
    public Optional<String> cachedRobots(String host) {
        return Optional.ofNullable(robotsCache.get(host));
    }

    /** robots.txt запретил обход. */
    public static class FetchDenied extends Exception {
        public FetchDenied(String message) { super(message); }
    }

    /** Сеть/статус/формат не дали HTML. */
    public static class FetchFailed extends Exception {
        public FetchFailed(String message) { super(message); }
    }
}
