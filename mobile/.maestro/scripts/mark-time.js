// Remembers "now" (a second early, for clock rounding) so read-code.js only accepts codes requested after it.
output.since = new Date(Date.now() - 1000).toISOString();
