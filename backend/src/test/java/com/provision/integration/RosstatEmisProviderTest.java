package com.provision.integration;

import com.provision.exception.IntegrationUnavailableException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.net.ConnectException;
import java.net.UnknownHostException;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicInteger;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import static com.provision.integration.RosstatTestFixtures.*;

/**
 * Fix-13: юнит-тесты RosstatEmisProvider (ЕМИСС/fedstat.ru) — токен, фильтры,
 * построение формы POST downloadData.do. Фикстуры — RosstatTestFixtures.
 * Разбито по R8 из монолита 845 строк.
 */
@DisplayName("RosstatEmisProvider: протокол ЕМИСС (токен, фильтры, форма запроса)")
class RosstatEmisProviderTest {

    @Test
    @DisplayName("extractStrutsToken: одноразовый CSRF из div#downloadTokenHolder")
    void extractsStrutsToken() {
        var token = EmisPortalPage.extractStrutsToken(PAGE_HTML);
        assertThat(token).isNotNull();
        assertThat(token.name()).isEqualTo("token");
        assertThat(token.value()).isEqualTo("TOKEN123");
    }

    @Test
    @DisplayName("extractStrutsToken: нет holder'а и токенов → null (страница изменилась/анти-бот)")
    void noTokenHolder() {
        assertThat(EmisPortalPage.extractStrutsToken("<html><body>403</body></html>")).isNull();
    }

    @Test
    @DisplayName("extractStrutsToken: живая разметка без div#downloadTokenHolder — пара input ищется по всему документу")
    void tokenWithoutHolderDiv() {
        String html = """
                <html><body>
                <form action="/indicator/downloadData.do" method="post">
                  <input type="hidden" name="struts.token.name" value="token"/>
                  <input type="hidden" name="token" value="TOKEN-NOHOLDER"/>
                </form>
                </body></html>
                """;
        var token = EmisPortalPage.extractStrutsToken(html);
        assertThat(token).isNotNull();
        assertThat(token.name()).isEqualTo("token");
        assertThat(token.value()).isEqualTo("TOKEN-NOHOLDER");
    }

    @Test
    @DisplayName("extractStrutsToken: одиночный input name=struts.token (без поля имени), одинарные кавычки")
    void tokenSoloInput() {
        String html = "<html><body><input type='hidden' name='struts.token' value='SOLO42'></body></html>";
        var token = EmisPortalPage.extractStrutsToken(html);
        assertThat(token).isNotNull();
        assertThat(token.name()).isEqualTo("struts.token");
        assertThat(token.value()).isEqualTo("SOLO42");
    }

    @Test
    @DisplayName("pageDiagnostics: title, размер, маркеры и видимый текст — для отладки живой разметки")
    void diagnostics() {
        String d1 = EmisPortalPage.pageDiagnostics(PAGE_HTML);
        assertThat(d1).contains("Средние потребительские цены")
                .contains("downloadTokenHolder").contains("filters:");

        String stub = "<html><head><title>ЕМИСС</title></head><body>"
                + "<script>var x=1;</script><h1>Показатель не найден</h1></body></html>";
        String d2 = EmisPortalPage.pageDiagnostics(stub);
        assertThat(d2).contains("Показатель не найден")
                .contains("ни одного")
                .doesNotContain("var x=1");
    }

    @Test
    @DisplayName("parseFiltersFromPage: JS-словарь (одинарные кавычки, нецитированные ключи)")
    void parsesFiltersDictionary() {
        var filters = EmisPortalPage.parseFiltersFromPage(PAGE_HTML);
        assertThat(filters).isNotNull();
        assertThat(filters.fields()).containsKeys("0", "30", "32", "33");

        var okato = filters.fields().get("30");
        assertThat(okato.title()).contains("ОКАТО");
        assertThat(okato.values()).containsEntry("1", "Российская Федерация");
        assertThat(EmisRequestForm.isRegionField(okato)).isTrue();

        var goods = EmisPortalPage.findGoodsField(filters);
        assertThat(goods).isNotNull();
        assertThat(goods.id()).isEqualTo("32");
        assertThat(goods.values()).hasSize(3)
                .containsEntry("101", "Гречневая крупа")
                .containsEntry("103", "Яйца куриные");
    }

