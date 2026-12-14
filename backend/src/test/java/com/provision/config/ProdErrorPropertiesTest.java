package com.provision.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.web.ErrorProperties;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * k2570 (Migration Upgrade): с профилем {@code prod} приложение не стартовало на любой БД.
 *
 * <p>Spring Boot 4 переименовал {@code server.error.*} в {@code spring.web.error.*} и сделал
 * {@code include-message} перечислением ({@code always|never|on_param}). В
 * {@code application-prod.yml} осталось булево {@code false} из Boot 3: биндинг падал с
 * {@code No enum constant ... IncludeAttribute.false} до открытия порта, поэтому
 * {@code curl /api/v1/meta} в CI не отвечал за 300 c.</p>
 *
 * <p>Проверяем именно связывание прод-конфига (без Spring-контекста и БД, R2): загружаем
 * {@code application-prod.yml} как источник свойств и биндим в {@link ErrorProperties}.</p>
 */
class ProdErrorPropertiesTest {

    @Test
    @DisplayName("application-prod.yml: spring.web.error связывается в ErrorProperties (include-message — enum, не boolean)")
    void prodProfileErrorPropertiesBind() throws Exception {
        StandardEnvironment env = new StandardEnvironment();
        new YamlPropertySourceLoader()
                .load("application-prod", new ClassPathResource("application-prod.yml"))
                .forEach(source -> env.getPropertySources().addFirst(source));

        ErrorProperties props = Binder.get(env)
                .bind("spring.web.error", Bindable.of(ErrorProperties.class))
                .orElseThrow(() -> new AssertionError("spring.web.error не связался с ErrorProperties"));

        assertThat(props.getIncludeMessage())
                .as("prod не должен отдавать текст ошибок наружу")
                .isEqualTo(ErrorProperties.IncludeAttribute.NEVER);
    }
}
