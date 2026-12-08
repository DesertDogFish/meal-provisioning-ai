package com.provision.security;

import io.jsonwebtoken.io.DeserializationException;
import io.jsonwebtoken.io.Deserializer;
import io.jsonwebtoken.io.SerializationException;
import io.jsonwebtoken.io.Serializer;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.io.OutputStream;
import java.io.Reader;
import java.util.Map;

/**
 * k917: JSON-кодек claims для jjwt на Jackson 3 — вместо {@code jjwt-jackson},
 * который тянул в classpath Jackson 2 ({@code com.fasterxml.jackson.databind}).
 *
 * <p>jjwt принимает собственные {@link Serializer}/{@link Deserializer} через
 * {@code serializeToJsonWith}/{@code deserializeJsonWith}, поэтому отдельный
 * Jackson-2-модуль не нужен: JWT-claims — это {@code Map<String,Object>}, и
 * сериализовать их умеет Jackson 3, который в проекте уже основной.</p>
 *
 * <p>Формат не меняется: те же поля, тот же компактный JSON — старые access-токены
 * продолжают разбираться (это важно: токены живут 15 минут, но выпущены до деплоя).</p>
 */
@Component
public class JwtJsonCodec implements Serializer<Map<String, ?>>, Deserializer<Map<String, ?>> {

    private static final TypeReference<Map<String, Object>> CLAIMS_TYPE = new TypeReference<>() {};

    private final JsonMapper jsonMapper;

    public JwtJsonCodec() {
        this.jsonMapper = JsonMapper.builder().build();
    }

    @Override
    public byte[] serialize(Map<String, ?> claims) throws SerializationException {
        try {
            return jsonMapper.writeValueAsBytes(claims);
        } catch (RuntimeException e) {
            throw new SerializationException("Не удалось сериализовать claims JWT", e);
        }
    }

    @Override
    public void serialize(Map<String, ?> claims, OutputStream out) throws SerializationException {
        try {
            jsonMapper.writeValue(out, claims);
        } catch (RuntimeException e) {
            throw new SerializationException("Не удалось сериализовать claims JWT", e);
        }
    }

    @Override
    public Map<String, ?> deserialize(byte[] bytes) throws DeserializationException {
        try {
            return jsonMapper.readValue(bytes, CLAIMS_TYPE);
        } catch (RuntimeException e) {
            throw new DeserializationException("Не удалось разобрать claims JWT", e);
        }
    }

    @Override
    public Map<String, ?> deserialize(Reader reader) throws DeserializationException {
        try {
            return jsonMapper.readValue(reader, CLAIMS_TYPE);
        } catch (RuntimeException e) {
            throw new DeserializationException("Не удалось разобрать claims JWT", e);
        }
    }
}