    @Test
    @DisplayName("extractObjectIds: left_columns+groups → line, top_columns → column")
    void extractsAxisObjectIds() {
        var objects = EmisPortalPage.extractObjectIds(PAGE_HTML);
        assertThat(objects.line()).containsExactly("30", "32");
        assertThat(objects.column()).containsExactly("33", "33560");
    }

    @Test
    @DisplayName("buildFormBody: CSRF-поле под именем со страницы, id=, регион РФ (не все), товары и ГОД ЦЕЛИКОМ, период — последние N месяцев, filterObjectIds=0")
    void buildsFormBody() {
        var filters = EmisPortalPage.parseFiltersFromPage(PAGE_HTML);
        var objects = EmisPortalPage.extractObjectIds(PAGE_HTML);
        var token = EmisPortalPage.extractStrutsToken(PAGE_HTML);
        String body = EmisRequestForm.buildFormBody("Средние потребительские цены на товары и услуги",
                token, objects, filters, "Российская Федерация", "31448", 2, TODAY);

        assertThat(body).contains("struts.token.name=token");
        assertThat(body).contains("token=TOKEN123");
        assertThat(body).doesNotContain("struts.token=TOKEN123");
        assertThat(body).contains("id=31448");
        assertThat(body.indexOf("struts.token.name=token"))
                .isLessThan(body.indexOf("&token=TOKEN123"));
        assertThat(body.indexOf("&token=TOKEN123"))
                .isLessThan(body.indexOf("&id=31448"));

        assertThat(body).contains("selectedFilterIds=30_1");
        assertThat(body).doesNotContain("selectedFilterIds=30_2");
        assertThat(body).contains("selectedFilterIds=32_101");
        assertThat(body).contains("selectedFilterIds=32_102");
        assertThat(body).contains("selectedFilterIds=32_103");
        assertThat(body).contains("selectedFilterIds=33_2000");
        assertThat(body).contains("selectedFilterIds=33_2001");
        assertThat(body).contains("selectedFilterIds=33_2024");
        assertThat(body).contains("selectedFilterIds=33_2025");
        assertThat(body).contains("selectedFilterIds=33_2026");
        assertThat(body).contains("selectedFilterIds=33560_1540276");
        assertThat(body).contains("selectedFilterIds=33560_1540228");
        assertThat(body).doesNotContain("selectedFilterIds=33560_1540283");
        assertThat(body).doesNotContain("selectedFilterIds=33560_1540273");
        assertThat(body).contains("selectedFilterIds=0_31448");
        assertThat(body).contains("filterObjectIds=0");
        assertThat(body).contains("lineObjectIds=30");
        assertThat(body).contains("lineObjectIds=32");
        assertThat(body).contains("columnObjectIds=33");
        assertThat(body).contains("columnObjectIds=33560");
        assertThat(body).doesNotContain("lineObjectIds=0");
        assertThat(body).doesNotContain("columnObjectIds=0");
        assertThat(body).contains("lineObjectIds=30611");
        assertThat(body).contains("selectedFilterIds=30611_950351");
        assertThat(body).startsWith("title=%D0%A1%D1%80%D0%B5%D0%B4%D0%BD%D0%B8%D0%B5");
    }

    @Test
    @DisplayName("buildFormBody: period-months<=0 — все 12 месяцев (прежнее поведение)")
    void buildsFormBodyWithoutPeriodNarrowing() {
        var filters = EmisPortalPage.parseFiltersFromPage(PAGE_HTML);
        var objects = EmisPortalPage.extractObjectIds(PAGE_HTML);
        var token = EmisPortalPage.extractStrutsToken(PAGE_HTML);
        String body = EmisRequestForm.buildFormBody("Средние потребительские цены на товары и услуги",
                token, objects, filters, "Российская Федерация", "31448", 0, TODAY);

        assertThat(body).contains("selectedFilterIds=33560_1540283");
        assertThat(body).contains("selectedFilterIds=33560_1540230");
        assertThat(EmisRequestForm.countParts(body, "selectedFilterIds=33560_")).isEqualTo(12);
    }

