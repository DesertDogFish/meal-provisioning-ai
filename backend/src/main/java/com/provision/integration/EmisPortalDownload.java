package com.provision.integration;

import com.provision.exception.IntegrationUnavailableException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.io.PushbackInputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

/**
 * Скачивание свежей выгрузки ЕМИСС с портала: страница показателя → CSRF-токен → POST-форма
 * → потоковый разбор SDMX (R8: вынесено из {@link RosstatEmisProvider} — там остались
 * конфиг, «подключение» и разбор загруженного файла).
 *
 * <p>Кэша нет намеренно: единственная точка входа — кнопка «Синхронизировать», и её смысл —
 * положить в БД свежие данные, а не отдать вчерашние. Ошибки портала превращаются в
 * {@link IntegrationUnavailableException} с диагностикой фактического ответа: 3xx и HTML-заглушка
 * «CSRF блокировка» — это ОТКАЗ, а не повод идти по перенаправлению.</p>
 */
class EmisPortalDownload {

    private static final Logger log = LoggerFactory.getLogger(EmisPortalDownload.class);

    /**
     * Сколько байт начала ответа выгрузки читаем до разбора: там видны HTML-заглушка
     * «CSRF блокировка», пустое тело при 302 и прочий мусор, который портал отдаёт вместо
     * SDMX (дефекты №1/№3/№4 закрытого плана 2026-10-28-emis-download-csrf-and-volume).
     */
    private static final int HEAD_BYTES = 4096;

    private final String baseUrl;
    private final String indicatorId;
    private final String regionTitle;
    private final int periodMonths;
    private final long maxResponseBytes;
    private final Transport transport;

    EmisPortalDownload(String baseUrl, String indicatorId, String regionTitle,
                       int periodMonths, long maxResponseBytes, Transport transport) {
        this.baseUrl = baseUrl;
        this.indicatorId = indicatorId;
        this.regionTitle = regionTitle;
        this.periodMonths = periodMonths;
        this.maxResponseBytes = maxResponseBytes;
        this.transport = transport;
    }

