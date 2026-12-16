// Posts are removed automatically after EXPIRY_DAYS (also stated in the Data Privacy Notice, section 5).
// Items marked as returned move to Success stories and are removed after STORY_DAYS.
// To change the number of days, change it here AND in public/modules/browse.js (EXPIRY_DAYS),
// public/modules/stories.js (STORY_DAYS), the notice text in public/privacy-notice.js and the tip in public/modules/post.js.
const EXPIRY_DAYS = 30;
const STORY_DAYS = 90;

function cutoffIso(now = Date.now()) {
  return new Date(now - EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

function storyCutoffIso(now = Date.now()) {
  return new Date(now - STORY_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

module.exports = { EXPIRY_DAYS, STORY_DAYS, cutoffIso, storyCutoffIso };