    @Test
    @DisplayName("isPeriodField: «Период» — да; «Год», «ОКАТО», «Виды товаров» — нет")
    void detectsPeriodField() {
        var filters = EmisPortalPage.parseFiltersFromPage(PAGE_HTML);
        assertThat(EmisRequestForm.isPeriodField(filters.fields().get("33560"))).isTrue();
        assertThat(EmisRequestForm.isPeriodField(filters.fields().get("33"))).isFalse();
        assertThat(EmisRequestForm.isPeriodField(filters.fields().get("30"))).isFalse();
        assertThat(EmisRequestForm.isPeriodField(filters.fields().get("32"))).isFalse();
        assertThat(EmisRequestForm.isPeriodField(new EmisField(
                "33560", "Период (месяц)", new java.util.LinkedHashMap<>()))).isTrue();
        assertThat(EmisRequestForm.isPeriodField(new EmisField(
                "3", "Годы", new java.util.LinkedHashMap<>()))).isFalse();
        assertThat(EmisRequestForm.isPeriodField(null)).isFalse();
    }

    @Test
    @DisplayName("recentMonths: окно заканчивается ПРОШЛЫМ месяцем (данные за текущий ещё не вышли)")
    void recentMonthsEndsWithPreviousMonth() {
        assertThat(EmisRequestForm.recentMonths(2, LocalDate.of(2026, 10, 28)))
                .containsExactly(9, 8);
        assertThat(EmisRequestForm.recentMonths(3, LocalDate.of(2026, 1, 15)))
                .containsExactly(12, 11, 10);
        assertThat(EmisRequestForm.recentMonths(0, LocalDate.of(2026, 10, 28))).isEmpty();
        assertThat(EmisRequestForm.recentMonths(50, LocalDate.of(2026, 10, 28))).hasSize(12);
    }

    @Test
    @DisplayName("countParts: счётчики для лога считаются по телу, а не по осям страницы (30611 добавляется fallback-ом)")
    void countsFormPartsFromBuiltBody() {
        var filters = EmisPortalPage.parseFiltersFromPage(PAGE_HTML);
        var objects = EmisPortalPage.extractObjectIds(PAGE_HTML);
        var token = EmisPortalPage.extractStrutsToken(PAGE_HTML);
        String body = EmisRequestForm.buildFormBody("Средние потребительские цены на товары и услуги",
                token, objects, filters, "Российская Федерация", "31448", 2, TODAY);

        assertThat(objects.line()).containsExactly("30", "32");
        assertThat(objects.column()).containsExactly("33", "33560");
        assertThat(EmisRequestForm.countParts(body, "lineObjectIds=")).isEqualTo(3);
        assertThat(EmisRequestForm.countParts(body, "columnObjectIds=")).isEqualTo(2);
        assertThat(EmisRequestForm.countParts(body, "selectedFilterIds=")).isEqualTo(13);
        assertThat(EmisRequestForm.countParts(body, "filterObjectIds=")).isEqualTo(1);
    }

    @Test
    @DisplayName("pickRegionValue: точное → вхождение → «российская…» → первое")
    void picksRegionValue() {
        var filters = EmisPortalPage.parseFiltersFromPage(PAGE_HTML);
        var okato = filters.fields().get("30");
        assertThat(EmisValues.pickRegionValue(okato, "Российская Федерация")).isEqualTo("1");
        assertThat(EmisValues.pickRegionValue(okato, "Белгородская")).isEqualTo("2");
        assertThat(EmisValues.pickRegionValue(okato, "Несуществующий регион")).isEqualTo("1");
    }

    @Test
    @DisplayName("code() = ROSSTAT (RecipeSource.valueOf(\"ROSSTAT\") обязан существовать)")
    void codeIsRosstat() {
        assertThat(provider(new FakeTransport()).code()).isEqualTo("ROSSTAT");
        assertThat(com.provision.entity.RecipeSource.valueOf("ROSSTAT")).isNotNull();
    }

    @Test
    @DisplayName("parseSnapshot: признак SDMX ищется в первых 64 КБ — глубже не заглядываем")
    void sniffsSdmxMarkerOnlyInFileHead() {
        String padded = "<?xml version=\"1.0\"?><!--" + "x".repeat(70_000) + "-->"
                + SDMX_XML.substring(SDMX_XML.indexOf("<GenericData"));

        assertThatThrownBy(() -> provider(new FakeTransport())
                .parseSnapshot(padded.getBytes(StandardCharsets.UTF_8), "padded.xml"))
                .isInstanceOf(IntegrationUnavailableException.class)
                .hasMessageContaining("не похож на SDMX-выгрузку");
    }

