# Careers endpoint — diagnosis and redeployment (owner action)

## Diagnosis (verified 2026-12-14)

| Check | Result |
|---|---|
| `GET` live careers `/exec` URL (`AKfycbzYJ7ns…mg/exec`, the URL in `careers.html`/`careers.js` since commit d22ffc2, 2026-08-05) | **HTTP 404**, Google Drive page "Sorry, the file you have requested does not exist" |
| Same deployment id with `/dev` | 404 |
| Contact-form endpoint (`AKfycbysqol…/exec`, same account family) | 200, `Key2Nest contact form endpoint is live.` |

A sign-in or "You need access" page would mean an access-setting problem. A
Drive "file does not exist" 404 means **the deployment id no longer exists**:
the deployment was archived/deleted, or the script project was deleted or moved
to the trash. No change on the website can fix this. The deployment must be
recreated by the account that owns the careers sheet.

## What the site does in the meantime (this PR)

* Both careers forms read the URL from a single
  `<meta name="k2n-careers-endpoint">` tag in `careers.html`.
* When a visitor starts the interest form or opens an application, the page sends one
  `GET` (the script's `doGet()` health check, 10 s timeout). If the answer is not
  `{"ok":true,…}`, both forms show a visible notice with the direct email
  and phone fallback. Submissions are never silently lost: a failed POST
  still shows the failure message with the same fallback (tested).

## Corrected script

`careers-apps-script.gs` in this PR. Changes vs. the previous version:

* `doGet()` returns a JSON health check:
  `{ok, service:'key2nest-careers', version:'rev76', checks:{sheet, turnstileSecret, resumeFolder}}`.
  It returns booleans only, never ids, emails or data.
* The résumé folder is pinned by id (Script Property `RESUME_FOLDER_ID`, written by
  `setup()`), so a same-named folder can never receive résumés.
* `doPost` takes a script lock (20 s), so concurrent submissions cannot interleave rows.
  An empty body is rejected.
* The email validation matches the website.
* The existing workflow is unchanged: Turnstile verification (fails closed) →
  résumé saved to the private "Key2Nest – Resumes" Drive folder → row appended to
  the **Applications** tab of sheet `1CsqHDqz…` → summary email to
  `NOTIFY_EMAIL`. Sheet and folder stay Restricted; "Execute as: Me" means
  the public only ever reaches `doGet`/`doPost`.

## Exact steps (admin@key2nesthomeloans.com, ~10 minutes)

1. Open the careers sheet (Drive → "Careers") → **Extensions → Apps Script**.
   *If an old project opens, check **Deploy → Manage deployments → Archived**. An
   archived deployment cannot be restored with the same URL, so continue below.*
2. Replace the contents of `Code.gs` with `careers-apps-script.gs` from this PR. Save.
3. **Project Settings → Script Properties**: confirm `TURNSTILE_SECRET_KEY`
   exists. It is the same secret the contact-form script uses (Cloudflare dashboard →
   Turnstile → site `0x4AAAAAADvDb65eLmlL1DhS` → Secret key). Add it if missing.
4. Select function **`setup`** → **Run** → approve the Sheets/Drive/Gmail scopes.
   The log must show no error. Script Properties now also contain `RESUME_FOLDER_ID`.
5. **Deploy → New deployment → Web app**. Set Description `careers rev76`,
   **Execute as: Me**, **Who has access: Anyone** → Deploy. Copy the `/exec` URL.
6. Open that URL in a private window. It must show
   `{"ok":true,"service":"key2nest-careers","version":"rev76","checks":{"sheet":true,"turnstileSecret":true,"resumeFolder":true}}`.
   If any check is `false`, fix that item (step 3 or 4) and reload. No redeploy is needed for
   Script Property changes.
7. Send the URL to the developer (or edit it yourself): it goes into exactly one place,
   `careers.html` → `<meta name="k2n-careers-endpoint" content="…/exec">`.
   After merge and deploy, the notice disappears automatically.
8. Do one real end-to-end test yourself with a dummy PDF. Confirm the row, the Drive file
   and the notification email. Then delete the test row and file.
9. **Never archive this deployment.** For future script edits use **Manage deployments
   → Edit (pencil) → Version: New version**, which keeps the same URL.

## Permissions observed (metadata only; no applicant data was read)

| Item | Verified? | Finding |
|---|---|---|
| Careers sheet `1CsqHDqz…` ("Careers") | Verified (Drive API metadata) | Owner admin@. **Also shared: domain `key2nesthomeloans.com` = reader (link-only)**. Anyone in the Workspace who has the link can read applicant PII. To be truly Restricted, remove the domain permission (owner decision; not changed here). One tab "Applications". |
| Résumé folder "Key2Nest – Resumes" | **Not verified** | Not visible to the connected account. The owner must check Share → General access = Restricted. |
| Apps Script project | **Not verified** | Not visible to the connected account. Its state is inferred only from the 404. |
| Leads sheet | **Not verified** | Not found for the connected account. |
