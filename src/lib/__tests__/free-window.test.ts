import { describe, expect, it } from 'vitest';
import {
  describeWindow,
  formatTimeLeft,
  freeWindow,
  isAdLead,
  matchesWindowFilter,
} from '../free-window';

const H = 3_600_000;
const t0 = new Date('2026-12-10T12:00:00Z');
const at = (hours: number) => new Date(t0.getTime() + hours * H).toISOString();
const ad = { campaignName: 'Camp A' };

describe('isAdLead', () => {
  it('recognises leads that came from an ad', () => {
    expect(isAdLead({ source: { adId: '1' } })).toBe(true);
    expect(isAdLead({ source: { campaignName: 'x' } })).toBe(true);
    expect(isAdLead({ source: {} })).toBe(false);
  });
});

describe('freeWindow', () => {
  it('has no window for leads that did not come from an ad', () => {
    const w = freeWindow({ source: {}, first_inbound_at: at(0), first_reply_at: at(1) }, new Date(at(2)));
    expect(w.kind).toBe('not_ad');
  });

  it('is unknown while the messages were not read yet', () => {
    expect(freeWindow({ source: ad, first_inbound_at: null, first_reply_at: null }, t0).kind).toBe('unknown');
  });

  it('asks for a reply within 24 h of the first message', () => {
    const w = freeWindow({ source: ad, first_inbound_at: at(0), first_reply_at: null }, new Date(at(5)));
    expect(w.kind).toBe('awaiting_reply');
    if (w.kind === 'awaiting_reply') expect(w.msLeft).toBe(19 * H);
  });

  it('misses the window when nobody answered in 24 h', () => {
    expect(freeWindow({ source: ad, first_inbound_at: at(0), first_reply_at: null }, new Date(at(24))).kind).toBe('missed');
    expect(freeWindow({ source: ad, first_inbound_at: at(0), first_reply_at: null }, new Date(at(23.9))).kind).toBe('awaiting_reply');
  });

  it('misses the window when the first reply came after 24 h', () => {
    const w = freeWindow({ source: ad, first_inbound_at: at(0), first_reply_at: at(25) }, new Date(at(26)));
    expect(w.kind).toBe('missed');
  });

  it('accepts a reply exactly at 24 h and opens 7 days from the reply', () => {
    const lead = { source: ad, first_inbound_at: at(0), first_reply_at: at(24) };
    const w = freeWindow(lead, new Date(at(30)));
    expect(w.kind).toBe('open');
    if (w.kind === 'open') {
      expect(w.closesAt.toISOString()).toBe(at(24 + 168));
      expect(w.msLeft).toBe((24 + 168 - 30) * H);
      expect(w.closingSoon).toBe(false);
    }
  });

  it('counts the 7 days from the reply, not from the lead message', () => {
    const lead = { source: ad, first_inbound_at: at(0), first_reply_at: at(10) };
    const w = freeWindow(lead, new Date(at(10 + 167)));
    expect(w.kind).toBe('open');
    if (w.kind === 'open') expect(w.closingSoon).toBe(true);
  });

  it('closes exactly at 7 days', () => {
    const lead = { source: ad, first_inbound_at: at(0), first_reply_at: at(1) };
    expect(freeWindow(lead, new Date(at(1 + 168) )).kind).toBe('closed');
    expect(freeWindow(lead, new Date(at(1 + 167.99))).kind).toBe('open');
  });

  it('flags closing soon only in the last 24 h', () => {
    const lead = { source: ad, first_inbound_at: at(0), first_reply_at: at(0) };
    const w143 = freeWindow(lead, new Date(at(143)));
    const w144 = freeWindow(lead, new Date(at(144)));
    expect(w143.kind === 'open' && w143.closingSoon).toBe(false);
    // Faltando exatamente 24 h, já conta como "fecha em breve".
    expect(w144.kind === 'open' && w144.closingSoon).toBe(true);
  });
});

describe('formatTimeLeft', () => {
  it('formats days, hours and minutes', () => {
    expect(formatTimeLeft(3 * 24 * H + 4 * H + 5 * 60_000)).toBe('3 d 4 h');
    expect(formatTimeLeft(2 * 24 * H)).toBe('2 d');
    expect(formatTimeLeft(5 * H + 10 * 60_000)).toBe('5 h 10 min');
    expect(formatTimeLeft(3 * H)).toBe('3 h');
    expect(formatTimeLeft(40 * 60_000)).toBe('40 min');
    expect(formatTimeLeft(1000)).toBe('1 min');
  });
});

describe('describeWindow and filter', () => {
  const lead = { source: ad, first_inbound_at: at(0), first_reply_at: at(0) };

  it('labels each state', () => {
    expect(describeWindow(freeWindow(lead, new Date(at(10))))?.tone).toBe('green');
    expect(describeWindow(freeWindow(lead, new Date(at(150))))?.tone).toBe('amber');
    expect(describeWindow(freeWindow(lead, new Date(at(200))))?.text).toBe('Janela encerrada');
    expect(describeWindow({ kind: 'not_ad' })).toBeNull();
    expect(describeWindow({ kind: 'unknown' })).toBeNull();
  });

  it('filters by open, closing and awaiting', () => {
    const open = freeWindow(lead, new Date(at(10)));
    const closing = freeWindow(lead, new Date(at(150)));
    const awaiting = freeWindow({ source: ad, first_inbound_at: at(0), first_reply_at: null }, new Date(at(3)));
    expect(matchesWindowFilter(open, '')).toBe(true);
    expect(matchesWindowFilter(open, 'open')).toBe(true);
    expect(matchesWindowFilter(open, 'closing')).toBe(false);
    expect(matchesWindowFilter(closing, 'closing')).toBe(true);
    expect(matchesWindowFilter(closing, 'open')).toBe(true);
    expect(matchesWindowFilter(awaiting, 'awaiting')).toBe(true);
    expect(matchesWindowFilter(awaiting, 'open')).toBe(false);
    expect(matchesWindowFilter({ kind: 'not_ad' }, 'open')).toBe(false);
  });
});
