import { describe, expect, it } from 'vitest';
import { manualLeadRow } from '../instagram-lead';
import type { Conversation } from '../types';

const conv = {
  id: '5511999999999@c.us',
  accountId: 'openwa:s',
  platform: 'whatsapp',
  participantName: 'Ana',
  participantUsername: '5511999999999',
  lastMessage: 'oi',
  updatedTime: '2026-12-23T12:00:00.000Z',
} as Conversation;

describe('envio manual ao pipeline', () => {
  it('WhatsApp leva telefone e a marca que libera a entrada', () => {
    expect(manualLeadRow(conv, { stageId: 'st', ownerId: null })).toMatchObject({
      platform: 'whatsapp',
      phone: '5511999999999',
      source: { manual: true },
    });
  });

  it('Instagram continua sem telefone', () => {
    expect(manualLeadRow({ ...conv, platform: 'instagram' }, { stageId: 'st', ownerId: null })).toMatchObject({
      platform: 'instagram',
      phone: null,
    });
  });
});
