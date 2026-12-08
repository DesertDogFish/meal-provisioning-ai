package com.provision.integration;

import com.provision.exception.IntegrationUnavailableException;

import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;
import java.io.InputStream;
import java.util.ArrayDeque;
import java.util.Deque;

/**
 * Потоковый разбор SDMX GenericData (StAX) — ответ портала ЕМИСС и файл, загруженный админом.
 *
 * <p>Зачем не DOM (план {@code plans/done/2026-10-29-sdmx-stax-streaming.md}, дефект KB-1): полный
 * ряд выгрузки (все товары × 27 лет, один регион) — <b>65 076 787 байт</b>. DOM-разбор такого
 * ответа требовал ~130 МБ на {@code String} и пик 600–700 МБ heap, поэтому объём приходилось
 * резать предохранителем {@code integration.rosstat.max-response-bytes} и сужением окна.
 * StAX читает ответ потоком: в памяти живёт только ОДИН ряд ({@code Series}) или один словарь
 * ({@code CodeList}), а не весь документ, поэтому глубина истории и объём выгрузки больше не
 * ограничены heap — снимается и гап KB-2 (ось «Год» в запросе к порталу остаётся полной,
 * сужать её не нужно).</p>
 *
 * <p>Порядок элементов в ответе fedstat.ru: {@code Structure/CodeLists} идут ДО
 * {@code DataSet/Series}, поэтому словари измерений известны к первому ряду. На случай
 * обратного порядка ряды буферизуются (буфер рядов) и разбираются в конце —
 * в боевом ответе буфер пуст.</p>
 *
 * <p>Семантика разбора один в один повторяет прежний DOM-вариант (те же чистые функции
 * {@link EmisValues}: {@code findFieldByTitle}, {@code pickRegionValue},
 * {@code monthFromRuName}, {@code parsePeriod}, {@code parseDecimal}), поэтому существующие
 * фикстуры {@code RosstatEmisProviderTest} (включая боевую {@code emis/data-31448-real.xml})
 * проходят без правок.</p>
 *
 * <p>Безопасность: DTD и внешние сущности запрещены (замена прежнего
 * {@code disallow-doctype-decl} — защита от XXE сохраняется); пространства имён игнорируются
 * (работаем по {@code localName}, как и раньше: портал отдаёт то {@code GenericData},
 * то {@code generic:Series} с разными префиксами).</p>
 */
final class SdmxStreamParser {



    private SdmxStreamParser() {
    }

    /**
     * Разбор SDMX-ответа.
     *
     * @param in          поток с XML (закрывается вызывающим кодом)
     * @param regionTitle название региона из конфига — по нему выбирается код ОКАТО рядов
     * @param maxBytes    предел объёма ответа в байтах; ≤ 0 — без ограничения. При превышении
     *                    чтение обрывается (прежний DOM-вариант отказывался парсить уже
     *                    скачанный ответ целиком — память к тому моменту была потрачена)
     * @return слепок выгрузки: справочник позиций и ряды цен по региону
     */
    static EmisSnapshot parse(InputStream in, String regionTitle, long maxBytes) {
        SdmxState state = new SdmxState(regionTitle);
        XMLStreamReader reader = null;
        try {
            XMLInputFactory factory = XMLInputFactory.newInstance();
            // XXE: DTD и внешние сущности запрещены (аналог disallow-doctype-decl у DOM).
            factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
            factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
            factory.setProperty(XMLInputFactory.IS_NAMESPACE_AWARE, true);
            InputStream source = maxBytes > 0 ? new LimitedInputStream(in, maxBytes) : in;
            reader = factory.createXMLStreamReader(source);

            Deque<SdmxXmlNode> stack = new ArrayDeque<>();
            while (reader.hasNext()) {
                int event = reader.next();
                switch (event) {
                    case XMLStreamConstants.START_ELEMENT -> {
                        SdmxXmlNode node = SdmxXmlNode.of(reader);
                        if (!stack.isEmpty()) {
                            stack.peek().children.add(node);
                            stack.push(node);
                        } else if ("CodeList".equals(node.name) || "Series".equals(node.name)) {
                            // Захватываем только поддерево словаря или ряда: документ целиком
                            // в память не попадает (смысл потокового разбора).
                            stack.push(node);
                        }
                        // Прочие структурные элементы (GenericData, Structure, DataSet…) пропускаем.
                    }
                    case XMLStreamConstants.END_ELEMENT -> {
                        if (!stack.isEmpty()) {
                            SdmxXmlNode finished = stack.pop();
                            if (stack.isEmpty()) {
                                if ("CodeList".equals(finished.name)) {
                                    state.codeList(finished);
                                } else {
                                    state.series(finished);
                                }
                            }
                        }
                    }
                    // DOM-семантика getTextContent(): текст узла включает текст всех потомков,
                    // поэтому дописываем каждому узлу текущего захваченного поддерева.
                    case XMLStreamConstants.CHARACTERS, XMLStreamConstants.CDATA,
                         XMLStreamConstants.SPACE -> {
                        if (!stack.isEmpty()) {
                            String text = reader.getText();
                            for (SdmxXmlNode node : stack) {
                                node.text.append(text);
                            }
                        }
                    }
                    default -> {
                        // комментарии, PI, начало/конец документа — не нужны
                    }
                }
            }
            return state.finish();
        } catch (XMLStreamException e) {
            throw new IntegrationUnavailableException(
                    "ЕМИСС: SDMX-ответ не распознан: " + describe(e), e);
        } finally {
            closeQuietly(reader);
        }
    }

    private static String describe(XMLStreamException e) {
        String message = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
        return message.replaceAll("\\s+", " ").strip();
    }

    private static void closeQuietly(XMLStreamReader reader) {
        if (reader == null) {
            return;
        }
        try {
            reader.close();
        } catch (XMLStreamException | RuntimeException ignore) {
            // закрытие потока — забота вызывающего кода
        }
    }






}
