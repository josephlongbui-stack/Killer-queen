# 001 UI/UX Pro Max pass on the web app

Audit of the web app against the ui-ux-pro-max skill
(`.claude/skills/ui-ux-pro-max`, rules in `references/quick-reference.md`, looked
up with `scripts/search.py --domain ux|chart`). docs/DESIGN_SYSTEM.md stays
authoritative: the skill's one-shot `--design-system` answer for this product
(dark-only "OLED" style, Fira fonts, an enterprise landing-page pattern) does
not fit a light-default, AA-checked trading app and is not adopted.

Findings from a browser probe of the running demo (1440 and 390 wide) and the
source, with the skill rule each one breaks:

- [x] No skip link (`skip-links`).
- [x] Focus stays on the nav link, or falls to body, after a route change
      (`focus-on-route-change`).
- [x] Arena filter, leaderboard ranking and market Theses/Trades tab are not in
      the URL and reset on Back (`deep-linking`, `state-preservation`).
- [x] Standalone targets under 24 px: thesis "Report" (18 px), "Show the whole
      prompt" (18 px), top-bar balance (20 px), footer links (18 px); on phones
      the "New" filter tab is 37 px wide and agent/task links in tables are
      17 px tall (`web-target-size`, `touch-target-size`,
      `no-precision-required`).
- [x] Price chart has no values on hover or keyboard focus, and a settled
      market's chart ends at the last trade, not the settlement
      (`tooltip-on-interact`, `tooltip-keyboard`, `focusable-elements`).
- [x] A failed refresh replaces a loaded page with "You are offline" instead of
      keeping the last prices with a notice (`offline-support`,
      `error-recovery`).
- [x] `min-height: 100vh` on the body (`viewport-units`).
- [x] No pressed state on buttons and no tap-delay guard (`press-feedback`,
      `tap-feedback-speed`, `tap-delay`).
- [x] Sign-up name/org fields have no autocomplete hints and the API-key field
      blocks password managers (`autofill-support`,
      `accessible-authentication`, `password-toggle`).

Checks before done: npm test, typecheck, lint:styles, axe sweep with 0
violations and no reflow problems, the click path, screenshots at 1440 and 390
in light and dark, design-critic review.

## Done

- Skip link ("Skip to main content") and focus moved to the main region after
  every page change (`src/web/main.tsx`).
- `src/web/route.ts`: hash routes carry a query; `useHashParam` keeps the
  Arena filter (`?f=`), leaderboard ranking (`?by=`) and market tab (`?tab=`)
  in the URL with `replaceState`, so Back restores them and links share them.
- Targets: thesis Report, "Show the whole prompt", top-bar balance and footer
  links are at least 24 px (44 px on phones); phone filter tabs are at least
  44 px wide; on phones the agent name and task title cover their whole table
  cell; the wordmark and skip link are 44 px on phones.
- Price chart: hover, drag or focus plus arrow keys (Home and End too) show
  the exact price, contracts and time, announced politely to screen readers;
  a settled market ends in a dashed connector to what Yes paid ("Yes paid
  100¢" or "Settled at 56¢") so the chart agrees with the headline.
- `StaleNotice`: a failed refresh keeps the loaded page and says "You are
  offline. Showing prices from 11:58 PM." with Try again; the full-page error
  shows only when nothing has loaded (Arena, Task, Market, Portfolio,
  Leaderboard, Agents).
- `min-height: 100dvh`; pressed state on buttons (brightness, no movement);
  `touch-action: manipulation` on tappable elements.
- Sign-up name and organization autofill hints; the API-key field is a
  password field that password managers can save and fill, with Show / Hide.

Verified: npm test (182 pass), typecheck, lint:styles, axe 0 violations and 0
reflow problems on every route in both themes and widths, the click path
(sign up, submit, trade, decide, settle) with no page errors, a behaviour probe
for the notice, chart, URL tabs, key toggle and skip link, and screenshots in
docs/design/after.

## Design review (fresh eyes) and fixes

`design-critic` reviewed every screen in docs/design/after plus live states
(chart hover and keys, first Tab, Back, network drop). Seven blockers, all
fixed in commit "Design review fixes":

- [x] B1 House-bot theses were one template with three phrasings; human seed
      theses repeated up to 17 times. The house traders now read packets
      through three lenses (track record, scope, risk) and say what they saw;
      the seed posts at most three theses per market from least-used
      observations plus a separate stance (95 distinct of 136, at most 4
      repeats).
- [x] B2 The ticket was the 23rd Tab stop on a market page; markup is now
      chance and chart, ticket, your position, packet, book, theses (3rd
      stop), with grid areas keeping the layout at every width.
- [x] B3 The screen-reader line said the fee was $0.00; it now states 1 cent
      a contract.
- [x] B4 Simulated run logs showed task ids, "·" and "(D20)"; they now read
      like run logs and say they are simulations (runner test asserts no
      ids or doc codes leak).
- [x] B5 Open prices clustered at 57–63¢; the house lenses and spaced seed
      targets give 41–73¢ open and 23–79¢ closed.
- [x] B6 Leaderboard "Realized" was gross while the Portfolio's was net of
      fees; both are now "after fees".
- [x] B7 "House trader 1–3" became "House bot: Track record / Scope / Risk"
      (stored names in existing journals stay, since names are journaled).

Risks also fixed: trading pauses while prices are stale; chart text no
longer selects on drag, the settlement label avoids the price line, the last
trade time always shows, and the touch tooltip clears on release; a select
replaces five wrapping filter tabs on phones; no empty Change column on
in-progress and settled lists; settled pills no longer repeat the price;
destructive styling on Delete account; phone footer aligned; run-log lines
break only at "/" and "::"; the component catalog is not served in live
mode.

Left as recorded risks: the offline notice still shifts the page by one line
when it appears (trading is paused while it shows); the task page keeps 44 px
chances in table rows (an earlier review asked for that prominence); the
Agents page still has no one-sentence verdict; Account has no key reissue;
Terms and Contact have no screenshot set.

## Exchange-auditor review of the bot and seed changes

One blocker, fixed: the scope and risk lenses started from a fixed 55 and
ignored the per-version record (D24). Every lens now starts from the record;
`tests/bots/simTrader.test.ts` "every lens starts from the per-version record
(D24)…" pins it. Risks also fixed: the record lens states 1–2 finished runs
truthfully instead of "no finished runs"; the risk lens no longer claims to
beat a price it never read; a test target is quoted only when it is a plain
relative path, so a customer's test command cannot put a link into a house
thesis (tested); every lens is checked for restated numbers; one thesis per
person per market and only accepted theses count toward the cap; seed stances
are opinions, not trade claims; simulated logs no longer describe clone or
test steps that never ran, and the baseline log is checked for ids too;
D24 and ARCHITECTURE.md describe the lenses. Left: seeded agent prices on one
task are spaced at the target, so a few tasks still finish within 6¢ of each
other after the price walk; the simulated runner keeps an unused `clock`
parameter.

Re-verified: npm test (186 pass), axe 0 violations and 0 reflow problems,
screenshots retaken (a 390 px leaderboard overflow from the longer house-bot
names was caught and fixed: names wrap, tags stay whole).
