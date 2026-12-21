import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MCP_TOOLS, kindEnabled, switchesSummary } from '@/lib/mcp/catalog';

const KIND_OF = { READ_ONLY: 'read', WRITE: 'write', SEND: 'send' } as const;

describe('catálogo do assistente (o que o painel mostra)', () => {
  it('bate com as ferramentas registradas no servidor, nome por nome e tipo por tipo', () => {
    const server = readFileSync(join(process.cwd(), 'src/lib/mcp/server.ts'), 'utf8');
    const registered = [...server.matchAll(/server\.registerTool\(\s*'([a-z_]+)'[\s\S]*?annotations: ([A-Z_]+),/g)].map((m) => ({
      name: m[1],
      kind: KIND_OF[m[2] as keyof typeof KIND_OF],
    }));
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
    expect(MCP_TOOLS.map(({ name, kind }) => ({ name, kind })).sort(byName)).toEqual(registered.sort(byName));
  });

  it('nenhuma linha promete excluir', () => {
    for (const tool of MCP_TOOLS) expect(tool.label, tool.name).not.toMatch(/exclu|apag|delet/i);
  });

  it('a chave geral desliga todos os grupos', () => {
    const off = { enabled: false, allow_write: true, allow_send: true };
    expect((['read', 'write', 'send'] as const).map((k) => kindEnabled(k, off))).toEqual([false, false, false]);
  });

  it('cada grupo segue a sua chave', () => {
    const s = { enabled: true, allow_write: true, allow_send: false };
    expect((['read', 'write', 'send'] as const).map((k) => kindEnabled(k, s))).toEqual([true, true, false]);
    expect(kindEnabled('write', { ...s, allow_write: false })).toBe(false);
    expect(kindEnabled('send', { ...s, allow_send: true })).toBe(true);
  });

  it('o selo resume o estado', () => {
    expect(switchesSummary({ enabled: false, allow_write: true, allow_send: true })).toEqual({ text: 'Desligado', tone: 'off' });
    expect(switchesSummary({ enabled: true, allow_write: false, allow_send: false }).text).toBe('Só consulta');
    expect(switchesSummary({ enabled: true, allow_write: true, allow_send: false }).text).toBe('Consulta e altera');
    expect(switchesSummary({ enabled: true, allow_write: true, allow_send: true })).toEqual({ text: 'Consulta, altera e envia mensagens', tone: 'send' });
    expect(switchesSummary({ enabled: true, allow_write: false, allow_send: true }).text).toBe('Consulta e envia mensagens');
  });
});
