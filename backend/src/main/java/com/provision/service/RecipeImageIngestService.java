package com.provision.service;

import com.provision.entity.MediaAsset;
import com.provision.exception.ValidationException;
import com.provision.repository.MediaAssetRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Безопасная загрузка картинки блюда по введённому админом URL (шаг 4).
 *
 * <p>Правила жёсткие намеренно: это ручной ввод, а сервер ходит в сеть от имени приложения.
 * Только http/https, только публичные адреса, редиректы не выполняются, 5 c и 5 МБ,
 * MIME и сигнатура байтов обязаны совпадать, ImageIO подтверждает/decodes изображение.
 * Байты сохраняются один раз на sha256 (дедупликация).</p>
 */
@Component
@Slf4j
public class RecipeImageIngestService {

    public static final long MAX_BYTES = 5L * 1024 * 1024;
    public static final Duration TIMEOUT = Duration.ofSeconds(5);

    private static final int MAX_DIMENSION = 10_000;
    private static final long MAX_PIXELS = 20_000_000L;
    private static final Set<String> ALLOWED_MIME =
            Set.of("image/jpeg", "image/png", "image/webp", "image/gif");
    /** DNS-имена сервисов метаданных облаков (IP-адреса ловятся как link-local). */
    private static final Set<String> METADATA_HOSTS = Set.of(
            "metadata", "metadata.google.internal", "metadata.goog", "instance-data");

    private final MediaAssetRepository mediaAssetRepository;
    private final ImageTransport transport;

    public RecipeImageIngestService(MediaAssetRepository mediaAssetRepository,
                                    ImageTransport transport) {
        this.mediaAssetRepository = mediaAssetRepository;
        this.transport = transport;
    }

    /** Минимальный контракт HTTP-транспорта; в проде — JDK HttpClient, в тестах — мок. */
    public interface ImageTransport {
        record Fetched(int status, Map<String, List<String>> headers, InputStream body) {
            public String header(String name) {
                if (headers == null) return null;
                List<String> values = headers.get(name.toLowerCase(Locale.ROOT));
                return values == null || values.isEmpty() ? null : values.get(0);
            }
        }

        Fetched fetch(URI uri) throws IOException, InterruptedException;
    }

    /**
     * Скачать, проверить и положить картинку в media_assets.
     *
     * @throws IngestException на любое нарушение правил (400 через ValidationException)
     */
    public MediaAsset ingest(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new IngestException("URL картинки пуст");
        }
        String url = rawUrl.trim();
        if (url.length() > 2048) {
            throw new IngestException("URL картинки длиннее 2048 символов");
        }

        URI uri;
        try {
            uri = URI.create(url);
        } catch (IllegalArgumentException e) {
            throw new IngestException("Некорректный URL картинки: " + url);
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            throw new IngestException("Разрешены только http/https: " + url);
        }
        if (uri.getHost() == null || uri.getHost().isBlank()) {
            throw new IngestException("В URL нет хоста: " + url);
        }
        if (uri.getUserInfo() != null) {
            throw new IngestException("URL с userinfo не разрешён: " + url);
        }
        validateHost(uri.getHost());

        ImageTransport.Fetched fetched;
        try {
            fetched = transport.fetch(uri);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IngestException("Загрузка картинки прервана: " + url);
        } catch (IOException e) {
            throw new IngestException("Сеть недоступна для " + url + ": " + e.getMessage());
        }

        int status = fetched.status();
        if (status >= 300 && status < 400) {
            String location = fetched.header("location");
            throw new IngestException("Редирект не разрешён" + (location == null ? "" : ": " + location));
        }
        if (status < 200 || status >= 300) {
            throw new IngestException("Сервер вернул HTTP " + status + " для " + url);
        }

