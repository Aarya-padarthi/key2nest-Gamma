/**
 * Key2Nest — Google reviews feed (Google Apps Script web app)
 *
 * WHAT IT DOES
 *   Reads every review of the Key2Nest Google Business Profile through
 *   Google's Business Profile API and serves them as JSON. The website
 *   (testimonials.js) loads that JSON, so new Google reviews, the rating and
 *   the review count appear on key2nesthomeloans.com on their own.
 *   Results are cached for 6 hours, and a timer refreshes them, so the site
 *   never waits on Google.
 *
 * WHO MUST SET IT UP
 *   A Google account that is an Owner or Manager of the Key2Nest Google
 *   Business Profile. The script runs as that account and only reads reviews.
 *
 * ── ONE-TIME SETUP ───────────────────────────────────────────────────────
 *   1. Ask Google for Business Profile API access (free, usually a few days):
 *      https://developers.google.com/my-business/content/prereqs
 *      Until Google approves the project, the API answers with a quota of 0.
 *   2. In that Google Cloud project enable these three APIs:
 *        • My Business Account Management API
 *        • My Business Business Information API
 *        • Google My Business API   (the v4 API that holds reviews)
 *   3. script.google.com → New project → paste this file.
 *      Project Settings → "Change project" → enter the Cloud project NUMBER
 *      from step 1, so the script uses the approved project.
 *   4. Project Settings → tick "Show appsscript.json manifest file", then in
 *      appsscript.json set:
 *        "oauthScopes": [
 *          "https://www.googleapis.com/auth/business.manage",
 *          "https://www.googleapis.com/auth/script.external_request",
 *          "https://www.googleapis.com/auth/script.scriptapp"
 *        ]
 *   5. Run the function  setup  once (Run ▸ setup) and approve the prompt.
 *      It finds the Key2Nest location, saves it, loads the reviews and
 *      installs the 6-hour refresh timer. Check the log for
 *      "Saved N reviews".
 *   6. Deploy ▸ New deployment ▸ Web app
 *        Execute as:      Me
 *        Who has access:  Anyone
 *      Copy the web-app URL (ends in /exec).
 *   7. Paste that URL into REVIEWS_FEED_URL at the top of testimonials.js.
 *
 * NOTHING SECRET LIVES IN THIS FILE. Access comes from the signed-in owner
 * account; the account and location ids are kept in Script Properties.
 */

var CACHE_KEY = 'k2n_reviews_v2';
var CACHE_SECONDS = 6 * 60 * 60;       // CacheService maximum
var CHUNK = 22000;                     // CacheService holds 100 KB per key
var STARS = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

/* -------------------- Web app -------------------- */

function doGet() {
  var json = readCache_();
  if (!json) {
    try {
      json = JSON.stringify(refreshReviews());
    } catch (err) {
      json = JSON.stringify({ error: 'Reviews temporarily unavailable' });
    }
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

/* -------------------- One-time setup -------------------- */

function setup() {
  var props = PropertiesService.getScriptProperties();
  var accounts = api_('https://mybusinessaccountmanagement.googleapis.com/v1/accounts').accounts || [];
  if (!accounts.length) throw new Error('This Google account has no Business Profile accounts.');

  var found = null;
  for (var i = 0; i < accounts.length && !found; i++) {
    var url = 'https://mybusinessbusinessinformation.googleapis.com/v1/' + accounts[i].name +
      '/locations?readMask=name,title&pageSize=100';
    var locations = api_(url).locations || [];
    locations.forEach(function (loc) {
      Logger.log('Found location: %s  (%s / %s)', loc.title, accounts[i].name, loc.name);
      if (!found && /key2nest/i.test(loc.title || '')) found = { account: accounts[i].name, location: loc.name };
    });
  }
  if (!found) throw new Error('No location with "Key2Nest" in its name. See the log for what was found.');

  props.setProperty('GBP_ACCOUNT', found.account);     // e.g. accounts/123456789
  props.setProperty('GBP_LOCATION', found.location);   // e.g. locations/987654321

  var feed = refreshReviews();
  Logger.log('Saved %s reviews (Google total %s, average %s).',
    feed.reviews.length, feed.totalReviewCount, feed.averageRating);

  // Refresh every 6 hours. Remove any earlier timer first so there is only one.
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'refreshReviews') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('refreshReviews').timeBased().everyHours(6).create();
}

/* -------------------- Fetch + cache -------------------- */

function refreshReviews() {
  var props = PropertiesService.getScriptProperties();
  var account = props.getProperty('GBP_ACCOUNT');
  var location = props.getProperty('GBP_LOCATION');
  if (!account || !location) throw new Error('Run setup first.');

  var base = 'https://mybusiness.googleapis.com/v4/' + account + '/' + location + '/reviews?pageSize=50';
  var reviews = [];
  var average = 0;
  var total = 0;
  var token = '';
  do {
    var page = api_(base + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
    (page.reviews || []).forEach(function (r) {
      reviews.push({
        id: r.reviewId,
        name: (r.reviewer && r.reviewer.displayName) || 'Google user',   // exactly as on Google
        stars: STARS[r.starRating] || null,
        date: r.createTime,
        text: original_(r.comment),
        reply: r.reviewReply ? original_(r.reviewReply.comment) : null
      });
    });
    if (page.averageRating) average = page.averageRating;
    if (page.totalReviewCount) total = page.totalReviewCount;
    token = page.nextPageToken || '';
  } while (token);

  reviews.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });   // newest first

  var feed = {
    updated: new Date().toISOString(),
    averageRating: average,
    totalReviewCount: total || reviews.length,
    reviews: reviews
  };
  writeCache_(JSON.stringify(feed));
  return feed;
}

/* -------------------- Helpers -------------------- */

// Google appends "(Translated by Google) …" to non-English reviews; keep the
// reviewer's own words only.
function original_(text) {
  if (!text) return '';
  var t = String(text);
  var orig = t.indexOf('(Original)');
  if (orig >= 0) return t.slice(orig + '(Original)'.length).trim();
  var tr = t.indexOf('(Translated by Google)');
  return (tr > 0 ? t.slice(0, tr) : t).trim();
}

function api_(url) {
  var res = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code !== 200) throw new Error('Google API ' + code + ': ' + res.getContentText().slice(0, 300));
  return JSON.parse(res.getContentText());
}

function writeCache_(json) {
  var cache = CacheService.getScriptCache();
  var version = Utilities.getUuid();
  var parts = Math.ceil(json.length / CHUNK);
  var entries = {};

  for (var i = 0; i < parts; i++) entries[version + '_' + i] = json.substr(i * CHUNK, CHUNK);
  cache.putAll(entries, CACHE_SECONDS);
  cache.put(CACHE_KEY, JSON.stringify({ version: version, parts: parts }), CACHE_SECONDS);
}

function readCache_() {
  var cache = CacheService.getScriptCache();
  var meta = JSON.parse(cache.get(CACHE_KEY) || 'null');
  var parts = meta && meta.parts;
  if (!parts) return null;
  var keys = [];
  for (var i = 0; i < parts; i++) keys.push(meta.version + '_' + i);
  var got = cache.getAll(keys);
  var out = '';
  for (var j = 0; j < parts; j++) {
    if (got[keys[j]] == null) return null;
    out += got[keys[j]];
  }
  return out;
}
