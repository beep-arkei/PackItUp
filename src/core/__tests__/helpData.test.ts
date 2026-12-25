import { describe, expect, it } from 'vitest';
import { HELP_FAQS, HELP_SHORTCUTS, searchHelpItems } from '../helpData';

describe('helpData live search', () => {
  it('returns all sections on empty query', () => {
    const res = searchHelpItems('');
    expect(res.faqs.length).toBe(HELP_FAQS.length);
    expect(res.shortcuts.length).toBe(HELP_SHORTCUTS.length);
    expect(res.matchesQuickStart).toBe(true);
    expect(res.matchesLiveReload).toBe(true);
  });

  it('finds relevant FAQs for .jar, .ogg, firefox, mob models, and purple-black checkers', () => {
    expect(searchHelpItems('.jar').faqs.some((f) => f.id === 'why-jar')).toBe(true);
    expect(searchHelpItems('.ogg').faqs.some((f) => f.id === 'why-ogg')).toBe(true);
    expect(searchHelpItems('firefox').faqs.some((f) => f.id === 'firefox-zip')).toBe(true);
    expect(searchHelpItems('mob models').faqs.some((f) => f.id === 'mob-models')).toBe(true);
    expect(searchHelpItems('purple black').faqs.some((f) => f.id === 'purple-black')).toBe(true);
  });

  it('finds keyboard shortcuts and live reload infographic', () => {
    const sc = searchHelpItems('Ctrl Shift P');
    expect(sc.shortcuts.length).toBeGreaterThanOrEqual(1);
    expect(searchHelpItems('F3+T').matchesLiveReload).toBe(true);
    expect(searchHelpItems('F1').shortcuts.some((s) => s.keys.includes('F1'))).toBe(true);
  });

  it('returns zero results for nonsense queries', () => {
    expect(searchHelpItems('zzzxxyyqwertynonexistent').totalCount).toBe(0);
  });
});