    @Test
    @DisplayName("parseSnapshot: SDMX без позиций и рядов — «выгрузка пустая», а не «синк успешен, 0»")
    void rejectsSdmxWithoutAnyData() {
        String xml = """
                <?xml version="1.0" encoding="UTF-8"?>
                <GenericData xmlns="http://www.SDMX.org/resources/SDMXML/schemas/v1_0/message"
                             xmlns:generic="http://www.SDMX.org/resources/SDMXML/schemas/v1_0/generic"
                             xmlns:structure="http://www.SDMX.org/resources/SDMXML/schemas/v1_0/structure">
                 <CodeLists>
                  <structure:CodeList id="32"><structure:Name>Виды товаров и услуг</structure:Name>
                  </structure:CodeList>
                 </CodeLists>
                 <DataSet/>
                </GenericData>
                """;

        assertThatThrownBy(() -> provider(new FakeTransport())
                .parseSnapshot(xml.getBytes(StandardCharsets.UTF_8), "no-data.xml"))
                .isInstanceOf(IntegrationUnavailableException.class)
                .hasMessageContaining("нет ни позиций справочника, ни ценовых рядов");
    }

    @Test
    @DisplayName("AU-05 parseSnapshot(InputStream): переразмер виден по declared-размеру — поток не читается вовсе")
    void rejectsOversizedStreamBeforeReadingIt() {
        var p = new RosstatEmisProvider("https://www.fedstat.ru", "31448",
                "Российская Федерация", 2, 1024L, new FakeTransport());
        CountingStream payload = new CountingStream(new byte[4096]);

        assertThatThrownBy(() -> p.parseSnapshot(payload, 2048L, "big.xml"))
                .isInstanceOf(IntegrationUnavailableException.class)
                .hasMessageContaining("2048 байт")
                .hasMessageContaining("превышает предел max-response-bytes=1024");
        assertThat(payload.reads).hasValue(0);
    }

    @Test
    @DisplayName("AU-05 parseSnapshot(InputStream): declared-размер врёт — разбор обрывается на пределе, а не съедает файл")
    void abortsRunawayStreamThatIsLargerThanDeclared() throws IOException {
        var p = new RosstatEmisProvider("https://www.fedstat.ru", "31448",
                "Российская Федерация", 2, 1024L, new FakeTransport());
        byte[] real = resourceBytes("emis/data-31448-real.xml");
        assertThat(real.length).isGreaterThan(1024);

        assertThatThrownBy(() -> p.parseSnapshot(
                new ByteArrayInputStream(real), 10L, "lies-about-size.xml"))
                .isInstanceOf(IntegrationUnavailableException.class)
                .hasMessageContaining("больше 1024 байт")
                .hasMessageContaining("чтение оборвано");
    }

    @Test
    @DisplayName("AU-05 parseSnapshot(InputStream): обрыв потока — IntegrationUnavailable, а не стектрейс StAX")
    void reportsBrokenStreamAsIntegrationUnavailable() {
        CountingStream payload = new CountingStream(new byte[8192]);
        payload.failOnRead = true;

        assertThatThrownBy(() -> provider(new FakeTransport())
                .parseSnapshot(payload, 8192L, "truncated.xml"))
                .isInstanceOf(IntegrationUnavailableException.class)
                .hasMessageContaining("truncated.xml")
                .hasMessageContaining("не удалось прочитать")
                .hasMessageContaining("Connection reset");
    }

    @Test
    @DisplayName("Сетевой отказ: DNS, таймаут и connect объясняются по-человечески, прочее — как есть")
    void explainsIoFailures() {
        assertThatThrownBy(providerFailingWith(new UnknownHostException("www.fedstat.ru"))::downloadSnapshot)
                .isInstanceOf(IntegrationUnavailableException.class)
                .hasMessageContaining("не удалось определить адрес fedstat.ru");
        assertThatThrownBy(providerFailingWith(new HttpTimeoutException("request timed out"))::downloadSnapshot)
                .isInstanceOf(IntegrationUnavailableException.class)
                .hasMessageContaining("превышен таймаут");
        assertThatThrownBy(providerFailingWith(new ConnectException("Connection refused"))::downloadSnapshot)
                .isInstanceOf(IntegrationUnavailableException.class)
                .hasMessageContaining("не удалось установить соединение с fedstat.ru");
        assertThatThrownBy(providerFailingWith(new IOException("connection reset"))::downloadSnapshot)
                .isInstanceOf(IntegrationUnavailableException.class)
                .hasMessageContaining("connection reset");
    }
}
