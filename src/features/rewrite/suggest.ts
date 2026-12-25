/** Only a Mac has the model. iPads call themselves Macs too, but have a touch screen. */
export const canSuggest = navigator.platform.startsWith('Mac') && navigator.maxTouchPoints < 2;

const HELPER = 'http://127.0.0.1:4319/reword';

/** Other wordings from the model on this Mac, through helper/reword.swift. Throws with a message for the writer. */
export async function suggestWordings(sentence: string): Promise<string[]> {
  let response: Response;
  try {
    response = await fetch(HELPER, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sentence }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new Error('No answer from the rewording helper. Start it with "npm run reword" in the Draftwork folder, and allow this page to reach it if the browser asks.');
  }
  const { sentences, error } = await response.json();
  if (!response.ok) throw new Error(error);
  return sentences;
}
