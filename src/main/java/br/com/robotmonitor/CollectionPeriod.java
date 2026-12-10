package br.com.robotmonitor;

import java.time.LocalDate;

record CollectionPeriod(LocalDate start, LocalDate end) {
    static CollectionPeriod calculate(LocalDate today, LocalDate lastDay, LocalDate initialStart) {
        var monthStart = today.withDayOfMonth(1);
        if (lastDay != null && lastDay.isAfter(today)) {
            throw new IllegalStateException("Checkpoint no futuro. Verifique data, relógio e fuso.");
        }
        if (lastDay == null) {
            if (initialStart != null && initialStart.isAfter(monthStart)) {
                throw new IllegalArgumentException("A data inicial deve ser igual ou anterior ao início do mês atual.");
            }
            return new CollectionPeriod(initialStart == null ? monthStart : initialStart, today);
        }
        return new CollectionPeriod(lastDay.isBefore(monthStart) ? monthStart : lastDay, today);
    }
}
