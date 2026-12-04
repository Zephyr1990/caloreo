import { AnalysisError, createClient, supportsServerFallback, toAnalysisError } from './analyze';
import type { ModelId } from './settings';

export const INSIGHTS_PROMPT = `You describe statistics of one personal counter (e.g. coffees, drinks, workouts) for a personal tracking app used in Poland.
You get the numbers as JSON; they are already computed and correct.

- Write in Polish, 2-4 short sentences, plain text without lists, headings or markdown.
- Use only numbers from the JSON (you may round them). Do not compute new totals, percentages or forecasts.
- Point out what stands out: patterns by weekday or month, the recent pace compared with the year, the limit and the streak.
- Be neutral and factual; no moralising and no health advice.`;

export async function describeCounter(
  facts: object,
  opts: { apiKey: string; model: ModelId; signal?: AbortSignal; fetch?: typeof fetch },
): Promise<string> {
  const client = createClient(opts.apiKey, opts.fetch);
  const fallback = supportsServerFallback(opts.model);
  let response;
  try {
    response = await client.beta.messages.create(
      {
        model: opts.model,
        max_tokens: 16000,
        system: INSIGHTS_PROMPT,
        messages: [{ role: 'user', content: JSON.stringify(facts) }],
        output_config: { effort: 'low' },
        betas: fallback ? ['server-side-fallback-2026-07-01'] : undefined,
        fallbacks: fallback ? 'default' : undefined,
      },
      { signal: opts.signal },
    );
  } catch (e) {
    throw toAnalysisError(e);
  }
  if (response.stop_reason === 'refusal') throw new AnalysisError('Model odmówił opisu. Spróbuj ponownie później.');
  const text = response.content
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('')
    .trim();
  if (!text) throw new AnalysisError('Model nie zwrócił opisu. Spróbuj ponownie.');
  return text;
}
