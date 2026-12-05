# ISP editor + e-signature: fresh look (2026-12-01)

## Where things stand

| Piece | State |
|---|---|
| In-app ISP + Fire Evac form editor | **Plan only** (`docs/plans/2026-09-28-001-feat-isp-and-fire-evac-forms-plan.md`). No code. |
| E-signature | **PR #19** (Documenso, self-hosted), draft since 9/11. +9,350 lines, **conflicting**, 110 commits behind `deployment`. Its migration is `0015`, but `deployment` has reached `0026` and code-login adds `0027`. Its editor is a generic "narrative + goals" form, not the Dane County ISP layout. |
| Locked decision #1 (9/28) | "Typed name + date in-app; guardian/provider wet-sign the printed copy. No e-sign." Building e-sign **reverses this**. |

## What changed since September

1. **DQA Memo 26-001 (Aug 17, 2026)** applies to AFHs, CBRFs and RCACs. When records are electronic, the provider must give surveyors **read-only login credentials within 2 hours** of the entrance conference, with navigation instructions. The memo names **"assessments, individual service plans and medication administration records"** as examples. Our inspector role already fits this. ISPs and evac assessments built in-app with an inspector view stop being a nice-to-have and become what surveyors expect.
2. **Documenso's hosted pricing (page dated Nov 4, 2026):**
   - Teams: $40/mo, with embedded signing.
   - Platform: $250/mo, white-label.
   - HIPAA is listed only as "Compliant (Enterprise)". The pages say nothing about a BAA.

   Self-hosting is still free to license, but you run the server yourself.
3. **The official F-62373 PDF is flat**, with no AcroForm fields. It is also encrypted. Filling the state's PDF directly is not viable, so the plan's HTML replica plus our own PDF snapshot is the right call. DHS also publishes a `.docx`.

## Who has to sign

DHS 88 says the ISP must carry "a statement of agreement... dated and signed by all persons involved in developing the plan." It is reviewed every 6 months. The signers fall into two groups:

- **In person, at the house:** licensee or provider, resident, supervisor.
- **Remote:** guardian, IRIS consultant or care manager.

Volume is about 25 residents × 2 ISPs a year, so **roughly 50 signature packets a year**. Fire Evac only needs internal evaluators, so a typed name is enough there and it needs no e-sign at all.

## Options compared

