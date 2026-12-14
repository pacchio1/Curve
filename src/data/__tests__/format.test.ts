import { formatDateTime, formatDuration, formatMetric } from '../format';

describe('formatDuration', () => {
  it('formatta minuti e secondi', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(5)).toBe('0:05');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3599)).toBe('59:59');
  });

  it('include le ore quando servono', () => {
    expect(formatDuration(3600)).toBe('1:00:00');
    expect(formatDuration(3661)).toBe('1:01:01');
  });

  it('gestisce valori non validi', () => {
    expect(formatDuration(Number.NaN)).toBe('0:00');
    expect(formatDuration(-3)).toBe('0:00');
  });
});

describe('formatDateTime', () => {
  it('formatta una data ISO', () => {
    const iso = new Date(2026, 11, 14, 9, 5).toISOString();
    expect(formatDateTime(iso)).toBe('14/12 09:05');
  });

  it('restituisce un trattino per date non valide', () => {
    expect(formatDateTime('non-una-data')).toBe('—');
  });
});

describe('formatMetric', () => {
  it('formatta numeri con unita', () => {
    expect(formatMetric(12.345, 1, 'Hz')).toBe('12.3 Hz');
    expect(formatMetric(0, 0, '%')).toBe('0 %');
  });

  it('usa un trattino per NaN o infinito', () => {
    expect(formatMetric(Number.NaN)).toBe('—');
    expect(formatMetric(Number.POSITIVE_INFINITY)).toBe('—');
  });
});
