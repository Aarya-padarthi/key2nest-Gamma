# ARIVE application destinations — live verification (2026-12-14)

Method: each "Apply" destination used on the site (`/team` drawer and
`/cards/<slug>`) was opened in Chromium (Playwright). The rendered page header
"YOUR MORTGAGE ADVISOR" was read. **All form POSTs were blocked at the network
layer; nothing was typed or submitted.** Screenshots are kept in the private
session evidence (not committed: they contain the ARIVE page only).

| Site slug | Destination | Advisor shown on ARIVE | Title on ARIVE | NMLS on ARIVE | Matches site |
|---|---|---|---|---|---|
| vivek | `key2nesthomeloans.my1003app.com/2331676/register` | Sai Vivek Boddu | Loan Officer | 2331676 | ✔ |
| naveen | `…/2666486/register` | Naveen Cheedhalla | Loan Officer | 2666486 | ✔ |
| rj | `…/2142434/register` | (RJ) Venkata Rajaneesh Jandhyam | Sr. Loan Originator | 2142434 | ✔ |
| lakshmi | `…/2565439/register` | Sreelakshmi Jasti | Loan Officer | 2565439 | ✔ name/NMLS. **Phone differs**: ARIVE (469) 400-7113 vs site +1 469 970 6522 |
| imaad | `…/2907111/register` | Imaad Ghouri | Loan Officer | 2907111 | ✔ |
| sindhura | `…/2814496/register` | Vasudev Sindhura Reddy Purumandla | Loan Officer | 2814496 | ✔ (legal name longer than site's "Sindhura Purumandla") |
| sridhar | `…/2811504/register` | Sridhar Sannidhi | Loan Officer | 2811504 | ✔ |
| sreedhar | `…/2085620/register` | Sreedhar Seelam | Mortgage Loan Originator | 2085620 | ✔ |

8/8 destinations route to the correct loan officer. Open items: Lakshmi's
phone number (which one is current?) and whether NMLS-registered legal names must
appear (decision C6).
