/**
 * PetFriend — video receiver (its own small Apps Script project, separate from the posting script).
 * The video worker POSTs each finished MP4 here; this saves it in the "ريلز" Drive folder
 * with the caption as the file description, so scheduleReelsNow() picks it up.
 *
 * Setup
 *  1. script.google.com → New project → paste this file.
 *  2. Project Settings → Script properties:
 *       RECEIVER_SECRET  a long random string (same value as DRIVE_RECEIVER_SECRET in .env)
 *       REELS_FOLDER_ID  the "ريلز" folder ID (same folder as your posting script)
 *  3. Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone.
 *     Copy the /exec URL into DRIVE_RECEIVER_URL in .env.
 */
function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var req = JSON.parse(e.postData.contents);
    if (!req.secret || req.secret !== props.getProperty('RECEIVER_SECRET')) return json_({ ok: false, error: 'bad secret' });
    if (!req.name || !req.data) return json_({ ok: false, error: 'name and data are required' });

    var folder = DriveApp.getFolderById(props.getProperty('REELS_FOLDER_ID'));
    var name = String(req.name).replace(/[\\/:*?"<>|]/g, ' ').trim();

    // Same name already there (a retry) → return the existing file
    var existing = folder.getFilesByName(name);
    if (existing.hasNext()) {
      var f0 = existing.next();
      return json_({ ok: true, existed: true, id: f0.getId(), url: f0.getUrl() });
    }

    var blob = Utilities.newBlob(Utilities.base64Decode(req.data), req.mimeType || 'video/mp4', name);
    var file = folder.createFile(blob);
    if (req.description) file.setDescription(String(req.description));
    return json_({ ok: true, existed: false, id: file.getId(), url: file.getUrl() });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
