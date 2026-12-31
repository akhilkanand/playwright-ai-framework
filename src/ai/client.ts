export const aiEnabled = () => Boolean(process.env.AI_MODEL);

/** Sends one prompt to an OpenAI-compatible endpoint and returns the parsed JSON reply. */
export async function ask(system: string, user: string, schema: object, signal = AbortSignal.timeout(120_000)): Promise<unknown> {
  const baseUrl = process.env.AI_BASE_URL || 'http://localhost:11434/v1';
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(process.env.AI_API_KEY && { authorization: `Bearer ${process.env.AI_API_KEY}` }),
    },
    body: JSON.stringify({
      model: process.env.AI_MODEL,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'reply', strict: true, schema } },
    }),
    signal,
  });
  if (!response.ok) throw new Error(`AI endpoint returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const body = (await response.json()) as { choices: { message: { content: string } }[] };
  return JSON.parse(body.choices[0]?.message.content ?? '');
}
