package com.eabonet.calendaby;

import static org.junit.Assert.assertEquals;

import java.time.OffsetDateTime;
import java.util.TimeZone;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

public class CalendabyWidgetProviderTest {
    private TimeZone saved;

    @Before
    public void setZone() {
        saved = TimeZone.getDefault();
        TimeZone.setDefault(TimeZone.getTimeZone("America/New_York"));
    }

    @After
    public void restoreZone() {
        TimeZone.setDefault(saved);
    }

    @Test
    public void midnightOfAnOrdinaryDay() {
        assertMidnight("2026-12-17T00:00:00-05:00", "2026-12-17T15:42:10-05:00");
        assertMidnight("2026-12-17T00:00:00-05:00", "2026-12-17T00:00:00-05:00");
        assertMidnight("2026-12-16T00:00:00-05:00", "2026-12-16T23:59:59-05:00");
    }

    @Test
    public void midnightOnTheDaysTheClocksChange() {
        assertMidnight("2026-03-08T00:00:00-05:00", "2026-03-08T12:00:00-04:00");
        assertMidnight("2026-11-01T00:00:00-04:00", "2026-11-01T12:00:00-05:00");
    }

    private static void assertMidnight(String expected, String now) {
        assertEquals(millis(expected), CalendabyWidgetProvider.localMidnight(millis(now)));
    }

    private static long millis(String iso) {
        return OffsetDateTime.parse(iso).toInstant().toEpochMilli();
    }
}
