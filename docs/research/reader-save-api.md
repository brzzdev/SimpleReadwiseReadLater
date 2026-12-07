# Reader save API behaviour for a URL-only Later save

Research for [#3](https://github.com/brzzdev/SimpleReadwiseReadLater/issues/3), checked on 7 December 2026.

No Readwise token was available, so every claim below comes either from Readwise's own documentation or from an unauthenticated request (no token, or a deliberately invalid one). Where the docs are silent and an unauthenticated request can't settle it, the claim is marked **Needs a live check**.

## Sources

- **[Reader API]**: <https://readwise.io/reader_api>, the Reader (v3) API reference.
- **[Readwise API]**: <https://readwise.io/api_deets>, the original Readwise (v2) API reference, which owns the token check and the general rate-limit text.
- **[Parsing FAQ]**: <https://docs.readwise.io/reader/docs/faqs/parsing>, Readwise's Reader help centre.
- **[Library configuration]**: <https://docs.readwise.io/reader/guides/workflows/library-configuration>.
- **[Probe]**: unauthenticated `curl -i` requests made on 7 December 2026, transcribed below.
- Browser behaviour: [Chrome network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests), [MDN `host_permissions`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions), and the [Fetch standard's CORS-safelisted response headers](https://fetch.spec.whatwg.org/#cors-safelisted-response-header-name).

## Save endpoint, auth header, and minimal body

- Endpoint: `POST https://readwise.io/api/v3/save/` [Reader API, "Document CREATE"]. Every documented URL keeps the trailing slash; use it.
- Auth: header `Authorization: Token <token>`, where the token comes from <https://readwise.io/access_token> [Reader API, "Authentication"].
- Body: JSON with `Content-Type: application/json`. Only `url` is required (unless `parent_id` is set, which is for highlights) [Reader API, parameter table].
- `location`: one of `new`, `later`, `archive`, or `feed`; the default is `new`. "If you try to use a location the user doesn't have enabled in their settings, this value will be set to their default location" [Reader API]. All three Library configurations (Triage, Shortlist, and Classic) include a Later location [Library configuration], so `later` should never hit that fallback.
- `saved_using`: a free string, "This value represents the source of the document" [Reader API]. The docs don't say where Reader shows it or constrain its format.
- Without `html`, Reader "will try to scrape the URL you provided to fetch html from the open web" [Reader API, `html` row]. A URL-only save is therefore a server-side fetch: Reader sees the public page, not what the user's browser rendered.

Minimal request:

```http
POST /api/v3/save/ HTTP/1.1
Host: readwise.io
Authorization: Token <token>
Content-Type: application/json

{"url": "https://example.com/article", "location": "later", "saved_using": "<extension name>"}
```

## New document versus a URL already in Reader

- Documented: "Status code: 201 or 200 if document already exist", with the body `{"id": "...", "url": "https://read.readwise.io/new/read/..."}` [Reader API, "Response"]. The docs show one body for both codes, so a 200 presumably carries the existing document's `id` and `url`. **Needs a live check** that the 200 body has the same shape.
- De-duplication is by exact URL: "Reader's current de-duping logic will catch any documents that are saved multiple times with the same URL. If you re-save a URL, the document will be moved to the top of your Library and will feature a green dot … to indicate that you've saved it more than once." URLs that differ only in tracking parameters (for example `?utm_source=`) create a second document [Parsing FAQ].
- Whether a re-save with `location: later` moves an existing document (say, one in Archive) to Later: **the docs are silent. Needs a live check.** "Moved to the top of your Library" [Parsing FAQ] describes ordering, not location. If a re-save doesn't move it, the fix is a follow-up `PATCH https://readwise.io/api/v3/update/<id>/` with `{"location": "later"}`, which the docs do support [Reader API, "Document UPDATE"], at the cost of a second request against the same 50/minute budget.

## Rate limits, 429, and Retry-After

- Save: "Rate limit: 50/minute per access token" [Reader API, "Document CREATE"].
- "When you exceed the limit, a 429 Too Many Requests response is returned — check the Retry-After header for the number of seconds to wait" [Reader API, "Rate Limiting"; same wording in Readwise API, "Rate Limiting"].
- The token check endpoint is a v2 endpoint. The v2 docs give a "default base rate [of] 240 requests per minute (per access token)", with only Highlight LIST and Book LIST lower [Readwise API]. The docs don't name `/api/v2/auth/` explicitly; that it falls under the 240 default is an inference.
- The 429 body: **the docs are silent. Needs a live check.**
- Reading `Retry-After` from an extension: see [CORS and host permissions](#cors-and-host-permissions). Without a host permission, the header is not readable cross-origin.

## Token validation

- "If you want to check that a token is valid, just make a GET request to `https://readwise.io/api/v2/auth/` with the above header. You should receive a 204 response." [Reader API and Readwise API, "Authentication"]. 204 means valid.
- Invalid or missing token, observed [Probe]:

```
GET /api/v2/auth/                                    (no Authorization header)
HTTP/2 401
content-type: application/json
www-authenticate: Token
{"detail":"Authentication credentials were not provided."}

GET /api/v2/auth/  Authorization: Token invalidtoken123
HTTP/2 401
www-authenticate: Token
{"detail":"Invalid token."}
```

## Error response shapes

- **401** (observed on both endpoints [Probe]): `application/json`, header `www-authenticate: Token`, body `{"detail": "<message>"}` with the two messages above. The save endpoint behaves the same as the auth endpoint: no header gives "Authentication credentials were not provided.", a bad token gives "Invalid token.". Authentication runs first: a malformed JSON body or a GET with a bad token still returns 401, not 400 or 405.
- **400**: the docs mention it for the save endpoint only for highlights ("If we can't find it you get a 400 and nothing is created") [Reader API, `content` row], and for Bulk Update ("request payload is incorrect"). The body shape for a bad document save, such as an invalid `url`: **the docs are silent. Needs a live check.**
- **5xx**: **the docs are silent. Needs a live check.** Responses come through Cloudflare to a gunicorn origin (`server: cloudflare`, `x-render-origin-server: gunicorn` [Probe]), so a 502, 503, or 504 may come back as a Cloudflare HTML page rather than JSON. The extension should not assume a JSON body on any 5xx.
- The `{"detail": …}` body, the `www-authenticate: Token` header, and the `Allow` header are what Django REST Framework produces, which suggests DRF conventions elsewhere (for example, field errors on 400). That is an inference from the headers, not documented, so the extension should key badge outcomes on status codes only and treat any body as optional tooltip text.

## PDFs and other non-HTML URLs

- `category` is optional and accepts `pdf`, `epub`, `video`, and others; "Default is guessed based on the URL, usually article" [Reader API, `category` row].
- With no `html`, Reader scrapes the URL [Reader API, `html` row].
- Whether a URL-only save of a PDF link produces a proper PDF document (rather than an empty or broken article): **the docs are silent. Needs a live check** with a direct `.pdf` URL and with a PDF served from an extensionless URL. The help centre documents PDFs only as uploaded files ("You can upload a variety of different file types to Reader, including PDFs, EPUBs …", <https://docs.readwise.io/reader/docs/faqs/adding-new-content>).
- Non-web URLs (`chrome://`, `about:`, `file://`, `moz-extension://`): the docs say `url` is "the document's unique URL" and even suggest made-up values such as `https://yourapp.com#document1` [Reader API, `url` row], which suggests the API does not reject unusual URLs, and Reader cannot fetch them anyway. The extension should refuse to save anything that isn't `http:` or `https:` before calling the API, rather than relying on a 400.

## CORS and host permissions

The docs say nothing about CORS. Observed [Probe], for `chrome-extension://…`, `moz-extension://…`, and `https://example.com` origins alike:

```
OPTIONS /api/v3/save/   (preflight: POST with authorization, content-type)
HTTP/2 200
access-control-allow-origin: <the request's Origin, reflected>
access-control-allow-credentials: true
access-control-allow-headers: accept, accept-encoding, authorization, content-type, … , X-Client
access-control-allow-methods: DELETE, GET, OPTIONS, PATCH, POST, PUT
access-control-max-age: 86400

POST /api/v3/save/   (Origin: chrome-extension://…)
HTTP/2 401
access-control-allow-origin: chrome-extension://…
access-control-allow-credentials: true
```

`GET /api/v2/auth/` preflights the same way. No response carried `Access-Control-Expose-Headers`.

What that means for the extension:

- Readwise reflects any origin, so a background `fetch` from an extension with **no host permission** passes CORS and can read the status code and JSON body. Chrome treats requests from an extension service worker as cross-origin "unless the extension has host permissions" [Chrome network requests]; Firefox host permissions lift "cross-origin restrictions" [MDN `host_permissions`]. Neither is needed for the call itself to succeed.
- `Retry-After` is not a CORS-safelisted response header [Fetch standard], and Readwise sends no `Access-Control-Expose-Headers`, so under plain CORS the extension sees a 429 but cannot read how long to wait. A host permission for `https://readwise.io/*` removes the cross-origin restriction and should make the header readable. **Needs a live check** in both browsers.
- In Firefox MV3, "most browsers treat `host_permissions` as optional" and users can revoke them [MDN `host_permissions`], so code that depends on the permission must survive without it.
- The reflected origin, combined with `access-control-allow-credentials: true`, means a request sent with `credentials: "include"` would carry the user's readwise.io session cookie. Send the save with `credentials: "omit"` so only the token decides which account receives the document.
- Only the preflight and 401 responses were observed. That 200, 201, 429, and 5xx responses also carry `access-control-allow-origin` **needs a live check**; a Cloudflare-generated 5xx or 429 may not.

## Facts the spec can pin badge outcomes to

| Outcome | Signal | Source |
| --- | --- | --- |
| Saved | 201 | Reader API |
| Already in Reader | 200 (location move unconfirmed) | Reader API; live check |
| Token missing or wrong | 401 | Probe |
| Too many saves | 429, `Retry-After` in seconds if readable | Reader API; live check |
| Bad request | 400 | Reader API (shape unconfirmed) |
| Readwise down | 5xx, body may not be JSON | Probe; live check |
| Offline or DNS failure | `fetch` rejects with no response | Fetch standard |
| Token valid (settings) | `GET /api/v2/auth/` → 204 | Reader API |

## Still to check live, with a token

1. The 200 body for a URL already in Reader, and whether `location: later` moves an archived or Inbox document to Later.
2. Whether a URL-only save of a PDF URL yields a usable PDF document.
3. The 400 body for an invalid save, and the 429 body.
4. Whether `access-control-allow-origin` appears on 200, 201, and 429 responses, and whether `Retry-After` is readable from the extension with and without a `https://readwise.io/*` host permission, in Chrome and Firefox.
5. Where `saved_using` shows up in Reader.
