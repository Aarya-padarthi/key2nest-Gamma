/**
 * Key2Nest — CAREERS application pipeline (separate from the contact-form
 * script on purpose: different sheet, different permissions (Drive), and a
 * careers bug must never be able to break lead capture).
 *
 * What it does per application:
 *   1. Verifies the Cloudflare Turnstile token (fails closed).
 *   2. Saves the uploaded resume to a Drive folder ("Key2Nest – Resumes").
 *   3. Appends a row to the "Applications" tab of the careers sheet.
 *   4. Emails a summary + resume link to NOTIFY_EMAIL.
 *   5. Returns JSON {ok:true} — careers.js reads this real verdict, so the
 *      applicant only sees success when the application actually landed.
 *
 * Private recovery for the existing Applications tab. Configure only in
 * the script's private settings. RESUME_FOLDER_ID must point to the existing
 * private resume folder. TURNSTILE_SECRET_KEY must belong to the website widget.
 * This version does not create or reformat sheets, or search for fallback folders.
 */

const NOTIFY_EMAIL = 'admin@key2nesthomeloans.com';
// Careers applications land in THIS specific spreadsheet, opened by ID so the
// script targets it whether it is bound to the sheet or a standalone project:
// https://docs.google.com/spreadsheets/d/1CsqHDqzYYPPv35H1szFWd2fo7SACY0xA2kDB_PcrcHc/edit
const SHEET_ID = '1CsqHDqzYYPPv35H1szFWd2fo7SACY0xA2kDB_PcrcHc';
const SHEET_NAME = 'Applications';
const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = {
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx'
};

const HEADERS = [
  'Timestamp', 'Role', 'Full Name', 'Email', 'Phone', 'City, State',
  'NMLS ID', 'Resume', 'Message', 'Source', 'Status', 'Reviewed by', 'Notes'
];

function getResumeFolder() {
  const id = PropertiesService.getScriptProperties().getProperty('RESUME_FOLDER_ID');
  if (!id) throw new Error('Resume storage is not configured.');
  const folder = DriveApp.getFolderById(id);
  if (!folder || folder.isTrashed()) throw new Error('Resume storage is unavailable.');
  return folder;
}

/**
 * Health check — GET the /exec URL in a browser. Reports configuration as
 * true/false only; never returns data, IDs or the secret.
 *   {"ok":true,"service":"key2nest-careers","version":"rev76",
 *    "checks":{"sheet":true,"turnstileSecret":true,"resumeFolder":true}}
 * "ok" is true only when every check passes.
 */
function doGet() {
  const checks = { sheet: false, turnstileSecret: false, resumeFolder: false };
  try { checks.sheet = !!SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME); } catch (e) {}
  try { checks.turnstileSecret = !!PropertiesService.getScriptProperties().getProperty('TURNSTILE_SECRET_KEY'); } catch (e) {}
  try {
    checks.resumeFolder = !!getResumeFolder();
  } catch (e) {}
  const ok = checks.sheet && checks.turnstileSecret && checks.resumeFolder;
  return json({ ok: ok, service: 'key2nest-careers', version: 'rev76', checks: checks });
}

function doPost(e) {
  // One submission at a time: the duplicate check and the append must not
  // interleave, or two quick clicks could both pass the check.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json({ ok: false, error: 'Busy — please try again in a moment.' });
  try {
    return handlePost(e);
  } finally {
    lock.releaseLock();
  }
}

