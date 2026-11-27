// AI matching (Module 6): turn text into an "embedding" (a list of 768 numbers that
// captures meaning). Similar meanings give similar numbers, so "black foldable umbrella"
// lands close to "dark compact rain umbrella".
//
// Circuit breaker (Module 4 extra): if the AI service fails 3 times in a row, we stop
// calling it for 30 seconds and the app falls back to plain keyword search.
const MODEL = 'gemini-embedding-001';
const DIMENSIONS = 768;
const FAIL_LIMIT = 3;
const OPEN_MS = 30000;
const TIMEOUT_MS = 6000;

const breaker = { failures: 0, openUntil: 0 };

function isOpen(now = Date.now()) {
  return now < breaker.openUntil;
}

function normalize(vec) {
  const len = Math.sqrt(vec.reduce((s, x) => s + x * x, 0)) || 1;
  return vec.map((x) => x / len);
}

async function embedText(text, taskType = 'RETRIEVAL_DOCUMENT') {
  if (isOpen()) throw new Error('circuit-open');
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('missing-gemini-key');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:embedContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          model: `models/${MODEL}`,
          content: { parts: [{ text }] },
          taskType,
          outputDimensionality: DIMENSIONS,
        }),
        signal: controller.signal,
      }
    );
    if (!res.ok) throw new Error('embedding-http-' + res.status);
    const json = await res.json();
    const values = json && json.embedding && json.embedding.values;
    if (!Array.isArray(values) || values.length !== DIMENSIONS) throw new Error('embedding-bad-shape');
    breaker.failures = 0;
    return normalize(values);
  } catch (err) {
    breaker.failures += 1;
    if (breaker.failures >= FAIL_LIMIT) {
      breaker.openUntil = Date.now() + OPEN_MS;
      breaker.failures = 0;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// pgvector accepts vectors written like "[0.1,0.2,...]"
function toVectorString(values) {
  return '[' + values.join(',') + ']';
}

module.exports = { embedText, toVectorString, breaker, isOpen, DIMENSIONS };
