package br.com.robotmonitor;

import org.junit.jupiter.api.Test;
import java.time.ZoneId;
import static org.junit.jupiter.api.Assertions.*;

class RobotPropertiesTest {
    private RobotProperties properties(String source, String summary, String checkpoint) {
        return new RobotProperties(source, summary, checkpoint, "dataExecucao", "resultadoProcedimento",
                ZoneId.of("America/Sao_Paulo"), "", "", "SEM_RESULTADO", "produto", "tipoAtividade", "tipoAtendimento");
    }
    @Test void preservesOriginalCollectionsAndUsesIndependentNames() {
        var p = properties("origem", "resumo", "controle");
        assertEquals("resumo", p.summaryCollection());
        assertEquals("resumo_v2", p.dimensionalSummaryCollection());
        assertEquals("controle_v2", p.dimensionalCheckpointCollection());
    }
    @Test void rejectsCollisionWithOriginalCollection() {
        assertThrows(IllegalArgumentException.class, () -> properties("resumo_v2", "resumo", "controle"));
    }
}
