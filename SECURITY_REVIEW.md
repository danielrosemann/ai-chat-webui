# Security Review Findings

Status checked 2026-12-17: all four findings below are resolved in the
current code. Kept as a record of what was checked, not as an open list.

## 1) Stored/Reflected XSS via unsanitized `innerHTML` (Critical) — resolved
- Model and user text goes through `formatContent()` in `utils.js`, which
  HTML-escapes everything first and only then applies its own Markdown
  transforms (headers, bold, lists, code blocks). Code-block language labels
  are sanitized to `[a-zA-Z0-9_-]`.
- Covered by `tests/format-content.test.js` (`npm test`), including raw
  `<img onerror>` / `<script>` payloads and escaped header text.
- Note: the previous implementation replaced `###` headers *before*
  escaping, so the generated `<h3>` was itself escaped and headers rendered
  as literal text. Fixed by escaping first, transforming after.

## 2) Information leakage in API error responses (Medium) — resolved
- `server.js` returns fixed error strings to clients; exception details go
  to the server log only. No `details: error.message` remains.

## 3) Overly permissive CORS policy (Medium) — resolved
- Exact-match origin allowlist (`ALLOWED_ORIGIN`, `SITE_URL`,
  `APP_PUBLIC_URL`); unknown origins get no `Access-Control-Allow-Origin`
  header. Never `*`.

## 4) License/compliance mismatch (High compliance risk) — resolved
- `package.json` and README both declare MIT (since 24.10.2026; older
  states were GPLv3, as the README notes).

## Prompt policing — removed
The README states there is deliberately no prompt policing ("dein Modell,
deine Entscheidung"), but `bootstrap.js` still blocked outgoing messages
matching profanity/adult/drug word lists and any URL, email address or
phone number. That filter (`checkSpam` / `SPAM_PATTERNS`) is removed; a
private, self-hosted chat does not censor its owner.
