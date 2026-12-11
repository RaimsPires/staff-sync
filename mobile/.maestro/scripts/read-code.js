// Reads the newest 6-digit sign-in code sent to EMAIL from Mailpit (:8025) into output.code.
// run.sh deletes the earlier messages to the e2e addresses, and SINCE (set by mark-time.js just before the code was
// requested) skips any code from an earlier sign-in in the same run. Mail may take a moment: poll for ~20 s.
var MAILPIT = 'http://localhost:8025/api/v1';
var since = output.since || '1970-01-01T00:00:00Z';
var code = null;

var deadline = Date.now() + 20000;
while (!code && Date.now() < deadline) {
  var res = http.get(MAILPIT + '/search?query=' + encodeURIComponent('to:' + EMAIL) + '&limit=5');
  if (res.ok) {
    var messages = json(res.body).messages || [];
    for (var i = 0; i < messages.length && !code; i++) {
      var m = messages[i];
      if (m.Created < since) continue;
      var full = http.get(MAILPIT + '/message/' + m.ID);
      var text = full.ok ? json(full.body).Text || '' : m.Snippet || '';
      var found = /\b(\d{6})\b/.exec(m.Subject + ' ' + text);
      if (found) code = found[1];
    }
  }
}

if (!code) throw new Error('no sign-in code for ' + EMAIL + ' in Mailpit since ' + since);
output.code = code;