        String contentType = fetched.header("content-type");
        String mime = contentType == null ? "" : contentType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_MIME.contains(mime)) {
            // image/svg+xml запрещён явно: в SVG можно спрятать скрипт.
            throw new IngestException("Недопустимый MIME " + (mime.isEmpty() ? "(отсутствует)" : mime)
                    + "; разрешены image/jpeg, image/png, image/webp, image/gif");
        }

        String declaredLength = fetched.header("content-length");
        if (declaredLength != null && !declaredLength.isBlank()) {
            long length;
            try {
                length = Long.parseLong(declaredLength.trim());
            } catch (NumberFormatException e) {
                throw new IngestException("Некорректный Content-Length: " + declaredLength);
            }
            if (length > MAX_BYTES) {
                throw new IngestException("Картинка больше 5 МБ (Content-Length=" + length + ")");
            }
        }

        byte[] bytes = readLimited(fetched.body());
        verifySignature(bytes, mime);
        Dimensions dims = dimensions(bytes, mime);
        if (dims.width() <= 0 || dims.height() <= 0 || dims.width() > MAX_DIMENSION
                || dims.height() > MAX_DIMENSION || (long) dims.width() * dims.height() > MAX_PIXELS) {
            throw new IngestException("Слишком большие размеры изображения: "
                    + dims.width() + "x" + dims.height());
        }

        String sha256 = sha256(bytes);
        MediaAsset existing = mediaAssetRepository.findBySha256(sha256).orElse(null);
        if (existing != null) {
            log.info("Recipe image dedup: url={} sha256={} assetId={}", url, sha256, existing.getId());
            return existing;
        }
        MediaAsset saved = mediaAssetRepository.save(MediaAsset.builder()
                .sha256(sha256)
                .mime(mime)
                .bytes(bytes)
                .width(dims.width())
                .height(dims.height())
                .sourceUrl(url)
                .build());
        log.info("Recipe image stored: url={} mime={} bytes={} {}x{} sha256={} assetId={}",
                url, mime, bytes.length, dims.width(), dims.height(), sha256, saved.getId());
        return saved;
    }

    private byte[] readLimited(InputStream body) {
        if (body == null) {
            throw new IngestException("Сервер не прислал тело картинки");
        }
        try (GuardedStream in = new GuardedStream(body, MAX_BYTES, TIMEOUT)) {
            return in.readAllBytes();
        } catch (ImageTooLargeException e) {
            throw new IngestException("Картинка больше 5 МБ — чтение оборвано");
        } catch (IOException e) {
            throw new IngestException("Не удалось прочитать картинку: " + e.getMessage());
        }
    }

    private static void validateHost(String host) {
        String lower = host.toLowerCase(Locale.ROOT).replaceFirst("\\.$", "");
        if ("localhost".equals(lower) || lower.endsWith(".localhost") || METADATA_HOSTS.contains(lower)) {
            throw new IngestException("Локальный/служебный хост не разрешён: " + host);
        }
        InetAddress[] addresses;
        try {
            addresses = InetAddress.getAllByName(host);
        } catch (UnknownHostException e) {
            throw new IngestException("Хост не найден: " + host);
        }
        for (InetAddress address : addresses) {
            if (unsafe(address)) {
                throw new IngestException("Хост указывает на приватный/loopback/link-local адрес: "
                        + host + " -> " + address.getHostAddress());
            }
        }
    }

    private static boolean unsafe(InetAddress address) {
        if (address.isLoopbackAddress() || address.isLinkLocalAddress() || address.isSiteLocalAddress()
                || address.isAnyLocalAddress() || address.isMulticastAddress()) {
            return true;
        }
        byte[] ip = address.getAddress();
        // IPv6 unique local fc00::/7 (isSiteLocalAddress не всегда их ловит).
        if (address instanceof Inet6Address && (ip[0] & 0xFE) == 0xFC) {
            return true;
        }
        if (address instanceof Inet4Address && ip.length == 4) {
            int a = ip[0] & 0xFF;
            int b = ip[1] & 0xFF;
            // 100.64.0.0/10 (CGNAT) и 100.100.100.200 (метаданные Alibaba).
            if (a == 100 && ((b & 0xC0) == 64 || (b == 100 && (ip[2] & 0xFF) == 100
                    && (ip[3] & 0xFF) == 200))) {
                return true;
            }
        }
        // ::ffff:a.b.c.d — Inet6Address с отображённым IPv4.
        if (address instanceof Inet6Address && ip.length == 16) {
            boolean mapped = true;
            for (int i = 0; i < 10; i++) mapped &= ip[i] == 0;
            mapped &= ip[10] == 0xFF && ip[11] == 0xFF;
            if (mapped) {
                return (ip[12] & 0xFF) == 127 || (ip[12] & 0xFF) == 10
                        || (ip[12] & 0xFF) == 192 && (ip[13] & 0xFF) == 168
                        || (ip[12] & 0xFF) == 169 && (ip[13] & 0xFF) == 254
                        || (ip[12] & 0xFF) == 172 && ((ip[13] & 0xFF) & 0xF0) == 16;
            }
        }
        return false;
    }

    private static void verifySignature(byte[] bytes, String mime) {
        boolean valid;
        switch (mime) {
            case "image/png" -> valid = startsWith(bytes,
                    new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A});
            case "image/jpeg" -> valid = bytes.length >= 3
                    && (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8
                    && (bytes[2] & 0xFF) == 0xFF;
            case "image/gif" -> valid = startsWith(bytes, "GIF87a".getBytes(StandardCharsets.US_ASCII))
                    || startsWith(bytes, "GIF89a".getBytes(StandardCharsets.US_ASCII));
            case "image/webp" -> valid = bytes.length >= 12
                    && startsWith(bytes, "RIFF".getBytes(StandardCharsets.US_ASCII))
                    && startsWith(Arrays.copyOfRange(bytes, 8, 12),
                            "WEBP".getBytes(StandardCharsets.US_ASCII));
            default -> valid = false;
        }
        if (!valid) {
            throw new IngestException("Сигнатура байтов не соответствует " + mime);
        }
    }

    private static boolean startsWith(byte[] bytes, byte[] prefix) {
        if (bytes.length < prefix.length) return false;
        for (int i = 0; i < prefix.length; i++) {
            if (bytes[i] != prefix[i]) return false;
        }
        return true;
    }

    /** ImageIO даёт настоящие размеры; WebP стандартный ImageIO не читает — читаем заголовок. */
    private static Dimensions dimensions(byte[] bytes, String mime) {
        Dimensions dims = null;
        if (!"image/webp".equals(mime)) {
            try (ImageInputStream stream = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
                Iterator<ImageReader> readers = ImageIO.getImageReaders(stream);
                if (readers.hasNext()) {
                    ImageReader reader = readers.next();
                    try {
                        reader.setInput(stream);
                        dims = new Dimensions(reader.getWidth(0), reader.getHeight(0));
                    } finally {
                        reader.dispose();
                    }
                }
            } catch (IOException e) {
                throw new IngestException("Не удалось прочитать размеры изображения: " + e.getMessage());
            }
            // Полное декодирование — проверка, что это не «битая картинка».
            try {
                BufferedImage image = ImageIO.read(new ByteArrayInputStream(bytes));
                if (image == null) {
                    throw new IngestException("Не удалось декодировать изображение");
                }
            } catch (IOException e) {
                throw new IngestException("Не удалось декодировать изображение: " + e.getMessage());
            }
        } else {
            dims = webpDimensions(bytes);
            if (dims == null) {
                throw new IngestException("Не удалось прочитать размеры WebP");
            }
        }
        return dims;
    }

    private static Dimensions webpDimensions(byte[] b) {
        if (b.length < 30) return null;
        String chunk = new String(Arrays.copyOfRange(b, 12, 16), StandardCharsets.US_ASCII);
        int w, h;
        switch (chunk) {
            case "VP8 " -> {
                w = (b[26] & 0xFF) | ((b[27] & 0xFF) << 8);
                h = (b[28] & 0xFF) | ((b[29] & 0xFF) << 8);
                w &= 0x3FFF;
                h &= 0x3FFF;
            }
            case "VP8L" -> {
                if (b.length < 25) return null;
                w = 1 + (b[21] & 0xFF) + ((b[22] & 0x3F) << 8);
                h = 1 + ((b[22] & 0xC0) >> 6) + ((b[23] & 0xFF) << 2)
                        + ((b[24] & 0x0F) << 10);
            }
            case "VP8X" -> {
                w = 1 + (b[24] & 0xFF) + ((b[25] & 0xFF) << 8) + ((b[26] & 0xFF) << 16);
                h = 1 + (b[27] & 0xFF) + ((b[28] & 0xFF) << 8) + ((b[29] & 0xFF) << 16);
            }
            default -> {
                return null;
            }
        }
        return new Dimensions(w, h);
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 недоступен в JDK", e);
        }
    }

    private record Dimensions(int width, int height) {}

    private static final class ImageTooLargeException extends IOException {
        ImageTooLargeException() {
            super("_stream_overflow_");
        }
    }

    /**
     * Потоковый лимит + таймаут неактивности: watchdog закрывает поток, если от сервера
     * нет ни одного байта дольше 5 c. Ограничение по байтам не даёт выгрузить 100 МБ
     * при отсутствующем/лживом Content-Length.
     */
    private static final class GuardedStream extends FilterInputStream {
        private final long maxBytes;
        private final long timeoutNanos;
        private long total;
        private volatile long lastActivity = System.nanoTime();
        private volatile boolean closed;
        private final Thread watchdog;

        private GuardedStream(InputStream in, long maxBytes, Duration timeout) {
            super(in);
            this.maxBytes = maxBytes;
            this.timeoutNanos = timeout.toNanos();
            // Виртуальные потоки всегда daemon — отдельный флаг не нужен.
            this.watchdog = Thread.ofVirtual().unstarted(() -> {
                while (!closed) {
                    try {
                        Thread.sleep(100);
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                        return;
                    }
                    if (System.nanoTime() - lastActivity > timeoutNanos) {
                        try {
                            super.close();
                        } catch (IOException ignored) {
                            // reading stream will report the error
                        }
                        return;
                    }
                }
            });
            watchdog.start();
        }

        @Override
        public int read() throws IOException {
            checkTimeout();
            int b = super.read();
            if (b >= 0) count(1);
            else closed = true;
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            checkTimeout();
            int n = super.read(b, off, len);
            if (n > 0) count(n);
            else if (n < 0) closed = true;
            return n;
        }

        private void checkTimeout() throws IOException {
            if (System.nanoTime() - lastActivity > timeoutNanos) {
                throw new IOException("Таймаут чтения картинки (" + TIMEOUT.toSeconds() + " c)");
            }
        }

        private void count(long n) throws IOException {
            total += n;
            lastActivity = System.nanoTime();
            if (total > maxBytes) {
                throw new ImageTooLargeException();
            }
        }

        @Override
        public void close() throws IOException {
            closed = true;
            super.close();
        }
    }

    /** Поднятый на уровень API: 400 с понятным текстом через CatalogExceptionsHandler. */
    public static class IngestException extends ValidationException {
        public IngestException(String message) {
            super(message);
        }
    }
}
