// Calls our own backend (functions/api/ai.js). Throws when AI is unavailable,
// so every caller can switch to its built-in fallback.
// The backend only exists on the deployed site, so AI is skipped on localhost.
function aiAvailable() {
  return !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    && window.CIPAT?.AI_ENABLED !== false;
}

async function askAI(task, payload) {
  if (!aiAvailable()) throw new Error('AI is off');
  const res = await fetch('/api/ai', {
    method: 'POST',
    signal: AbortSignal.timeout(task === 'report' ? 27000 : 19000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task, payload })
  });
  if (!res.ok) throw new Error('AI unavailable');
  const data = await res.json();
  if (data.fallback) throw new Error('AI unavailable');
  return data.result;
}