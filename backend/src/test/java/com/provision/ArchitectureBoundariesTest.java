package com.provision;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaMethod;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.methods;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

/**
 * Исполняемые границы бэкенда — ADR 18 в ARCHITECTURE.md.
 *
 * <p>Baseline (10.12.2026, зафиксирован RED-прогоном) — узкий и только по именам классов:
 * <ul>
 *   <li>{@code MediaController} — 3 зависимости от {@code MediaAssetRepository} (правило 1);</li>
 *   <li>{@code EmisController.prices} — возвращает {@code List<EmisPrice>} (правило 4).</li>
 * </ul>
 * Остальные 4 правила зелёные без исключений. Исключения удаляются вместе с исправлением кода,
 * не расширяются. {@code allowEmptyShould} НЕ используется.
 */
class ArchitectureBoundariesTest {

    private static JavaClasses classes;

    @BeforeAll
    static void importClasses() {
        classes = new ClassFileImporter().importPackages("com.provision");
    }

    @Test
    void controllerMustNotDependOnRepository() {
        // Baseline: MediaController читает MediaAssetRepository напрямую (3 зависимости).
        ArchRule rule = noClasses()
                .that().resideInAPackage("..controller..")
                .and().doNotHaveFullyQualifiedName("com.provision.controller.MediaController")
                .should().dependOnClassesThat().resideInAPackage("..repository..")
                .because("controller -> service -> repository, never controller -> repository (ADR 18); "
                        + "baseline: MediaController, remove with the refactor");
        rule.check(classes);
    }

    @Test
    void serviceMustNotDependOnController() {
        ArchRule rule = noClasses()
                .that().resideInAPackage("..service..")
                .should().dependOnClassesThat().resideInAPackage("..controller..")
                .because("service must not know about the web layer (ADR 18)");
        rule.check(classes);
    }

    @Test
    void transactionalOnlyInService() {
        ArchRule rule = classes()
                .that().areAnnotatedWith(org.springframework.transaction.annotation.Transactional.class)
                .should().resideInAPackage("..service..")
                .because("@Transactional belongs to the service layer only (ADR 18)");
        rule.check(classes);
    }

    @Test
    void entityMustNotBeReturnedFromController() {
        // Baseline: EmisController.prices возвращает List<EmisPrice> (сущность в generic-возврате).
        ArchRule rule = methods()
                .that().areDeclaredInClassesThat().resideInAPackage("..controller..")
                .and().arePublic()
                .should(notReturnEntityExceptBaseline())
                .because("controllers return DTOs, never JPA entities (ADR 18); "
                        + "baseline: EmisController.prices, remove with the refactor");
        rule.check(classes);
    }

    @Test
    void integrationMustNotImportController() {
        ArchRule rule = noClasses()
                .that().resideInAPackage("..integration..")
                .should().dependOnClassesThat().resideInAPackage("..controller..")
                .because("integration package is transport/contract code, not web layer (ADR 18)");
        rule.check(classes);
    }

    @Test
    void layersMustBeAcyclic() {
        slices().matching("com.provision.(*)..")
                .should().beFreeOfCycles()
                .because("controller -> service -> repository must stay acyclic (ADR 18)");
    }

    /** Проверяет и raw, и параметризованные типы возврата (например, List&lt;EmisPrice&gt;). */
    private static ArchCondition<JavaMethod> notReturnEntityExceptBaseline() {
        return new ArchCondition<>("not return a JPA entity (raw or generic), except the narrow baseline") {
            @Override
            public void check(JavaMethod method, ConditionEvents events) {
                // Единственное baseline-исключение: EmisController.prices -> List<EmisPrice>.
                if (method.getOwner().getName().equals("com.provision.controller.EmisController")
                        && method.getName().equals("prices")) {
                    return;
                }
                for (JavaClass type : method.getReturnType().getAllInvolvedRawTypes()) {
                    if (type.getPackageName().contains(".entity")) {
                        events.add(SimpleConditionEvent.violated(method,
                                method.getDescription() + " returns entity " + type.getName()));
                    }
                }
            }
        };
    }
}