function handlePost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) return json({ ok: false, error: 'Empty request.' });
    const data = JSON.parse(e.postData.contents);

    const action = data.submissionType === 'interest' ? 'careers-interest' :
      (data.submissionType === 'application' || data.submissionType === undefined) ? 'careers-application' : null;
    const ts = verifyTurnstile(data.turnstileToken, action);
    if (!ts.ok) return json({ ok: false, error: ts.error });

    /* ------------------------------------------------------------------
       Two submission types land in this script and the same careers sheet:

       - 'application' (default, legacy) — the full job application with
         resume upload. Requires every applicant field. Resume saved to
         Drive, duplicate (email + role) blocked, email to admin@ carries
         the resume as attachment.

       - 'interest' — the lightweight quick-interest form at the top of
         /careers. No resume, no location required, no duplicate guard
         (people can inquire about multiple roles). Appends a row with
         Role='Interest — <chosen role>' so the Status column still works
         and the row is distinguishable in the sheet. Email to admin@ is
         a short summary.

       Backward-compatible: a payload without submissionType falls through
       to 'application' so existing deployments keep working.
       ------------------------------------------------------------------ */
    const submissionType = (data.submissionType === 'interest') ? 'interest' : 'application';

    if (submissionType === 'interest') {
      return handleInterest(data);
    }

    const required = ['role', 'name', 'email', 'phone', 'location', 'resumeName', 'resumeData'];
    for (const k of required) {
      if (!data[k] || typeof data[k] !== 'string') {
        return json({ ok: false, error: 'Missing field: ' + k });
      }
    }

    // Open the sheet up front and reject duplicates BEFORE storing anything, so a
    // duplicate never creates an orphan Drive file or notification email. Same
    // applicant (email) + same role is a duplicate; other roles are allowed.
    const ss = SpreadsheetApp.openById(SHEET_ID);
    const sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) return json({ ok: false, error: 'Application storage unavailable.' });
    if (isDuplicate(sheet, data.email, data.role)) {
      return json({ ok: false, code: 'duplicate', error: 'We have already received your application for this role.' });
    }

    // Resume: decode, size- and type-check server-side (never trust the client).
    const bytes = Utilities.base64Decode(data.resumeData);
    if (bytes.length > MAX_RESUME_BYTES) return json({ ok: false, error: 'Resume over 5 MB.' });
    const ext = ALLOWED_MIME[data.resumeType];
    const nameExt = String(data.resumeName).toLowerCase().replace(/^.*(\.[a-z0-9]+)$/, '$1');
    if (!ext && !['.pdf', '.doc', '.docx'].includes(nameExt)) {
      return json({ ok: false, error: 'Resume must be PDF or Word.' });
    }

    const safe = (s) => String(s).replace(/[^\w .,'@()+-]/g, ' ').trim().slice(0, 200);
    const parts = safe(data.name).split(/\s+/);
    const fileName = (parts[parts.length - 1] || 'Applicant') + '_' + (parts[0] || '') +
      '_' + safe(data.role).replace(/\s+/g, '-') + (ext || nameExt);
    const blob = Utilities.newBlob(bytes, data.resumeType || 'application/octet-stream', fileName);
    const file = getResumeFolder().createFile(blob);
    const resumeUrl = file.getUrl();

    sheet.appendRow([
      new Date(), safe(data.role), safe(data.name), safe(data.email), safe(data.phone),
      safe(data.location), safe(data.nmls || ''), resumeUrl,
      String(data.message || '').slice(0, 2000), safe(data.source || 'Careers page'), 'New', '', ''
    ]);

    MailApp.sendEmail({
      to: NOTIFY_EMAIL,
      subject: 'New Key2Nest Application — ' + safe(data.role) + ' — ' + safe(data.name),
      name: 'Key2Nest Careers',
      replyTo: safe(data.email),
      attachments: [blob], // resume attached for convenience; also saved to Drive + linked in the sheet
      body:
        'New application received.\n\n' +
        'Role:      ' + safe(data.role) + '\n' +
        'Name:      ' + safe(data.name) + '\n' +
        'Email:     ' + safe(data.email) + '\n' +
        'Phone:     ' + safe(data.phone) + '\n' +
        'Location:  ' + safe(data.location) + '\n' +
        'NMLS ID:   ' + safe(data.nmls || '—') + '\n' +
        'Resume:    ' + resumeUrl + '  (also attached to this email)\n\n' +
        'Message:\n' + String(data.message || '—').slice(0, 2000) + '\n\n' +
        'Sheet: ' + ss.getUrl()
    });

    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: 'Could not process your request. Please contact Key2Nest.' });
  }
}

