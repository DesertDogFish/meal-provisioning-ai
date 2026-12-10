package com.provision;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaMethod;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import com.tngtech.archunit.library.freeze.FreezingArchRule;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.methods;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noFields;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

/**
 * Исполняемые границы бэкенда — ADR 18 в ARCHITECTURE.md.
 *
 * <p>Базовые правила слоёв — жёсткие, без baseline. Правило циклов и новые правила
 * (field injection, параметры сервисов, размещение entity/repository, persistence в
 * контроллерах, циклы сервисов) обёрнуты в {@link FreezingArchRule}: существующий долг
 * заморожен в {@code src/test/resources/archunit_store}, падает только новый код
 * (10.12.2026). {@code allowEmptyShould} НЕ используется.</p>
 */
class ArchitectureBoundariesTest {

    private static JavaClasses classes;

    @BeforeAll
    static void importClasses() {
        classes = new ClassFileImporter()
                .withImportOption(location -> !location.contains("test-classes"))
                .importPackages("com.provision");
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
    void repositoryMustNotDependOnServiceOrController() {
        ArchRule rule = noClasses()
                .that().resideInAPackage("..repository..")
                .should().dependOnClassesThat().resideInAnyPackage("..service..", "..controller..")
                .because("repository is the lowest layer: controller -> service -> repository (ADR 18)");
        rule.check(classes);
    }

    // --- Новые правила: старый долг заморожен, новый код падает ---

    @Test
    void noFieldInjection() {
        ArchRule rule = freeze(noFields()
                .should().beAnnotatedWith(Autowired.class)
                .because("constructor injection only (coding-rules: SOLID и чистота кода)"));
        rule.check(classes);
    }

    @Test
    void serviceMethodsHaveAtMostFiveParameters() {
        ArchRule rule = freeze(methods()
                .that().arePublic()
                .and().areDeclaredInClassesThat().resideInAPackage("..service..")
                .should(haveAtMostParameters(5))
                .because("public service methods take <=5 params; otherwise use a request record"));
        rule.check(classes);
    }

    @Test
    void entitiesLiveInEntityPackage() {
        ArchRule rule = freeze(classes()
                .that().areAnnotatedWith(jakarta.persistence.Entity.class)
                .should().resideInAPackage("..entity..")
                .because("JPA entities live in ..entity.. only"));
        rule.check(classes);
    }

    @Test
    void springDataRepositoriesLiveInRepositoryPackage() {
        ArchRule rule = freeze(classes()
                .that().areAssignableTo(org.springframework.data.repository.Repository.class)
                .and().areInterfaces()
                .should().resideInAPackage("..repository..")
                .because("Spring Data repositories live in ..repository.. only"));
        rule.check(classes);
    }

    @Test
    void controllersDoNotTouchPersistenceApi() {
        freeze(noClasses()
                .that().resideInAPackage("..controller..")
                .should().dependOnClassesThat()
                .haveFullyQualifiedName("jakarta.persistence.EntityManager")
                .because("controllers use services, not EntityManager")).check(classes);
        freeze(noClasses()
                .that().resideInAPackage("..controller..")
                .should().dependOnClassesThat()
                .haveFullyQualifiedName("org.springframework.jdbc.core.JdbcTemplate")
                .because("controllers use services, not JdbcTemplate")).check(classes);
    }

    @Test
    void serviceSlicesAreAcyclic() {
        ArchRule rule = freeze(slices().matching("com.provision.service.(*)..")
                .should().beFreeOfCycles()
                .because("service subpackages must stay acyclic"));
        rule.check(classes);
    }

    /** Замораживает текущие нарушения: падает только на новых. */
    private static ArchRule freeze(ArchRule rule) {
        return FreezingArchRule.freeze(rule);
    }

    private static ArchCondition<JavaMethod> haveAtMostParameters(int max) {
        return new ArchCondition<>("have at most " + max + " parameters") {
            @Override
            public void check(JavaMethod method, ConditionEvents events) {
                int count = method.getRawParameterTypes().size();
                if (count > max) {
                    events.add(SimpleConditionEvent.violated(method,
                            method.getDescription() + " has " + count + " parameters, max " + max));
                }
            }
        };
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
