package com.provision.unit.importer;

import com.provision.integration.importer.PoliteFetcher;
import org.junit.jupiter.api.*;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Задача recipe-import-sources, раздел B: соблюдение правил сайтов.
 *
 * Проверяется то, что легко «забыть» на ревью и трудно заметить в проде:
 * Disallow соблюдается, Allow перекрывает Disallow, чужой блок User-agent
 * не применяется к нам, пауза между запросами не нулевая.
 *
 * Сеть не используется: robots подкладывается в кэш напрямую.
 */
@DisplayName("PoliteFetcher — robots.txt и пауза (раздел B)")
class PoliteFetcherTest {

    private PoliteFetcher fetcher;

    @BeforeEach
    void setUp() {
        fetcher = new PoliteFetcher();
        fetcher.resetCache();
    }

    /** Подложить robots.txt в кэш без сети. */
    private void robots(String host, String body) {
        // reflection: кэш приватный, но тест обязан проверять поведение, а не
        // поднимать HTTP-сервер ради строки.
        try {
            var f = PoliteFetcher.class.getDeclaredField("robotsCache");
            f.setAccessible(true);
            @SuppressWarnings("unchecked")
            var cache = (java.util.Map<String, String>) f.get(fetcher);
            cache.put(host, body);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    @DisplayName("PB-01: без robots.txt обход разрешён")
    void pb01_noRobotsAllows() {
        robots("example.ru", null);
        assertThat(fetcher.isAllowed("example.ru", "/recepty/1")).isTrue();
    }

    @Test
    @DisplayName("PB-02: Disallow соблюдается")
    void pb02_disallowRespected() {
        robots("example.ru", "User-agent: *\nDisallow: /recepty/\n");
        assertThat(fetcher.isAllowed("example.ru", "/recepty/1")).isFalse();
        assertThat(fetcher.isAllowed("example.ru", "/other/1")).isTrue();
    }

    @Test
    @DisplayName("PB-03: Allow перекрывает Disallow для конкретного пути")
    void pb03_allowOverrides() {
        robots("example.ru", "User-agent: *\nDisallow: /recepty/\nAllow: /recepty/open/\n");
        assertThat(fetcher.isAllowed("example.ru", "/recepty/open/1")).isTrue();
        assertThat(fetcher.isAllowed("example.ru", "/recepty/closed/1")).isFalse();
    }

    @Test
    @DisplayName("PB-04: чужой User-agent не применяется к нам")
    void pb04_otherBotBlockDoesNotApply() {
        robots("example.ru", "User-agent: Googlebot\nDisallow: /\n");
        assertThat(fetcher.isAllowed("example.ru", "/recepty/1")).isTrue();
    }

    @Test
    @DisplayName("PB-05: запрет только для звёздочки применяется ко всем")
    void pb05_starApplies() {
        robots("example.ru", "User-agent: *\nDisallow: /\n");
        assertThat(fetcher.isAllowed("example.ru", "/anything")).isFalse();
    }

    @Test
    @DisplayName("PB-06: пустой Disallow означает «разрешено всё»")
    void pb06_emptyDisallow() {
        robots("example.ru", "User-agent: *\nDisallow:\n");
        assertThat(fetcher.isAllowed("example.ru", "/recepty/1")).isTrue();
    }

    @Test
    @DisplayName("PB-07: пауза между запросами к одному хосту ≥ 1 сек")
    void pb07_throttle() {
        long start = System.currentTimeMillis();
        fetcher.throttle("throttle.test");
        fetcher.throttle("throttle.test");
        long elapsed = System.currentTimeMillis() - start;

        // Ровно MIN_DELAY_MS ждать не обязаны (окружение шумит), но «мгновенно
        // два раза» — это уже нарушение правил сайта.
        assertThat(elapsed).isGreaterThanOrEqualTo(PoliteFetcher.MIN_DELAY_MS - 50);
    }

    @Test
    @DisplayName("PB-08: комментарии в robots игнорируются")
    void pb08_comments() {
        robots("example.ru", "# comment\nUser-agent: * # общий\nDisallow: /private/ # закрыто\n");
        assertThat(fetcher.isAllowed("example.ru", "/private/x")).isFalse();
        assertThat(fetcher.isAllowed("example.ru", "/public/x")).isTrue();
    }

    @Test
    @DisplayName("PB-09: User-Agent честный, не притворяемся браузером")
    void pb09_honestUserAgent() {
        assertThat(PoliteFetcher.USER_AGENT).contains("MealProvisioningBot");
        assertThat(PoliteFetcher.USER_AGENT.toLowerCase()).doesNotContain("mozilla");
    }
}
