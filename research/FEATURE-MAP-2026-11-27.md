# XingchiAPI feature map and implementation evidence

Captured 27 Nov 2026. This report separates a signed-in live account observation, code served to every visitor by live, and public upstream source. Presence in a JavaScript bundle alone does not prove an account can use that feature.

## Evidence identity

- Signed-in UI observations: `../LIVE-RECON-2026-11-27.md` (MausBot's account, read-only). That report covers one account only; it recorded check-in already claimed, zero spins and boxes, no subscriptions and no configured monitor channels.
- Live root HTML and injected runtime config: `evidence/live/homepage.html`, `evidence/live/public-config.json`. `__APP_CONFIG__.version` is empty; no deployment commit/build ID was provided.
- Live application bundle: `evidence/live/index-BUbXXv_w.js`, SHA-256 `f0eae121c17d6bfb9c5e9e257924344c3f992d57e4fb44b79e2c4b7f006be179`. The bundle references 141 JavaScript chunks; all 141 were fetched successfully and stored in `evidence/live/chunks/`.
- Live public flags relevant to routing: registration, Linux.do, Turnstile, channel monitor, subscriptions, affiliate, and lottery are enabled; payments, subscription purchases, MCP, model plaza, and available channels are disabled. Email verification, password reset, TOTP and passkey flags are false. `api_base_url` is `https://api.xingchiapi.com` for the model gateway; the account-management client has relative base `/api/v1` on `xingchiapi.com`.
- Upstream source checkout: `evidence/upstream/sub2api`, `main`, clean at `e38f8ad784d08e5f8be9ee7bfb70274f83a4e4a5`. No applicable `AGENTS.md` or `.codegraph` was found. The live config contains no version, so this checkout cannot be asserted to be the deployed commit.

## Signed-in live observation

| Route | Observed purpose and eligibility | Automation evidence / limit |
| --- | --- | --- |
| `/dashboard` | Summary, check-in, quota, costs and lottery/box progress. One inspected account reported `Claimed today`, seven check-ins/2,100 total quota; weekly dedicated/rebate panels were visible. | The feature exists on the inspected live account. Check-in's separate server reset was not established. This account already claimed, so live claim is untested. |
| `/keys` | One active API key. Create form fields were Name, Provider, Group, Custom Key, IP Restriction, Quota, Rate and Expiration. | Reading the form is possible, but create/edit/delete is an account-changing action and out of scope. Never collect or show key values. |
| `/usage` | Filters, charts, pagination and CSV export. | Read-only summary/reporting is a plausible use; account-specific values and export were not independently exercised by this extension. |
| `/monitor` | Channel health UI, with 7/15/30-day range and 60-second refresh. No channels were configured for the inspected account. | Needs configured channels before an alert can be validated. A green “operational” label alone does not validate a model. |
| `/subscriptions` | Subscription list. The inspected account reported no active plan. | Expiry reminders are useful only for accounts with a plan. Config flag on does not prove an account has a subscription. |
| `/redeem` | Enter code and review redemption history. | Redemption consumes a one-use code and changes entitlements/balance; the extension does not redeem. |
| `/lottery` | Ticket count, spend progress, history and draw UI. Inspected account had 0 tickets. One ticket is awarded per 500 balance quota spent in the week; reward tickets may arrive with delay and expire at weekly reset. | State read only; no draw in the extension. Exact live values can change. |
| `/blind-box` | Blind-box balance, reward odds, history and open UI. Inspected account had 0 boxes; live page describes a 5% box award chance per draw. | State read only; no box opening. Reward odds do not establish which account has an available box. |
| `/affiliate` | Referral code/link, rebate quota and transfer UI. Inspected account had no rebate quota available to transfer. | Read-only summary is possible; transfer is a balance-moving action and out of scope. |
| `/profile` | User image/name/email, login binding, password change, 2FA and passkey panels. 2FA/passkey were not configured by the site administrator. | Read-only account identity check is used when adding accounts; no profile or security changes. |

## What the live-served JavaScript proves

| Capability | Live chunk/source evidence | Proven request / condition |
| --- | --- | --- |
| Check-in status and claim | `chunks/DashboardView-BbIJk4EX.js`; `chunks/AppLayout.vue_vue_type_script_setup_true_lang-BEm1ufRt.js` | `GET /user/checkin`; `POST /user/checkin` only after the dashboard observes the station enabled and not yet claimed. UI handles `CHECKIN_ALREADY_CLAIMED`. The deployed build ID and user's current eligibility remain unknown. |
| Dedicated balance and daily rebate | `chunks/AppLayout.vue_vue_type_script_setup_true_lang-BEm1ufRt.js`; `chunks/welfare-BpAMRxVc.js` | Read endpoints `GET /user/dedicated-balance`, `GET /user/welfare`. Dashboard hides sections when the returned feature state is disabled. |
| Today's usage/cost | `chunks/usage-BvbdYXhv.js`; `chunks/DashboardView-BbIJk4EX.js` | Read endpoint `GET /usage/stats?period=today`; the real client adds the browser timezone and `X-User-UI-Request: 1`. |
| Lottery/boxes | `chunks/lottery-D9l07TD3.js`, Dashboard chunk | Read `GET /lottery`, `GET /lottery/blind-box`. Draw and open actions are separate POSTs and are intentionally not called. |
| Route flags | `index-BUbXXv_w.js`; `chunks/AppLayout.vue_vue_type_script_setup_true_lang-BEm1ufRt.js` | Payment, model plaza, subscriptions and menu visibility are gated; several routes can redirect even though their chunk is shipped. `run_mode` is only known after sign-in. |
| Login and account identity | `chunks/LoginView-Ds9WwcQV.js`, main bundle | Login supports Turnstile; success stores `auth_token`, `refresh_token` and user identity in website origin storage. This is why same-origin tabs are not separate accounts. Extension capture is restricted to the pending add-account tab and verifies `/user/profile` ID before saving. |

## Upstream-only implementation map

The following files are from public upstream SHA `e38f8ad784d08e5f8be9ee7bfb70274f83a4e4a5`. They help identify likely designs/contracts, but do not prove live availability. API management prefix is `/api/v1` on Xingchi's site; gateway inference uses `/v1` separately.

| Upstream route/source | API operations or behavior | Relevance / restriction |
| --- | --- | --- |
| `/keys`, `frontend/src/api/keys.ts`, `views/user/KeysView.vue` | GET/POST `/keys`, PUT/DELETE `/keys/:id`; groups GET `/groups/available`, `/groups/rates`. | Key responses can include the full API key. Do not retain raw responses or touch key-changing controls. |
| `/dashboard`, `/usage`, `frontend/src/api/usage.ts` | Read `/usage`, `/usage/stats`, dashboard stats/trend/model/snapshot and user API-key daily usage. | Suitable for read-only summaries; usage records may include IPs, key names and costs. |
| `/subscriptions`, `frontend/src/api/subscriptions.ts` | GET `/subscriptions`, `/subscriptions/active`, `/subscriptions/progress`, `/subscriptions/summary`. | Upstream code alone cannot prove a plan exists live. |
| `/redeem`, `frontend/src/api/redeem.ts` | GET `/redeem/history`; POST `/redeem` consumes a code. | State-changing; do not invoke. |
| `/profile`, `frontend/src/api/user.ts`, `api/totp.ts`, `api/passkey.ts` | Read `/auth/me`; profile/password/bindings/2FA/passkeys have PUT/POST/PATCH/DELETE operations. | Do not change profile, credentials, or security options. |
| `/purchase`, `/orders`, `frontend/src/api/payment.ts` | Read plans/config, create orders, cancel/refund; payment-result routes may trigger order verification/resolution. | Never open recovery/payment URLs or invoke payment actions as part of this tool. |
| `frontend/src/api/client.ts`, `frontend/src/api/adminUIRequest.ts` | Website client attaches Bearer from localStorage, credentials, local browser timezone on GET, and `X-User-UI-Request` for allowlisted routes. | XingchiBot sends a separate verified Bearer with cookies omitted, local timezone on GET, and the UI-timing marker. |

Upstream `frontend/src/api/user.ts` exposes no corresponding check-in/welfare client. Live check-in/welfare contracts therefore come from the signed-in report and actual live chunks above, not from upstream assumptions.

## Automation choices grounded in evidence

1. **Implemented in v0.1:** opt-in check-in per account, one account at a time, reading `/user/checkin` before the only permitted POST; dashboard summary refresh for balance/quota/cost/spin/box state.
2. **Read-only usage digest:** a later independent option grounded in `/usage`, `/usage/stats`, CSV/export UI. Requires explicit date range/key selection; exclude IPs and API-key values from summaries.
3. **Expiry/channel alerts:** later option grounded in subscription expiry fields and `/monitor` state. Only useful after a signed-in account proves active subscriptions/channels.

No live point claim, lottery draw, box opening, redemption, billing, or second real account was executed during this implementation.
