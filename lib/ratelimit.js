// Rate limiter (Module 4): at most MAX_POSTS posts per user in WINDOW_SECONDS.
// We count the user's recent rows in the database, so it works even though
// serverless functions forget everything between requests.
const MAX_POSTS = 3;
const WINDOW_SECONDS = 60;

// recentTimestamps = array of Date/ISO values of this user's posts inside the window.
// Returns { limited: boolean, retryAfter: seconds }
function checkLimit(recentTimestamps, now = Date.now()) {
  const times = recentTimestamps
    .map((t) => new Date(t).getTime())
    .filter((t) => now - t < WINDOW_SECONDS * 1000)
    .sort((a, b) => a - b);
  if (times.length < MAX_POSTS) return { limited: false, retryAfter: 0 };
  // The oldest post inside the window decides when a slot frees up.
  const oldestThatCounts = times[times.length - MAX_POSTS];
  const retryAfter = Math.max(1, Math.ceil((oldestThatCounts + WINDOW_SECONDS * 1000 - now) / 1000));
  return { limited: true, retryAfter };
}

module.exports = { checkLimit, MAX_POSTS, WINDOW_SECONDS };
