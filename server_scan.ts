import { GoogleGenAI } from '@google/genai';

// Tried in order. Overload (503) usually affects one model at a time, so moving
// to another model recovers faster than waiting for the same one.
const SCAN_MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest'];
const ROUNDS = 2; // how many times to go through the whole list
const ATTEMPT_TIMEOUT_MS = 25_000; // a normal scan takes 3-15s; an overloaded model can hang
const TOTAL_BUDGET_MS = 60_000; // no new attempt starts after this
const ROUND_DELAY_MS = 2_000;

/** An error whose message is safe and useful to show to the user. */
export class ScanError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Asks Gemini about an image, switching models and retrying while they are busy. */
export async function readImageWithGemini(
  ai: Pick<GoogleGenAI, 'models'>,
  image: { mimeType: string; data: string },
  prompt: string,
  roundDelayMs = ROUND_DELAY_MS
): Promise<string> {
  const deadline = Date.now() + TOTAL_BUDGET_MS;

  for (let round = 0; round < ROUNDS; round++) {
    if (round > 0) await new Promise(resolve => setTimeout(resolve, roundDelayMs));

    for (const model of SCAN_MODELS) {
      if (Date.now() >= deadline) break;
      try {
        const result = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts: [{ inlineData: image }, { text: prompt }] }],
          // attempts: 1 because retrying is handled here, across models
          config: { httpOptions: { timeout: ATTEMPT_TIMEOUT_MS, retryOptions: { attempts: 1 } } },
        });
        return result.text ?? '';
      } catch (err: any) {
        const status: number | undefined = err?.status;
        console.warn(`Cheque scan: ${model} failed (${status ?? err?.name ?? 'network error'})`);

        // These would fail the same way on every model
        if (status === 401 || status === 403 || (status === 400 && /api.?key/i.test(err.message))) {
          console.error('Cheque scan error:', err);
          throw new ScanError('The scanner is not set up correctly. Please check the Gemini API key.', 500);
        }
        if (status === 400) {
          console.error('Cheque scan error:', err);
          throw new ScanError('This photo could not be read. Please try a different photo.', 422);
        }
        // Anything else (busy, quota, timeout, model retired): try the next model
      }
    }
  }

  throw new ScanError('The scanning service is busy right now. Please wait a minute and try again.', 503);
}
