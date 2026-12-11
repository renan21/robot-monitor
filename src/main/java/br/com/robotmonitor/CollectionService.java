package br.com.robotmonitor;

import com.mongodb.client.MongoCollection;
import com.mongodb.client.model.IndexOptions;
import com.mongodb.client.model.Indexes;
import com.mongodb.client.model.UpdateOptions;
import org.bson.Document;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.LocalDate;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static com.mongodb.client.model.Filters.*;
import static com.mongodb.client.model.Updates.*;

@Service
public class CollectionService {
    private static final Logger log = LoggerFactory.getLogger(CollectionService.class);
    private static final String CHECKPOINT_ID = "daily-collection";
    private final MongoTemplate mongo;
    private final RobotProperties properties;
    private final Clock clock;

    public CollectionService(MongoTemplate mongo, RobotProperties properties, Clock clock) {
        this.mongo = mongo;
        this.properties = properties;
        this.clock = clock;
    }

    // One instance of this application must own each summary/checkpoint pair.
    public synchronized void collect() {
        var startedAt = clock.instant();
        var today = startedAt.atZone(properties.zone()).toLocalDate();
        if (!mongo.collectionExists(properties.sourceCollection())) {
            throw new IllegalStateException("Coleção de origem não encontrada: " + properties.sourceCollection());
        }
        var source = mongo.getCollection(properties.sourceCollection());
        var summary = mongo.getCollection(properties.dimensionalSummaryCollection());
        var checkpoint = mongo.getCollection(properties.dimensionalCheckpointCollection());
        summary.createIndex(Indexes.ascending("dia", "resultadoProcedimento", "produto", "tipoAtividade", "tipoAtendimento"), new IndexOptions().unique(true));

        // Prevent reusing a checkpoint with a different origin, filter, timezone or result mapping.
        var extraFilter = properties.sourceFilterJson() == null || properties.sourceFilterJson().isBlank()
                ? new Document() : Document.parse(properties.sourceFilterJson());
        var identity = new Document("source", properties.sourceCollection())
                .append("summary", properties.dimensionalSummaryCollection()).append("dateField", properties.dateField())
                .append("resultField", properties.resultField()).append("zone", properties.zone().getId())
                .append("schemaVersion", 2).append("productField", properties.productField())
                .append("activityField", properties.activityField()).append("attendanceField", properties.attendanceField())
                .append("filter", extraFilter).append("missingResultLabel", properties.missingResultLabel());
        var state = checkpoint.find(eq("_id", CHECKPOINT_ID)).first();
        if (state != null && !identity.equals(state.get("identity"))) {
            throw new IllegalStateException("A configuração mudou. Use novas coleções de resumo e controle, ou refaça a carga conscientemente.");
        }
        var lastDay = state == null ? null : LocalDate.parse(state.getString("ultimoDia"));
        var period = CollectionPeriod.calculate(today, lastDay, properties.firstBackfillDate());
        log.info("Coleta de {} até {} (inclusive), fuso {}", period.start(), period.end(), properties.zone());

        // End the query at startup time: today's result is provisional.
        var start = Date.from(period.start().atStartOfDay(properties.zone()).toInstant());
        var end = Date.from(startedAt);
        var range = new Document(properties.dateField(), new Document("$gte", start).append("$lt", end));
        var match = extraFilter.isEmpty() ? range : new Document("$and", List.of(range, extraFilter));
        var dayExpression = new Document("$dateToString", new Document("format", "%Y-%m-%d")
                .append("date", "$" + properties.dateField()).append("timezone", properties.zone().getId()));
        var resultExpression = new Document("$ifNull", List.of("$" + properties.resultField(), properties.missingResultLabel()));
        var groupKey = new Document("dia", dayExpression).append("resultadoProcedimento", resultExpression)
                .append("produto", dimensionExpression(properties.productField()))
                .append("tipoAtividade", dimensionExpression(properties.activityField()))
                .append("tipoAtendimento", dimensionExpression(properties.attendanceField()));
        var pipeline = List.of(new Document("$match", match),
                new Document("$group", new Document("_id", groupKey).append("quantidade", new Document("$sum", 1))));

        Map<String, Map<ResultKey, Long>> grouped = new HashMap<>();
        // Complete and validate aggregation before modifying the summary.
        for (Document row : source.aggregate(pipeline).allowDiskUse(true)) {
            var key = row.get("_id", Document.class);
            var result = key.get("resultadoProcedimento");
            if (!(result instanceof String text)) {
                throw new IllegalStateException("resultadoProcedimento precisa ser String. Encontrado: " + result);
            }
            grouped.computeIfAbsent(key.getString("dia"), ignored -> new HashMap<>())
                    .put(new ResultKey(text, dimension(key, "produto"), dimension(key, "tipoAtividade"),
                            dimension(key, "tipoAtendimento")), ((Number) row.get("quantidade")).longValue());
        }

        long total = 0;
        for (var day = period.start(); !day.isAfter(period.end()); day = day.plusDays(1)) {
            var counts = grouped.getOrDefault(day.toString(), Map.of());
            persistDay(summary, day.toString(), counts);
            long dailyTotal = counts.values().stream().mapToLong(Long::longValue).sum();
            total += dailyTotal;
            log.info("Dia {}: {} combinações distintas, {} execuções", day, counts.size(), dailyTotal);
        }
        // Advance only after every write succeeds. If interrupted, next run recomputes the interval.
        checkpoint.updateOne(eq("_id", CHECKPOINT_ID), combine(set("ultimoDia", today.toString()),
                set("ultimaColetaEm", Date.from(clock.instant())), set("identity", identity)), new UpdateOptions().upsert(true));
        log.info("Coleta concluída: {} execuções consolidadas no intervalo", total);
    }

    // Preserve missing values as BSON null, distinct from any actual string.
    private static Document dimensionExpression(String field) {
        return new Document("$ifNull", java.util.Arrays.asList("$" + field, null));
    }

    private static String dimension(Document row, String field) {
        Object value = row.get(field);
        if (value == null || value instanceof String) return (String) value;
        throw new IllegalStateException(field + " precisa ser String ou null. Encontrado: " + value);
    }

    private record ResultKey(String resultado, String produto, String atividade, String atendimento) {
        static ResultKey from(Document row) {
            return new ResultKey(row.getString("resultadoProcedimento"), row.getString("produto"),
                    row.getString("tipoAtividade"), row.getString("tipoAtendimento"));
        }
    }

    private void persistDay(MongoCollection<Document> summary, String day, Map<ResultKey, Long> counts) {
        for (var entry : counts.entrySet()) {
            var key = entry.getKey();
            var filter = and(eq("dia", day), eq("resultadoProcedimento", key.resultado()),
                    eq("produto", key.produto()), eq("tipoAtividade", key.atividade()),
                    eq("tipoAtendimento", key.atendimento()));
            summary.updateOne(filter, combine(set("dia", day), set("resultadoProcedimento", key.resultado()),
                    set("produto", key.produto()), set("tipoAtividade", key.atividade()),
                    set("tipoAtendimento", key.atendimento()), set("quantidade", entry.getValue())),
                    new UpdateOptions().upsert(true));
        }
        // Compare full keys; removing by result alone would discard other dimension combinations.
        if (counts.isEmpty()) {
            summary.deleteMany(eq("dia", day));
        } else {
            for (Document row : summary.find(eq("dia", day))) {
                if (!counts.containsKey(ResultKey.from(row))) {
                    summary.deleteOne(eq("_id", row.get("_id")));
                }
            }
        }
    }
}
