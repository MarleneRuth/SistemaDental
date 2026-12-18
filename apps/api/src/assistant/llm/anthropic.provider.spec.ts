import Anthropic from '@anthropic-ai/sdk';
import { AnthropicLlmProvider, classify, type AnthropicMessagesClient } from './anthropic.provider';
import { LlmError } from './llm-provider';

/** Cliente falso: sin red ni costo. Guarda el pedido para revisarlo. */
function fakeClient(response: Partial<Anthropic.Message> | Error) {
  const bodies: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const client: AnthropicMessagesClient = {
    messages: {
      create: async (body) => {
        bodies.push(body);
        if (response instanceof Error) {
          throw response;
        }
        return response as Anthropic.Message;
      },
    },
  };
  return { client, bodies };
}

const OPTIONS = { model: 'claude-haiku-5-5', effort: 'low' as const, timeoutMs: 5000 };

describe('AnthropicLlmProvider', () => {
  it('arma el pedido: Haiku 5.5, pensamiento adaptativo, esfuerzo bajo, sin temperature', async () => {
    const thinking = { type: 'thinking', thinking: '', signature: 'sig' };
    const { client, bodies } = fakeClient({
      content: [
        thinking as unknown as Anthropic.ContentBlock,
        { type: 'tool_use', id: 'toolu_1', name: 'listar_tratamientos', input: {} } as never,
      ],
      stop_reason: 'tool_use',
      usage: {
        input_tokens: 10,
        output_tokens: 5,
        cache_read_input_tokens: 3,
        cache_creation_input_tokens: 2,
      } as Anthropic.Usage,
    });
    const provider = new AnthropicLlmProvider(OPTIONS, client);
    const res = await provider.complete(
      {
        system: 'reglas',
        maxTokens: 1024,
        tools: [{ name: 'listar_tratamientos', description: 'd', inputSchema: { type: 'object' } }],
        messages: [{ role: 'user', content: [{ type: 'text', text: 'hola' }] }],
      },
      new AbortController().signal,
    );
    const body = bodies[0]!;
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body.max_tokens).toBe(1024);
    expect(body.thinking).toEqual({ type: 'adaptive' });
    expect(body.output_config).toEqual({ effort: 'low' });
    expect(body).not.toHaveProperty('temperature');
    expect(body).not.toHaveProperty('tool_choice');
    expect(body.tools?.[0]).toMatchObject({ name: 'listar_tratamientos' });
    expect(res.stopReason).toBe('tool_use');
    expect(res.content).toEqual([
      { type: 'tool_use', id: 'toolu_1', name: 'listar_tratamientos', input: {} },
    ]);
    expect(res.usage).toEqual({ inputTokens: 15, outputTokens: 5 });
    expect(res.providerContent).toHaveLength(2);
  });

  it('devuelve sin cambios los bloques del asistente (razonamiento incluido)', async () => {
    const { client, bodies } = fakeClient({
      content: [{ type: 'text', text: 'ok' } as never],
      stop_reason: 'end_turn',
      usage: { input_tokens: 1, output_tokens: 1 } as Anthropic.Usage,
    });
    const provider = new AnthropicLlmProvider(OPTIONS, client);
    const original = [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'text', text: 'a' },
    ];
    await provider.complete(
      {
        system: 's',
        maxTokens: 512,
        tools: [],
        messages: [
          { role: 'user', content: [{ type: 'text', text: 'hola' }] },
          { role: 'assistant', content: [{ type: 'text', text: 'a' }], providerContent: original },
          {
            role: 'user',
            content: [{ type: 'tool_result', toolUseId: 't', content: '{}', isError: true }],
          },
        ],
      },
      new AbortController().signal,
    );
    expect(bodies[0]!.messages[1]).toEqual({ role: 'assistant', content: original });
    expect(bodies[0]!.messages[2]).toEqual({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 't', content: '{}', is_error: true }],
    });
  });

  it.each([
    [new Anthropic.RateLimitError(429, undefined, 'x', new Headers()), 'rate_limit'],
    [new Anthropic.AuthenticationError(401, undefined, 'x', new Headers()), 'auth'],
    [new Anthropic.BadRequestError(400, undefined, 'x', new Headers()), 'bad_request'],
    [new Anthropic.InternalServerError(500, undefined, 'x', new Headers()), 'unavailable'],
    [new Anthropic.APIConnectionTimeoutError(), 'timeout'],
    [new Anthropic.APIUserAbortError(), 'timeout'],
    [new Error('otro'), 'unavailable'],
  ])('clasifica %p como %s sin copiar el detalle', (error, kind) => {
    const result = classify(error);
    expect(result).toBeInstanceOf(LlmError);
    expect(result.kind).toBe(kind);
    expect(result.message).not.toContain('x');
  });
});
