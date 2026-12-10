package com.provision.service;

import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

/**
 * Продовый HTTP-транспорт для {@link RecipeImageIngestService}: JDK HttpClient, как и
 * в остальном бэкенде ({@code PoliteFetcher}, {@code JdkEmisTransport}) — новой зависимости нет.
 *
 * <p>Redirect.NEVER принципиален: сервер сам проверяет адрес до запроса, а редирект
 * мог бы увести на приватный IP после проверки. Таймаут 5 c — и на соединение, и на обмен.</p>
 */
@Component
public class JdkImageTransport implements RecipeImageIngestService.ImageTransport {

    public static final String USER_AGENT = "MealProvisioningBot/1.0 (+recipe image fetch)";

    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(RecipeImageIngestService.TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    @Override
    public Fetched fetch(URI uri) throws IOException, InterruptedException {
        HttpRequest request = HttpRequest.newBuilder(uri)
                .timeout(RecipeImageIngestService.TIMEOUT)
                .header("User-Agent", USER_AGENT)
                .header("Accept", "image/jpeg,image/png,image/webp,image/gif")
                .GET()
                .build();
        HttpResponse<java.io.InputStream> response =
                http.send(request, HttpResponse.BodyHandlers.ofInputStream());
        return new Fetched(response.statusCode(), response.headers().map(), response.body());
    }
}
