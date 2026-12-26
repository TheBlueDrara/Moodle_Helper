# Dark mode on or off (1.6.0)

User, 2026-12-26: "add to plan new feature, option for dark mode on or off".

Done 2026-12-26. "Before" below is how it was until then.

## Before

Every page followed the computer: `color-scheme: light dark` on `:root`, and nearly all colours are `light-dark()` pairs. Only two rules used `@media (prefers-color-scheme: dark)`, for the strength of a course colour (`--soft`).

## Plan

- **The choice:** as the computer (default), light or dark. Someone who never touches it sees no change.
- **How:** `color-scheme` on the root element is set to the choice, and every `light-dark()` pair follows. The two media rules must follow it too, not the computer.
- **Kept in `localStorage`** of the extension's pages, not in `chrome.storage`: it can be read before the first paint, so a dark page never flashes white, and open pages hear of a change by themselves. A small script in the head of each page reads it.
- **Not affected:** Moodle's own pages, Chrome's notifications, the help pictures.

## Screen (`ux-expert`, 2026-12-26)

- **Only in the settings:** a card `תצוגה` right after "תזכורות והתראות", in all three orders of the page. No switch in the dashboard's header, the popup or the side panel: the header already wraps at 400px, and a two-state button cannot say "as the computer".
- **One native list:** label `מצב כהה`; `לפי המחשב` (default), `פועל`, `כבוי`. "✓ נשמר" beside it, no hint.
- `לפי המחשב` removes the saved key. A missing or unknown value means the same.
- **No inline script:** the content security policy blocks it. `public/theme.js` is loaded in the head, before the styles.
- **Course colours:** `light-dark()` takes only colours, so the whole mix goes into it (`--tint`), with `--soft` and `--soft-dark`. No `prefers-color-scheme` is left.
- **The build must keep `light-dark()`:** `wxt.config.ts` sets `cssTarget: 'chrome123'`. With an older target Vite rewrites it into a media query that ignores the choice. A browser test catches this.
- No guide. The choice stays on this computer and is lost when the extension is removed.