    /**
     * Свежая выгрузка для синхронизации: страница показателя → токен → POST-форма → SDMX.
     * Исключения — {@link IntegrationUnavailableException} с диагностикой ответа портала.
     */
    EmisSnapshot download() {
        try (Session s = transport.open()) {
            PageResult page = s.get(baseUrl + "/indicator/" + indicatorId);
            if (page.status() == 403) throw new IntegrationUnavailableException(RosstatEmisProvider.ANTIBOT_403);
            if (page.status() != 200) {
                throw new IntegrationUnavailableException(
                        "ЕМИСС: HTTP " + page.status() + " при открытии показателя " + indicatorId);
            }
            StrutsToken token = EmisPortalPage.extractStrutsToken(page.body());
            if (token == null) {
                throw new IntegrationUnavailableException(
                        "ЕМИСС: не найден одноразовый CSRF-токен. Диагностика: "
                        + EmisPortalPage.pageDiagnostics(page.body()));
            }
            EmisFilters filters = EmisPortalPage.parseFiltersFromPage(page.body());
            if (filters == null || filters.fields().isEmpty()) {
                throw new IntegrationUnavailableException(
                        "ЕМИСС: не удалось разобрать справочник фильтров страницы показателя");
            }
            ObjectIds objects = EmisPortalPage.extractObjectIds(page.body());
            String title = EmisPortalPage.indicatorTitle(page.body(), filters);
            String body = EmisRequestForm.buildFormBody(title, token, objects, filters, regionTitle,
                    indicatorId, periodMonths, LocalDate.now());

            // R10: из лога должно быть видно, что именно мы отправили и что получили.
            // Счётчики берём ИЗ СОБРАННОГО ТЕЛА, а не из objects.line()/column(): оси
            // дополняются fallback-полями (вне left_columns/top_columns) уже внутри
            // buildFormBody, и на живой странице такая разница есть — 30611 «Единица
            // измерения» в осях не упомянут, но в lineObjectIds попадает.
            log.info("ЕМИСС: выгрузка SDMX indicator={} регион={} полей={} selectedFilterIds={} "
                            + "lineObjectIds={} columnObjectIds={} тело={} байт",
                    indicatorId, regionTitle, filters.fields().size(),
                    EmisRequestForm.countParts(body, "selectedFilterIds="),
                    EmisRequestForm.countParts(body, "lineObjectIds="), EmisRequestForm.countParts(body, "columnObjectIds="),
                    body.length());
            long startedAt = System.nanoTime();
            StreamResult data = s.postFormStream(
                    baseUrl + "/indicator/downloadData.do?format=sdmx", body);

            // Тело читаем потоком (KB-1), а для диагностики достаточно начала ответа: именно
            // там видны HTML-заглушка «CSRF блокировка», пустое тело при 302 и ответ не того типа.
            PushbackInputStream stream = new PushbackInputStream(data.body(), HEAD_BYTES);
            byte[] head = EmisTransport.readHead(stream, HEAD_BYTES);
            String headText = new String(head, StandardCharsets.UTF_8);
            boolean wholeBody = head.length < HEAD_BYTES;
            long millis = (System.nanoTime() - startedAt) / 1_000_000L;
            log.info("ЕМИСС: ответ выгрузки status={} contentType={} location={} начало={} байт{} "
                            + "за {} мс",
                    data.status(), data.contentType(), data.location(), head.length,
                    wholeBody ? " (тело прочитано целиком)" : " (тело не дочитано)", millis);

            // FIX (дефект №3): 3xx на POST — это ОТКАЗ портала, а не перенаправление, по
            // которому надо идти. Раньше HttpClient.Redirect.NORMAL уводил нас по Location
            // на /indicator/<id>.do, мы получали 200 + HTML страницы и сообщали «истёк
            // CSRF-токен» — то есть ставили неверный диагноз и чинили не то.
            if (data.status() >= 300 && data.status() < 400) {
                throw new IntegrationUnavailableException(
                        "ЕМИСС отклонил выгрузку: HTTP " + data.status()
                        + (data.location() == null || data.location().isBlank()
                                ? "" : ", Location: " + data.location())
                        + ". Портал так отвечает, когда комбинация фильтров не даёт данных, "
                        + "id значений фильтров неизвестны, либо запрос слишком широкий/узкий. "
                        + "Проверьте ROSSTAT_INDICATOR_ID, ROSSTAT_REGION, ROSSTAT_PERIOD_MONTHS"
                        + EmisTransport.describeHead(data, headText, wholeBody));
            }
            if (data.status() != 200) {
                throw new IntegrationUnavailableException(
                        "ЕМИСС: выгрузка данных завершилась HTTP " + data.status()
                        + EmisTransport.describeHead(data, headText, wholeBody));
            }
            // FIX (дефект №4): смотрим не только на префикс тела, но и на Content-Type —
            // эталон принимает text/xml и application/vnd.ms-excel. В сообщение кладём
            // фактический тип и начало тела: заглушку «CSRF блокировка» (127 байт) должно
            // быть видно в журнале, а не угадывать.
            if (EmisTransport.looksLikeHtml(headText) || !EmisTransport.looksLikeData(data.contentType())) {
                throw new IntegrationUnavailableException(
                        "ЕМИСС вернул не данные SDMX, а "
                        + (EmisTransport.looksLikeHtml(headText) ? "HTML-страницу" : "ответ другого типа")
                        + EmisTransport.describeHead(data, headText, wholeBody)
                        + ". Одноразовый CSRF-токен берётся заново при каждой попытке; "
                        + "если в теле «CSRF блокировка» — имя поля токена на портале "
                        + "изменилось (ожидаем значение input[name=struts.token.name])");
            }
            // Дефект №6 → KB-1: разбор потоковый, поэтому предел max-response-bytes обрывает
            // ЧТЕНИЕ по ходу разбора (прежний вариант отказывался парсить уже скачанный
            // целиком ответ — память к тому моменту была потрачена).
            EmisSnapshot parsed = RosstatEmisProvider.parseSdmx(stream, regionTitle, maxResponseBytes);
            log.info("ЕМИСС: выгрузка разобрана — категорий={} рядов цен={} (indicator={})",
                    parsed.catalog().size(), parsed.prices().size(), indicatorId);
            return parsed;
        } catch (IOException e) {
            throw new IntegrationUnavailableException("ЕМИСС недоступен: " + EmisTransport.friendlyIo(e), e);
        }
    }
}
