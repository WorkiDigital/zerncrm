import { describe, expect, it } from 'vitest';
import { isGroupConversation, matchesInboxView } from '../inbox-filters';
import { conversationContactLabel, conversationDisplayName } from '../format';
import type { Conversation } from '../types';

const thread = (over: Partial<Conversation> = {}): Conversation => ({
  id: '5511987654321@s.whatsapp.net',
  accountId: 'openwa:one',
  platform: 'whatsapp',
  participantName: 'Ana',
  participantId: '5511987654321@s.whatsapp.net',
  participantUsername: '5511987654321',
  lastMessage: 'Olá',
  updatedTime: '2026-01-01T12:00:00Z',
  status: 'active',
  ...over,
});

describe('inbox type and status filters', () => {
  const group = thread({ id: '123@g.us', participantId: '123@g.us', isGroup: true, unreadCount: 2 });
  const individual = thread({ unreadCount: 1 });
  const instagram = thread({ id: 'ig', platform: 'instagram', participantId: 'person', isGroup: false });

  it('identifies WhatsApp groups including older JID-only records', () => {
    expect(isGroupConversation(group)).toBe(true);
    expect(isGroupConversation({ ...group, isGroup: undefined })).toBe(true);
    expect(isGroupConversation(thread({ id: 'other', participantId: '123@g.us' }))).toBe(true);
    expect(isGroupConversation(individual)).toBe(false);
    expect(isGroupConversation(instagram)).toBe(false);
    expect(isGroupConversation({ ...instagram, id: '123@g.us' })).toBe(false);
  });

  it('combines the kind and unread filters independently', () => {
    expect(matchesInboxView(group, 'group', 'unread', undefined, 'me')).toBe(true);
    expect(matchesInboxView(individual, 'group', 'unread', null, 'me')).toBe(false);
    expect(matchesInboxView(group, 'individual', 'unread', null, 'me')).toBe(false);
    expect(matchesInboxView(instagram, 'individual', 'all', undefined, 'me')).toBe(true);
    expect(matchesInboxView({ ...group, unreadCount: 0 }, 'group', 'unread', undefined, 'me')).toBe(false);
  });

  it('uses actual lead ownership without treating groups or unknown records as unassigned leads', () => {
    expect(matchesInboxView(individual, 'all', 'mine', 'me', 'me')).toBe(true);
    expect(matchesInboxView(individual, 'all', 'mine', 'other', 'me')).toBe(false);
    expect(matchesInboxView(individual, 'all', 'mine', 'me', undefined)).toBe(false);
    expect(matchesInboxView(individual, 'all', 'unassigned', null, 'me')).toBe(true);
    expect(matchesInboxView(individual, 'all', 'unassigned', undefined, 'me')).toBe(false);
    expect(matchesInboxView(group, 'all', 'unassigned', null, 'me')).toBe(false);
    expect(matchesInboxView(group, 'all', 'mine', 'me', 'me')).toBe(false);
  });
});

describe('inbox contact labels', () => {
  it('keeps group identifiers and WhatsApp privacy IDs out of phone labels', () => {
    const privacy = thread({ id: '129876543210987@lid', participantId: '129876543210987@lid', participantUsername: '129876543210987', participantName: '129876543210987' });
    expect(conversationContactLabel(privacy)).toBeNull();
    expect(conversationDisplayName(privacy)).toBe('Contato sem nome');
    expect(conversationContactLabel(thread({ id: '123@g.us', participantId: '123@g.us' }))).toBe('Grupo');
    expect(conversationContactLabel({ ...privacy, participantName: 'Ana', participantUsername: '5511987654321' })).toBe('+55 11 98765-4321');
  });

  it('formats real phone JIDs and Instagram handles, omitting repeated names', () => {
    expect(conversationContactLabel(thread())).toBe('+55 11 98765-4321');
    expect(conversationContactLabel(thread({ participantUsername: null }))).toBe('+55 11 98765-4321');
    expect(conversationContactLabel(thread({ participantName: '+55 11 98765-4321' }))).toBeNull();
    expect(conversationContactLabel(thread({ platform: 'instagram', participantUsername: '@ana' }))).toBe('@ana');
  });
});
