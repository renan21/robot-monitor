package br.com.robotmonitor;

import java.time.ZoneId;
import java.time.LocalDate;
import java.util.List;
import java.util.HashSet;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "robot")
public record RobotProperties(String sourceCollection, String summaryCollection,
        String checkpointCollection, String dateField, String resultField,
        ZoneId zone, String sourceFilterJson, String initialStartDate,
        String missingResultLabel, String productField, String activityField, String attendanceField) {
    public String dimensionalSummaryCollection() { return summaryCollection + "_v2"; }
    public String dimensionalCheckpointCollection() { return checkpointCollection + "_v2"; }

    public LocalDate firstBackfillDate() {
        return initialStartDate == null || initialStartDate.isBlank() ? null : LocalDate.parse(initialStartDate);
    }

    public RobotProperties {
        var collections = List.of(sourceCollection, summaryCollection, checkpointCollection, summaryCollection + "_v2", checkpointCollection + "_v2");
        if (collections.stream().anyMatch(String::isBlank) || new HashSet<>(collections).size() != collections.size()) {
            throw new IllegalArgumentException("As coleções devem ter nomes distintos e não vazios.");
        }
        if (dateField == null || dateField.isBlank() || dateField.startsWith("$") ||
                resultField == null || resultField.isBlank() || resultField.startsWith("$")) {
            throw new IllegalArgumentException("Configure os campos de data e resultado da origem.");
        }
        for (String field : new String[]{productField, activityField, attendanceField}) {
            if (field == null || field.isBlank() || field.startsWith("$")) {
                throw new IllegalArgumentException("Configure os três campos de dimensão da origem.");
            }
        }
        if (zone == null || missingResultLabel == null || missingResultLabel.isBlank()) {
            throw new IllegalArgumentException("Configure o fuso e a identificação de resultado ausente.");
        }
    }
}