| Option | Cost / yr | PHI leaves our stack? | Ops burden | Fit |
|---|---|---|---|---|
| **A. Self-hosted Documenso (PR #19)** | $0 license + a VPS, SMTP, signing cert and backups. The host must sign a BAA. | Yes, to a second system we run | **High**: a second app, Postgres, cert renewals, upgrades | Overbuilt for ~50 docs a year. The PR needs a near-rewrite to rebase. |
| **B1. DocuSign** | BAA only on Enhanced/Enterprise (custom quote). The API Starter tier (~$600/yr) has no embedded signing and no BAA. | Yes | Low | Costly for this volume. Name recognition is the only edge. |
| **B2. Dropbox Sign** | Standard API ~$3,600/yr, plus a BAA with a minimum contract value | Yes | Low | Expensive. |
| **B3. BoldSign** | ~$30/mo with 40 envelopes included, then $0.75 per envelope. BAA on annual plans (confirm it covers the API tier). | Yes | Low | **Cheapest credible vendor.** |
| **B4. Documenso Cloud** | Teams $480/yr. HIPAA/BAA only on Enterprise (custom quote). | Yes | Low | The BAA gap blocks it. |
| **C. Native in-app signing** | $0 vendor cost | **No** | Medium: we own the audit trail | Best fit with the form editor, the inspector access and the existing auth. |

## Recommendation: build the form editor, then native signing, and keep BoldSign as the fallback

### 1. Build the form editor as planned, with these upgrades

- **Plan every ISP after the first as a review.** Six-month reviews are most of the volume. "New version from current" should show a **"changed since last plan" diff**. The staff acknowledgment screen can then lead with what changed, instead of making staff reread 9 sections.
- **Autosave drafts** (debounced), plus a per-section completeness badge in the sticky nav.
- **Freeze on finalize.** Store a SHA-256 of the canonical form data (`formKey + formRevision + formData`, keys sorted). Every later signature binds to that hash, and any edit makes a new version. Hashing the data rather than a PDF means no PDF library is needed, and every view (print, remote signing, inspector) can re-check it. *(Revised 12/1 during design; it was a server-side PDF hash.)*
- **Do the inspector view in Phase 2, not last** (Memo 26-001).

### 2. Native signing (option C)

- **In-person signing:** "Sign on this device" on the house tablet. The signer reviews the frozen document, ticks the consent box ("I agree to sign electronically"), and draws or types a signature. We record their name and role, the timestamp, the device and user, and the document hash.
- **Remote signing:** for the guardian or IRIS consultant. They get a single-use link that expires in 7 days. A 6-digit **email OTP** is sent via Resend, which we already use, and it must be entered before the document opens. The rest matches in-person signing, and the signer gets an emailed copy once everyone has signed.
- **Completion:** once everyone has signed, the print view ends with a **certificate page**. It lists each signer, method, time, IP and OTP verification, plus the hash.
- **Legal footing:** Wis. Stat. ch. 137 (UETA) gives e-signatures legal effect when the parties agree to transact electronically, hence the consent checkbox. DQA's e-signature guidance asks for written policies, signer control, integrity and a backup.
- **Before relying on it:** confirm with the DQA regional office and the IRIS agency (one email) that they accept e-signed ISPs.

### 3. Escape hatch

Put signing behind a small `SignatureProvider` interface. If an agency insists on a commercial vendor, plug in BoldSign; no new form editor is needed.

### 4. PR #19

Close it. Salvage these ideas, not the code:

- the frozen-snapshot rule
- idempotent archival keyed by packet UUID
- PDF pagination and signature-field layout

Do **not** carry over the second service.

## Still open (from the 9/28 plan, plus new questions)

1. Reverse locked decision #1, so that e-sign is in scope and wet signatures become the fallback?
2. When the request says "DocuSign", does it mean that product, or e-signing in general?
3. Evac finalization rule: must every item be answered, or at least one Yes in each of Sections I–V?
4. ISP Section 6 title: is it "Transportation"?
5. Should the IRIS consultant field prefill from `residents.caseManagerName`?
6. BAAs: do we have them with Neon, Vercel and the object-storage host? They're needed **regardless of the option chosen**, because ISPs are already stored here.

## Sources

- [DQA Memo 26-001, Surveyor Access to Records (Aug 17, 2026)](https://www.dhs.wisconsin.gov/dqa/memos/26-001.pdf)
- [DQA bulletin: Electronic Signatures on Health Care Documents](https://content.govdelivery.com/accounts/WIDHS/bulletins/2a30f15). The linked P-02770 now returns 404.
- [Wis. Stat. 137.15 (UETA)](https://docs.legis.wisconsin.gov/document/statutes/137.15)
- [DHS 88.06: ISP participants and signatures](https://docs.legis.wisconsin.gov/code/admin_code/dhs/030/88/09/2)
- [F-62373 PDF](https://www.dhs.wisconsin.gov/forms1/F6/F62373.pdf) · [F-62373 .docx](https://www.dhs.wisconsin.gov/forms1/f6/f62373.docx)
- [Documenso pricing](https://documenso.com/pricing) · [Documenso certifications](https://docs.documenso.com/docs/compliance/certifications)
- [BoldSign API pricing](https://boldsign.com/esignature-api/) · [BoldSign pricing / HIPAA](https://boldsign.com/pricing)
- [Dropbox Sign HIPAA](https://help.dropbox.com/security/dropbox-sign-hipaa-compliance) · [Dropbox Sign API plans](https://help.dropbox.com/plans/how-much-does-the-dropbox-sign-api-cost)
- [DocuSign healthcare plans](https://www.docusign.com/solutions/industries/healthcare/plans) · [DocuSign BAA eligibility (SignEasy)](https://signeasy.com/blog/business/is-docusign-hipaa-compliant) · [DocuSign API pricing (SignEasy)](https://signeasy.com/blog/business/docusign-api-pricing)
- [DocuSeal pricing (Verdocs)](https://verdocs.com/blog/docuseal-vs-documenso)
