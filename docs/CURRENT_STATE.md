# Current state

## 2026-12-27 production release

- Public candidate app: https://counselflow-fawn.vercel.app/
- Express API health: https://counselflow-api-cptl.onrender.com/api/health
- Vercel production and Render service both deploy from `main` at the verified
  integration commit `b43b460` before this documentation PR. API CORS allows the
  exact public Vercel origin. MongoDB Atlas stores audits and locked snapshots.
- Live browser smoke: sample candidate generated seven options and two warnings;
  swap plus removal reduced the list to six; re-audit #2 cleared all findings;
  lock saved a snapshot and a page refresh resumed the same locked dossier.
- GitHub Actions combined checks passed on PRs #22 through #25. The release docs
  PR should pass the same CI before merging. Historical notes below predate this
  release; check this section first.
- Privacy notice and workspace erasure are deployed. The API regression suite
  covers token isolation, erasure, retry, and stale-audit rejection. The live
  erasure control was not executed against the saved smoke-test dossier.
- Known limit: source data are labelled historical reference cycles and must be
  checked against current official notices before any real preference submission.
  Render's free tier can cold start on the first request.


## December 2026 MERN integration checkpoint

- React/Vite now calls a Node/Express API under `services/api` for generation,
  audit and lock. The API uses MongoDB for server audit records and locked snapshots.
- Anonymous workspaces use random browser tokens. This is a training MVP; login,
  and recovery across devices need a later implementation. Workspace erasure is implemented.
- Existing strategy and audit algorithms remain deterministic. Before lock the
  API checks each option against canonical generated facts and verifies its own
  latest audit record. The frontend draft resumes from localStorage on refresh.
- Re-audit now compares the browser's previous run ID to the stored audit atomically;
  a stale tab receives 409 instead of overwriting a newer audit. A regression case
  exercises the rejected second request. CI passed after integration.
- `npm run check` covers frontend/backend typechecks, contract and API tests,
  and the production Vite build. See `services/api/README.md` for local setup.
- Atlas and the Render API are connected and `/api/health` returned `ok` on 2026-12-27.
  The integrated public frontend and README live link were verified on 2026-12-27.
- The rest of this document is the August 2026 hackathon checkpoint and may
  describe the historical mock-only integration.

Last updated: 2026-08-22

## Repository

- Remote: `https://github.com/kavya-jain14/COUNSEL-FLOW`
- Remote default branch: `main`
- Latest main checkpoint integrated through GitHub: `164235b`
- PR #5 merged the frontend contract adapter.
- PR #6 merged named rank-buffer strategy rules and boundary tests.
- PR #8 merged domicile, sub-quota, home-city and exclusion-id contract fixes.
- PR #9 merged the final strategy-item contract bug fix.
- PR #10 merged multi-authority datasets, round progression and the deterministic
  candidate decision-impact evaluator.
- Active UI branch: `feat/calm-scholar-ui`, created from latest `main`.

## Locked product decisions

- The hackathon hero remains profile, ordered preference strategy, explanations, conflict
  audit, visible fix or override, re-audit and immutable lock.
- The strategy and audit engines remain deterministic.
- Optional AI may clarify supplied facts only.
- Unresolved critical or warning findings block locking.
- A kept warning requires a written reason and a fresh audit.

## Latest main integration

- Preserved UPTAC, JoSAA and IPU authority selection plus the newly ingested official
  cutoff datasets.
- Preserved round allotment recording and next-round improvement filtering.
- Preserved the deterministic decision-impact evaluator and its candidate-specific fit,
  compromise, risk and evidence-gap explanations.
- Restyled the decision-impact modal as a single-column ruled dossier. Its prior three
  column card layout, colored edge treatments, rounded surfaces and decorative glyphs are
  not exposed in the Calm Scholar layer.

## Calm Scholar UI checkpoint

- Replaced the dark SaaS skin with a document-driven admissions dossier system.
- Palette is limited to soft sky blue, deep navy, warm paper, crisp off-white and beige.
- Libre Baskerville is the display face, IBM Plex Sans is the body face and IBM Plex Mono
  is used for rank, fees, distance, codes and revisions.
- The five-step sidebar is now a numbered document index with no icon library or decorative
  completion marks.
- Profile sections use ruled form bands; strategy and lock use flat registers; explanation
  content is marginalia; conflict decisions read as audit records.
- Added a real landing specimen derived from the golden demo profile: seven surviving
  options and exactly two warnings, CF-01 and CF-08.
- Gradients, shadows, glass, decorative emoji, pill navigation, oversized corner radii,
  purple-black styling and decorative motion are disabled by the active visual layer.
- Removed candidate-facing API payloads, integration-lab navigation, spinner glyphs and
  decorative reorder arrows.
- Added deployable privacy and terms notices linked from the landing document footer.
- Updated every active brand asset to the Calm Scholar palette and typography.
- The redesign is isolated in `src/styles/calm-scholar.css`; strategy, audit, lock and
  contract behavior remain unchanged.
- Full design notes: `design/CALM_SCHOLAR.md`.

## Verification

- Shared-contract TypeScript build: passed.
- Root TypeScript `--noEmit`: passed.
- Contract test suite: 14 passed, 0 failed.
- Production Vite build: passed, 130 modules transformed.
- Privacy and terms pages are included in the production output.
- `git diff --check`: passed.
- Golden engine and audit run: 7 options, 0 critical, 2 warnings (CF-01 and CF-08).
- Responsive desktop/mobile rules are implemented at 900 px and 680 px.
- The cloud browser cannot open this workspace's localhost preview, so the final screenshot
  pass must be done on Kavya's Mac before presentation.

## 2026-12-25 dark editorial checkpoint

- Branch: `feat/editorial-dark-dossier`, PR #23. The near-black/ivory palette is
  isolated in `src/styles/editorial-dark.css` and covers the candidate flow.
- Standalone privacy and terms pages use the same dark scheme through
  `public/legal.css`; the README now describes the active UI accurately.
- PR #23 CI and desktop Vercel preview passed. The combined MERN build must pass
  on the merge branch before final integration.
- Desktop landing, profile and legal-page previews were visually inspected.
  Mobile and keyboard checks remain release gates.
- Next: verify combined CI, merge with development history preserved, then
  complete the integrated frontend deployment and mobile/keyboard checks.

## Immediate commands

```bash
git remote set-url origin https://github.com/kavya-jain14/COUNSEL-FLOW.git
git fetch origin --prune
git switch feat/calm-scholar-ui
npm ci
npm run check
npm run dev
```

Do not run `npm audit fix --force` during the hackathon. Capture one desktop landing
screenshot, one strategy screenshot and one 375 px profile screenshot for the PR and demo
deck.

## 2026-12-27 reference-cycle copy checkpoint

- The global dossier reference no longer presents 2026 as the dataset cycle.
- The UPTAC landing specimen is labelled as a historical 2024 sample and directs
  candidates to verify current official notices before filling preferences.
- Ranking, audit, lock and dataset contents remain unchanged. PR #24 CI passed;
  the combined MERN and dark UI branch must pass CI before merge.

## 2026-12-27 workspace erasure integration checkpoint

- Token-scoped deletion removes stored audits and locked snapshots; the UI clears
  its draft and token only after the API confirms success.
- The API test covers missing token, cross-workspace isolation, deletion and retry.
- Atlas and Render are connected. The combined app and live erasure flow still need
  verification before public release.
