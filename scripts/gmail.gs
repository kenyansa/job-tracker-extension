// Runs in Google Apps Script, not here. It sends Job Tracker's emails from the Gmail account it belongs to.
// The secret is kept in the script's own settings, as the script property MAIL_SECRET.
function doPost(event) {
  const { secret, to, subject, text } = JSON.parse(event.postData.contents);
  const expected = PropertiesService.getScriptProperties().getProperty('MAIL_SECRET');
  if (!expected || secret !== expected) return reply({ ok: false, reason: 'wrong secret' });
  MailApp.sendEmail({ to, subject, body: text, name: 'Job Tracker' });
  return reply({ ok: true });
}

function reply(result) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
