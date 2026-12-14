# Licensed-states reconciliation (2026-12-14)

## Sources tried

| Source | Authority | Result |
|---|---|---|
| NMLS Consumer Access, company 2819804 | **Authoritative** | **Blocked**: Cloudflare "Sorry, you have been blocked" (HTTP 403) from this environment, both by HTTP and in a real browser. **Not verified.** |
| Internal Drive sheet "Key2Nest – Company & LO State License" (owner admin@, last modified 2026-12-02) | Company's own approved record, not a regulator record | Read (values only) |
| Website (`licensed-states.js`, JSON-LD, meta, cards, Terms, Careers) | A claim, not evidence | 16 states |

## Comparison (company level)

| State | Website | Internal record: type | Internal record: company status |
|---|---|---|---|
| Alabama | ✔ | Broker | Approved |
| Arizona | ✔ | Lender | Approved |
| Arkansas | ✔ | Both | Approved |
| California | ✔ | Both | Approved |
| Colorado | ✔ | Both | Approved |
| Connecticut | ✔ | Lender | Approved |
| Florida | ✔ | Both | Approved |
| Georgia | ✔ | Lender | Approved |
| **Illinois** | **✔** | **no row** | **absent from record** |
| Indiana | ✔ | Broker | Approved |
| Kansas | ✔ | Both | Approved |
| New Jersey | ✔ | Lender | Approved |
| Oklahoma | ✔ | Broker | Approved |
| South Carolina | ✔ | Broker | Approved |
| Tennessee | ✔ | Both | Approved |
| Texas | ✔ | Both | Approved |
| Virginia | ✘ | (blank) | Not Approved |

**Result:** 15 of 16 website states match the internal record. **Illinois is
claimed on the website but does not appear in the company's own licence
record.** Either the record is out of date (a licence granted after
2026-12-02), or the site advertises in a state where the company is not licensed.
This can only be settled on NMLS Consumer Access. Until then, treat it as a **P0
compliance blocker**.

A prepared patch that removes Illinois site-wide (15 states, "fifteen"; 20 files, including the tests) is in
`illinois-removal.patch`. It applies cleanly on 43fe640, and the static suite plus the homepage/FAQ/map e2e tests pass with it applied. It has **not** been applied: the founder decides,
based on the NMLS record.

## Licence type vs. website wording

The internal record lists **Lender-only** licences in AZ, CT, GA and NJ, and
**Broker-only** licences in AL, IN, OK and SC. The website calls the company "a licensed
mortgage broker" everywhere (footer, Terms, FAQ, JSON-LD `MortgageBroker`)
and shows the **Equal Housing Lender** logo. See the compliance table, items C1/C2.

## Loan-officer level (internal record)

Approved states per loan officer (other states: "Not Approved"):

| Loan officer | NMLS (verified on ARIVE) | Approved states (internal record) |
|---|---|---|
| Venkata Rajaneesh Jandhyam | 2142434 | AZ, AR, CA, CT, IN, KS, TN, TX |
| Sreedhar Reddy Seelam | 2085620 | AZ, AR, CA, CT, FL, GA, IN, KS, NJ, OK, TN, TX |
| Sreelakshmi Jasti | 2565439 | FL, NJ, TX, VA |
| Naveen Cheedhalla | 2666486 | AZ, AR, CA, FL, GA, NJ, TX |
| Sai Vivek Boddu | 2331676 | AZ, AR, FL, GA, SC, TN, TX |
| Imaad Ghouri | 2907111 | TX |
| Sridhar Kumar Sannidhi | 2811504 | TX |
| Sindhura Reddy (Purumandla) | 2814496 | TX |

Each loan officer's digital card (`/cards/<slug>`) shows the company's full
16-state list under the company name. A reader can take that as the
loan officer's own licensing. See item C5.

## How the owner verifies (10 minutes, from a normal office browser)

1. Open https://www.nmlsconsumeraccess.org/EntityDetails.aspx/COMPANY/2819804 →
   "View Company Details" → **State Licenses/Registrations**.
2. For each row note: regulator, licence name, number, **Authorized to conduct
   business = Yes**, status = Approved.
3. Save the page as PDF. Record it with `kage licence verify` (KAGE repo), which
   stores the evidence hash in `data/licensing.json`.
4. If Illinois is not listed as Approved + Authorized: apply
   `docs/remediation/illinois-removal.patch` (`git apply`) and deploy.
5. Update the internal sheet if Illinois *is* licensed.
