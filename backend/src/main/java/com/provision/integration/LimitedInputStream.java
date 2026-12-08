package com.provision.integration;

import com.provision.exception.IntegrationUnavailableException;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;

/** Счётчик прочитанного с обрывом по пределу (вынесено из SdmxStreamParser, R8). */
final class LimitedInputStream extends FilterInputStream {
    private final long limit;
    private long total;

    LimitedInputStream(InputStream in, long limit) {
        super(in);
        this.limit = limit;
    }

    @Override
    public int read() throws IOException {
        int b = super.read();
        if (b >= 0) {
            count(1);
        }
        return b;
    }

    @Override
    public int read(byte[] buf, int off, int len) throws IOException {
        int n = super.read(buf, off, len);
        if (n > 0) {
            count(n);
        }
        return n;
    }

    private void count(long n) {
        total += n;
        if (total > limit) {
            throw new IntegrationUnavailableException(
                    "ЕМИСС: ответ выгрузки больше " + limit + " байт (прочитано " + total
                            + ") — чтение оборвано, чтобы не уронить приложение. Увеличьте "
                            + "ROSSTAT_MAX_RESPONSE_BYTES или сузьте окно выгрузки "
                            + "ROSSTAT_PERIOD_MONTHS: портал отклоняет только сужение оси "
                            + "«Год», «Период» и «Товары» сужать можно");
        }
    }
}
