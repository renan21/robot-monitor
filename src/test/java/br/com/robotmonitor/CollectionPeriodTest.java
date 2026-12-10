package br.com.robotmonitor;

import org.junit.jupiter.api.Test;
import java.time.LocalDate;
import static org.junit.jupiter.api.Assertions.*;

class CollectionPeriodTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 10);
    @Test void firstRunStartsAtMonthBeginning() {
        assertEquals(new CollectionPeriod(TODAY.withDayOfMonth(1), TODAY), CollectionPeriod.calculate(TODAY, null, null));
    }
    @Test void includesPreviousCollectionDay() {
        assertEquals(new CollectionPeriod(TODAY.withDayOfMonth(5), TODAY), CollectionPeriod.calculate(TODAY, TODAY.withDayOfMonth(5), null));
    }
    @Test void sameDayIsReprocessed() {
        assertEquals(new CollectionPeriod(TODAY, TODAY), CollectionPeriod.calculate(TODAY, TODAY, null));
    }
    @Test void previousMonthIsNotReprocessed() {
        assertEquals(TODAY.withDayOfMonth(1), CollectionPeriod.calculate(TODAY, TODAY.minusMonths(1), null).start());
    }
    @Test void explicitBackfillOnlyOnFirstRun() {
        var october = LocalDate.of(2026, 10, 1);
        assertEquals(october, CollectionPeriod.calculate(TODAY, null, october).start());
        assertEquals(TODAY, CollectionPeriod.calculate(TODAY, TODAY, october).start());
    }
    @Test void rejectsFutureCheckpointAndInvalidBackfill() {
        assertThrows(IllegalStateException.class, () -> CollectionPeriod.calculate(TODAY, TODAY.plusDays(1), null));
        assertThrows(IllegalArgumentException.class, () -> CollectionPeriod.calculate(TODAY, null, TODAY));
    }
}
