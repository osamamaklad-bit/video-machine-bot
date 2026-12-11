/**
 * PetFriend — add this file to your posting script ("Social Auto Publisher") project.
 *
 * The video worker saves each reel into the "ريلز" folder through Google Drive for desktop,
 * with its caption in a .txt file of the same name (Drive for desktop can't set descriptions).
 * This copies each caption into its video's Drive description and moves the .txt to the trash,
 * so the rest of your script keeps reading the description as before.
 *
 * One change in your script: add this line as the FIRST line inside scheduleReelsNow():
 *     applyTxtCaptions_(DriveApp.getFolderById(<your "ريلز" folder ID or the variable you already use>));
 */
function applyTxtCaptions_(folder) {
  var txts = folder.getFilesByType(MimeType.PLAIN_TEXT);
  while (txts.hasNext()) {
    var txt = txts.next();
    var base = txt.getName().replace(/\.txt$/i, '');
    var videos = folder.getFilesByName(base + '.mp4');
    if (!videos.hasNext()) continue;           // video still syncing; try next run
    var video = videos.next();
    video.setDescription(txt.getBlob().getDataAsString('UTF-8').trim());
    txt.setTrashed(true);
  }
}
