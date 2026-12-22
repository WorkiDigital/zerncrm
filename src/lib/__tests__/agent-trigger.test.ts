import { afterEach, describe, expect, it, vi } from 'vitest';
import { agentTriggerConfig, fireAgent, shouldTriggerAgent } from '@/lib/agent-trigger';

// Telefones fictícios.
const URL_OK = 'https://api.anthropic.com/v1/claude_code/routines/trig_abc/fire';
const env = { ROUTINE_URL: URL_OK, ROUTINE_TOKEN: 't', ROUTINE_TEST_PHONE: '+55 11 99999-0000' };
const config = agentTriggerConfig(env)!;

const event = (phone: string, extra: Record<string, unknown> = {}) => ({
  event: 'message.received',
  message: { platform: 'whatsapp', direction: 'incoming', text: 'Oi', sender: { id: phone }, ...extra },
});

afterEach(() => vi.unstubAllGlobals());

describe('atendimento automático', () => {
  it('fica desligado sem qualquer uma das variáveis', () => {
    for (const name of Object.keys(env)) {
      expect(agentTriggerConfig({ ...env, [name]: '' })).toBeNull();
    }
  });

  it('não manda o token para endereço que não seja o da Anthropic', () => {
    expect(agentTriggerConfig({ ...env, ROUTINE_URL: 'https://exemplo.test/fire' })).toBeNull();
  });

  it('aciona só com mensagem recebida do número de teste', () => {
    expect(shouldTriggerAgent(event('5511999990000'), config)).toBe(true);
    expect(shouldTriggerAgent(event('551199990000'), config)).toBe(true); // sem o 9 extra
    expect(shouldTriggerAgent(event('5511988887777'), config)).toBe(false);
    expect(shouldTriggerAgent(event('5511999990000', { direction: 'outgoing' }), config)).toBe(false);
    expect(shouldTriggerAgent(event('5511999990000', { platform: 'instagram' }), config)).toBe(false);
  });

  it('chama a API com o token e não estoura em caso de falha', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('{}')).mockRejectedValueOnce(new Error('rede'));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await fireAgent(config)).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe(URL_OK);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer t');
    expect(await fireAgent(config)).toBe(false);
  });
});
