package com.provision.integration;

import javax.xml.stream.XMLStreamReader;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Лёгкое дерево одного элемента SDMX (вынесено из SdmxStreamParser, R8). */
final class SdmxXmlNode {
    final String name;
    private final Map<String, String> attrs;
    final List<SdmxXmlNode> children = new ArrayList<>();
    final StringBuilder text = new StringBuilder();

    SdmxXmlNode(String name, Map<String, String> attrs) {
        this.name = name;
        this.attrs = attrs;
    }

    static SdmxXmlNode of(XMLStreamReader reader) {
        Map<String, String> attrs = new HashMap<>();
        for (int i = 0; i < reader.getAttributeCount(); i++) {
            attrs.put(reader.getAttributeLocalName(i), reader.getAttributeValue(i));
        }
        return new SdmxXmlNode(reader.getLocalName(), attrs);
    }

    /** Прямые потомки с указанным localName — аналог прежнего {@code children(parent, name)}. */
    List<SdmxXmlNode> byName(String localName) {
        List<SdmxXmlNode> out = new ArrayList<>();
        for (SdmxXmlNode child : children) {
            if (localName.equals(child.name)) {
                out.add(child);
            }
        }
        return out;
    }

    boolean hasAttr(String localName) {
        return attrs.containsKey(localName);
    }

    String attr(String localName) {
        return attrs.get(localName);
    }

    /** Текст элемента вместе с текстом потомков, как {@code Element.getTextContent()}. */
    String text() {
        return text.toString().trim();
    }
}
