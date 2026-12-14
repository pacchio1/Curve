import { formatDateTime, formatDuration } from '../format';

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
