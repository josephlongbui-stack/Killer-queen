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
