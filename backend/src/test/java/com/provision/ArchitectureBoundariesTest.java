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
 * <p>Шесть правил, ноль baseline-исключений (10.12.2026 / шаг 4 задачи
 * {@code tasks/architecture-boundaries.md}). {@code allowEmptyShould} НЕ используется.</p>
 */
class ArchitectureBoundariesTest {

    private static JavaClasses classes;

    @BeforeAll
    static void importClasses() {
        classes = new ClassFileImporter().importPackages("com.provision");
    }

    @Test
    void controllerMustNotDependOnRepository() {
        ArchRule rule = noClasses()
                .that().resideInAPackage("..controller..")
                .should().dependOnClassesThat().resideInAPackage("..repository..")
                .because("controller -> service -> repository, never controller -> repository (ADR 18)");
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
        ArchRule rule = methods()
                .that().areDeclaredInClassesThat().resideInAPackage("..controller..")
                .and().arePublic()
                .should(notReturnEntity())
                .because("controllers return DTOs, never JPA entities (ADR 18)");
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
    private static ArchCondition<JavaMethod> notReturnEntity() {
        return new ArchCondition<>("not return a JPA entity (raw or generic)") {
            @Override
            public void check(JavaMethod method, ConditionEvents events) {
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