/**
 * Lightweight 'interest' submission from the top-of-page /careers quick form.
 * Only name + email are required. Lands in the same Applications sheet so the
 * careers team has one place to look; Role column shows 'Interest — <role>'
 * so filtering / sorting still works.
 */
function handleInterest(data) {
  if (!data.name || typeof data.name !== 'string' || !data.name.trim()) {
    return json({ ok: false, error: 'Missing field: name' });
  }
  if (!data.email || typeof data.email !== 'string' || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/.test(data.email)) {
    return json({ ok: false, error: 'Missing field: email' });
  }
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return json({ ok: false, error: 'Application storage unavailable.' });

  const safe = (s) => String(s || '').replace(/[^\w .,'@()+-]/g, ' ').trim().slice(0, 200);
  const chosenRole = safe(data.role || '').trim() || 'General';
  const roleLabel = 'Interest — ' + chosenRole;

  sheet.appendRow([
    new Date(), roleLabel, safe(data.name), safe(data.email), safe(data.phone || ''),
    safe(data.location || ''), safe(data.nmls || ''), '', // empty Resume column
    String(data.message || '').slice(0, 2000),
    safe(data.source || 'Careers — Quick interest'), 'New', '', ''
  ]);

  MailApp.sendEmail({
    to: NOTIFY_EMAIL,
    subject: 'New Career Inquiry — ' + safe(data.name) + ' — ' + chosenRole,
    name: 'Key2Nest Careers',
    replyTo: safe(data.email),
    body:
      'New career inquiry (not a full application — candidate asked for a conversation first).\n\n' +
      'Role of interest: ' + chosenRole + '\n' +
      'Name:             ' + safe(data.name) + '\n' +
      'Email:            ' + safe(data.email) + '\n' +
      'Phone:            ' + safe(data.phone || '—') + '\n\n' +
      'Message:\n' + String(data.message || '—').slice(0, 2000) + '\n\n' +
      'Sheet: ' + ss.getUrl()
  });

  return json({ ok: true });
}

/**
 * Duplicate guard. The same applicant (identified by email) applying to the
 * SAME role is a duplicate; the same person applying to a DIFFERENT role is
 * allowed. Compares the Email and Role columns case-insensitively.
 */
function isDuplicate(sheet, email, role) {
  const last = sheet.getLastRow();
  if (last < 2) return false; // header only, no applications yet
  const roleCol = HEADERS.indexOf('Role');
  const emailCol = HEADERS.indexOf('Email');
  const rows = sheet.getRange(2, 1, last - 1, HEADERS.length).getValues();
  const e = String(email || '').trim().toLowerCase();
  const r = String(role || '').trim().toLowerCase();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][emailCol] || '').trim().toLowerCase() === e &&
        String(rows[i][roleCol] || '').trim().toLowerCase() === r) {
      return true;
    }
  }
  return false;
}

/** Cloudflare Turnstile siteverify — fails closed, token never stored. */
function verifyTurnstile(token, expectedAction) {
  const denied = { ok: false, error: 'Security check failed. Please try again.' };
  if (typeof token !== 'string' || !token.trim() || token.length > 2048 || !expectedAction) return denied;
  try {
    const secret = PropertiesService.getScriptProperties().getProperty('TURNSTILE_SECRET_KEY');
    if (!secret) return denied;
    const response = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'post',
      payload: { secret: secret, response: token },
      muteHttpExceptions: true,
      followRedirects: false
    });
    if (response.getResponseCode() !== 200) return denied;
    const result = JSON.parse(response.getContentText());
    if (result.success !== true || result.action !== expectedAction) return denied;
    if (result.hostname !== 'www.key2nesthomeloans.com' && result.hostname !== 'key2nesthomeloans.com') return denied;
    return { ok: true };
  } catch (_) {
    return denied;
  }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
