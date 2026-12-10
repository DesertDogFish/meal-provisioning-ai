package com.provision.service;

import com.provision.entity.MediaAsset;
import com.provision.repository.MediaAssetRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Безопасный ингест картинки по ручному URL (шаг 4 задачи recipe-image-manual-url).
 * Каждый запрет — отдельный кейс; сети нет, транспорт подменён.
 */
@ExtendWith(MockitoExtension.class)
@DisplayName("RecipeImageIngest: безопасная загрузка картинки по URL")
class RecipeImageIngestServiceTest {

    // Публичный IP-литерал: в песочнице нет DNS, а сеть всё равно подменена моком.
    private static final String URL = "https://93.184.216.34/dish.png";

    @Mock private MediaAssetRepository mediaAssetRepository;
    @Mock private RecipeImageIngestService.ImageTransport transport;

    private RecipeImageIngestService service;

    @BeforeEach
    void setUp() {
        service = new RecipeImageIngestService(mediaAssetRepository, transport);
    }

    private static byte[] png(int width, int height) throws IOException {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    private static RecipeImageIngestService.ImageTransport.Fetched fetched(
            int status, String contentType, Long contentLength, byte[] bytes) {
        Map<String, List<String>> headers = new java.util.HashMap<>();
        if (contentType != null) headers.put("content-type", List.of(contentType));
        if (contentLength != null) headers.put("content-length", List.of(String.valueOf(contentLength)));
        return new RecipeImageIngestService.ImageTransport.Fetched(
                status, headers, new ByteArrayInputStream(bytes));
    }

    private static RecipeImageIngestService.ImageTransport.Fetched ok(byte[] bytes) {
        return fetched(200, "image/png", (long) bytes.length, bytes);
    }

    private void assertRejected(String url) {
        assertThatThrownBy(() -> service.ingest(url))
                .isInstanceOf(RecipeImageIngestService.IngestException.class);
        verify(mediaAssetRepository, never()).save(any());
    }

    @Test
    @DisplayName("только http/https: ftp отклоняется без запроса")
    void rejectsNonHttpScheme() throws Exception {
        assertRejected("ftp://cdn.example.com/dish.png");
        verify(transport, never()).fetch(any());
    }

    @Test
    @DisplayName("отклоняется loopback (127.0.0.1)")
    void rejectsLoopback() throws Exception {
        assertRejected("http://127.0.0.1/dish.png");
        verify(transport, never()).fetch(any());
    }

    @Test
    @DisplayName("отклоняется localhost по имени")
    void rejectsLocalhostName() throws Exception {
        assertRejected("http://localhost/dish.png");
        verify(transport, never()).fetch(any());
    }

    @Test
    @DisplayName("отклоняется приватный IP (10/8)")
    void rejectsPrivateIp() throws Exception {
        assertRejected("http://10.0.0.5/dish.png");
        verify(transport, never()).fetch(any());
    }

    @Test
    @DisplayName("отклоняется link-local и cloud metadata (169.254.169.254)")
    void rejectsMetadataIp() throws Exception {
        assertRejected("http://169.254.169.254/latest/meta-data/");
        verify(transport, never()).fetch(any());
    }

    @Test
    @DisplayName("отклоняется IPv6 loopback")
    void rejectsIpv6Loopback() throws Exception {
        assertRejected("http://[::1]/dish.png");
        verify(transport, never()).fetch(any());
    }

    @Test
    @DisplayName("редирект не выполняется — даже если ведёт на публичный URL")
    void rejectsRedirect() throws Exception {
        URI uri = URI.create(URL);
        Map<String, List<String>> headers = Map.of("location", List.of("https://other.example.com/a.png"));
        when(transport.fetch(uri)).thenReturn(new RecipeImageIngestService.ImageTransport.Fetched(
                302, headers, InputStream.nullInputStream()));

        assertThatThrownBy(() -> service.ingest(URL))
                .isInstanceOf(RecipeImageIngestService.IngestException.class)
                .hasMessageContaining("Редирект");
        verify(mediaAssetRepository, never()).save(any());
    }

    @Test
    @DisplayName("Content-Length > 5 МБ отклоняется до чтения тела")
    void rejectsDeclaredLength() throws Exception {
        when(transport.fetch(URI.create(URL))).thenReturn(fetched(
                200, "image/png", RecipeImageIngestService.MAX_BYTES + 1, png(2, 2)));

        assertThatThrownBy(() -> service.ingest(URL))
                .isInstanceOf(RecipeImageIngestService.IngestException.class)
                .hasMessageContaining("5 МБ");
        verify(mediaAssetRepository, never()).save(any());
    }

    @Test
    @DisplayName("поток > 5 МБ обрывается, даже если Content-Length не объявлен")
    void rejectsStreamedOverflow() throws Exception {
        byte[] bytes = png(2, 2);
        long declared = RecipeImageIngestService.MAX_BYTES + 1;
        when(transport.fetch(URI.create(URL))).thenReturn(
                new RecipeImageIngestService.ImageTransport.Fetched(200,
                        Map.of("content-type", List.of("image/png")),
                        new RepeatedInputStream(declared, bytes)));

        assertThatThrownBy(() -> service.ingest(URL))
                .isInstanceOf(RecipeImageIngestService.IngestException.class)
                .hasMessageContaining("5 МБ");
        verify(mediaAssetRepository, never()).save(any());
    }

    @Test
    @DisplayName("SVG MIME запрещён")
    void rejectsSvgMime() throws Exception {
        when(transport.fetch(URI.create(URL))).thenReturn(fetched(
                200, "image/svg+xml", 10L, "<svg/>".getBytes(StandardCharsets.UTF_8)));

        assertRejected(URL);
    }

    @Test
    @DisplayName("SVG под видом image/png ловится по сигнатуре")
    void rejectsSvgBytesWithPngMime() throws Exception {
        when(transport.fetch(URI.create(URL))).thenReturn(ok(
                "<svg xmlns='http://www.w3.org/2000/svg'></svg>".getBytes(StandardCharsets.UTF_8)));

        assertRejected(URL);
    }

    @Test
    @DisplayName("не-картинка с MIME image/png ловится по сигнатуре")
    void rejectsWrongSignature() throws Exception {
        when(transport.fetch(URI.create(URL))).thenReturn(ok(
                "это не картинка".getBytes(StandardCharsets.UTF_8)));

        assertRejected(URL);
    }

    @Test
    @DisplayName("битые байты с верной сигнатурой ловятся ImageIO")
    void rejectsUndecodableImage() throws Exception {
        // Сигнатура PNG на месте, но файл обрезан посреди IHDR.
        byte[] broken = java.util.Arrays.copyOf(png(3, 3), 20);
        when(transport.fetch(URI.create(URL))).thenReturn(ok(broken));

        assertRejected(URL);
    }

    @Test
    @DisplayName("успех: PNG сохраняется с sha256 и настоящими width/height")
    void storesPngWithDimensions() throws Exception {
        byte[] bytes = png(7, 5);
        when(mediaAssetRepository.findBySha256(anyString())).thenReturn(Optional.empty());
        when(mediaAssetRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(transport.fetch(URI.create(URL))).thenReturn(ok(bytes));

        MediaAsset asset = service.ingest(URL);

        assertThat(asset.getMime()).isEqualTo("image/png");
        assertThat(asset.getWidth()).isEqualTo(7);
        assertThat(asset.getHeight()).isEqualTo(5);
        assertThat(asset.getSha256()).hasSize(64);
        assertThat(asset.getBytes()).isEqualTo(bytes);
        assertThat(asset.getSourceUrl()).isEqualTo(URL);
        verify(mediaAssetRepository).save(any());
    }

    @Test
    @DisplayName("дедупликация: тот же sha256 возвращает существующий ассет без новой строки")
    void deduplicatesBySha256() throws Exception {
        byte[] bytes = png(2, 2);
        MediaAsset existing = MediaAsset.builder().id(42L).sha256("known").mime("image/png")
                .bytes(bytes).width(2).height(2).sourceUrl(URL).build();
        when(mediaAssetRepository.findBySha256(anyString())).thenReturn(Optional.of(existing));
        when(transport.fetch(URI.create(URL))).thenReturn(ok(bytes));

        MediaAsset asset = service.ingest(URL);

        assertThat(asset).isSameAs(existing);
        verify(mediaAssetRepository, never()).save(any());
    }

    /** Бесконечный поток заданной длины без Content-Length — проверка потокового капа. */
    private static final class RepeatedInputStream extends InputStream {
        private final byte[] pattern;
        private long remaining;

        private RepeatedInputStream(long length, byte[] pattern) {
            this.remaining = length;
            this.pattern = pattern;
        }

        @Override
        public int read() {
            if (remaining <= 0) return -1;
            remaining--;
            return pattern[(int) (remaining % pattern.length)] & 0xFF;
        }

        @Override
        public int read(byte[] b, int off, int len) {
            if (remaining <= 0) return -1;
            int n = (int) Math.min(len, remaining);
            for (int i = 0; i < n; i++) b[off + i] = (byte) read();
            return n;
        }
    }
}
