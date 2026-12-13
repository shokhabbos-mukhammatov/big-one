// Claude helper: one structured call with optional images. Returns parsed JSON or null (caller falls back).
import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';

export const MODEL = 'claude-opus-5-5';
let client = null;
const MEDIA = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

export const imageBlock = (file) => ({
  type: 'image',
  source: { type: 'base64', media_type: MEDIA[path.extname(file).toLowerCase()] ?? 'image/png', data: fs.readFileSync(file).toString('base64') },
});

export async function askJSON({ system, content, schema, effort = 'low', maxTokens = 8000 }, tries = 3) {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  client ??= new Anthropic();
  try {
    const r = await client.messages.parse({
      model: MODEL, max_tokens: maxTokens,
      output_config: { effort, format: zodOutputFormat(schema) },
      system, messages: [{ role: 'user', content }],
    });
    if (r.stop_reason === 'refusal' || r.stop_reason === 'max_tokens') { console.warn('claude stop_reason', r.stop_reason); return null; }
    return r.parsed_output;
  } catch (e) {
    if (tries > 1 && (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError)) {
      await new Promise((s) => setTimeout(s, 4000));
      return askJSON({ system, content, schema, effort, maxTokens }, tries - 1);
    }
    if (e instanceof Anthropic.APIError) { console.warn('claude API error', e.status, e.message); return null; }
    throw e;
  }
}
