package br.com.robotmonitor;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;

import static com.mongodb.client.model.Filters.*;
import static com.mongodb.client.model.Sorts.ascending;

@RestController
public class DashboardController {
    private final MongoTemplate mongo;
    private final RobotProperties properties;
    private final Clock clock;

    public DashboardController(MongoTemplate mongo, RobotProperties properties, Clock clock) {
        this.mongo = mongo;
        this.properties = properties;
        this.clock = clock;
    }

    @GetMapping("/api/dashboard")
    public Dashboard dashboard(@RequestParam(required = false) String month) {
        var today = LocalDate.now(clock);
        var currentMonth = YearMonth.from(today);
        YearMonth selected;
        try {
            selected = month == null || month.isBlank() ? currentMonth : YearMonth.parse(month);
        } catch (DateTimeParseException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use o formato yyyy-MM.");
        }
        if (selected.isAfter(currentMonth)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Não é possível consultar meses futuros.");
        }
        var first = selected.atDay(1);
        var last = selected.equals(currentMonth) ? today : selected.atEndOfMonth();
        var rows = new ArrayList<DailyResult>();
        for (Document row : mongo.getCollection(properties.dimensionalSummaryCollection())
                .find(and(gte("dia", first.toString()), lte("dia", last.toString())))
                .sort(ascending("dia", "resultadoProcedimento"))) {
            rows.add(new DailyResult(row.getString("dia"), row.getString("resultadoProcedimento"),
                    ((Number) row.get("quantidade")).longValue(), row.getString("produto"),
                    row.getString("tipoAtividade"), row.getString("tipoAtendimento")));
        }
        var days = first.datesUntil(last.plusDays(1)).map(LocalDate::toString).toList();
        return new Dashboard(selected.toString(), currentMonth.toString(), today.toString(), days, rows);
    }

    public record DailyResult(String dia, String resultadoProcedimento, long quantidade,
                              String produto, String tipoAtividade, String tipoAtendimento) {}
    public record Dashboard(String month, String currentMonth, String today, List<String> days, List<DailyResult> rows) {}
}
