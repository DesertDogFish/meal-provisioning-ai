import java.util.Date;
import javax.persistence.EntityManager;
import javax.persistence.Query;
import java.sql.Statement;

class BackendFixtures {
  void bareDate() {
    // ruleid: provision.backend.no-bare-new-date
    Date now = new Date();
    // ok: provision.backend.no-bare-new-date
    Date fixed = new Date(0L);
  }

  void sqlConcat(EntityManager em, Statement st, String name) {
    // ruleid: provision.backend.no-native-sql-concat
    Query q1 = em.createNativeQuery("SELECT * FROM recipes WHERE name = " + name); // nosemgrep: java.lang.security.audit.sqli.jpa-sqli.jpa-sqli, java.lang.security.audit.formatted-sql-string.formatted-sql-string
    // ruleid: provision.backend.no-native-sql-concat
    Query q2 = em.createQuery(String.format("SELECT r FROM Recipe r WHERE r.name = '%s'", name)); // nosemgrep: java.lang.security.audit.sqli.jpa-sqli.jpa-sqli, java.lang.security.audit.formatted-sql-string.formatted-sql-string
    // ok: provision.backend.no-native-sql-concat
    Query q3 = em.createNativeQuery("SELECT * FROM recipes WHERE name = :name").setParameter("name", name);
    // ok: provision.backend.no-native-sql-concat
    st.execute("SELECT 1");
  }
}
