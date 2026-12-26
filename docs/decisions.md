# Decisions

Each entry says what was chosen, why, and what it costs. Add new decisions at
the end of the relevant section.

## Structure

### One repository for all packages

- **Why:** a change to a role or a response shape updates the API and the web
  app in one commit, and TypeScript flags whichever side falls behind.
- **Cost:** packages must build in the right order. Turborepo handles that.

### The browser talks only to Next.js, never to the API

- **Why:** the session cookie stays on one origin, and the API does not need
  to be reachable from browsers.
- **Cost:** one extra network hop per request, and every change to data goes
  through a server action.

### Permissions are defined once and enforced in the API

- **Why:** [roles.ts](../packages/types/src/roles.ts) maps each capability to
  a minimum role. The API enforces it on every request. The web app reads the
  same table only to hide controls a person cannot use.
- **Cost:** none significant. The rule to remember is that hiding a button is
  never the protection.

### TanStack Query manages data in the browser, through Next.js only

- **Why:** phase 2 needs a browser cache: entry lists that filter and page,
  autosave, upload progress. TanStack Query adds caching, retries and
  pending and error states without breaking the rule above. Mutations call
  server actions from `useMutation`. Reads go to route handlers under
  `apps/web/src/app/api`, which call `api()` on the server, because server
  actions are POST-only and run one at a time. Every screen uses it. Sign-in
  writes the session into the cache and signing out clears it. The overview
  and Team screens share one cache entry for members and one for invitations:
  the server fetches them for the first render and hands them over with
  `HydrationBoundary`, and each team mutation invalidates them.
- **Cost:** a server action called from a mutation returns its error as data
  (`ActionResult`), because Next.js hides thrown messages in production, and
  cannot `redirect()`, so the client navigates instead. Forms driven by a
  mutation need JavaScript to submit. Every read the browser makes needs its
  own route handler. Session guards (`requireSession`, `requireWorkspace`)
  and the invitation preview stay in server components, because they
  redirect or 404 before anything renders.

## Security

### Sessions are database rows, not JWTs

- **Why:** signing out or removing a member takes effect immediately, because
  the row is deleted.
- **Cost:** one database lookup per request.

### Session and invitation tokens are stored hashed

- **Why:** a leaked database does not hand out working logins or invite links.
- **Cost:** a token cannot be shown again after it is created. This is why an
  invitation link is displayed once and "New link" replaces the old one.

### Passwords use scrypt from Node's standard library

- **Why:** a sound algorithm with no native dependency to break installs.
- **Cost:** tuning parameters are Node's defaults rather than hand-picked.

### Non-members get a 404, not a 403

- **Why:** a 403 would confirm that a workspace with that name exists.
- **Cost:** a person who mistypes a URL and a person without access see the
  same message.

### Invitations are tied to an email address

- **Why:** someone who obtains the link cannot join unless they are signed in
  with the invited address.
- **Cost:** the invited person must use that exact address.

### Unverified accounts can use the app but not accept invitations

- **Why:** an invitation is accepted by whoever is signed in with the invited
  address. Without verification, anyone could sign up with that address
  before its owner and join the workspace. Requiring verification only there
  closes that hole without making every new account wait for an email before
  seeing the product. Opening a password reset link also counts, since it
  proves the same thing.
- **Cost:** an unverified account can still create its own workspaces and
  invite others. Accounts created before verification existed were marked
  verified by the migration, without proof. Confirming takes a click on the
  page rather than happening when the link opens, so mail scanners that
  follow links do not use them up.

### Password reset is ours, not Supabase Auth's

- **Why:** Supabase's reset flow only works for users stored in its
  `auth.users`, and ours are in `User` with scrypt hashes Supabase cannot
  import. A reset link reuses the hashed-token pattern from sessions and
  invitations: it works for 1 hour, once, and only the newest one works.
  Resetting signs out every session, so a stolen session ends with the
  password change.
- **Cost:** we maintain the flow ourselves. The forgot-password endpoint
  answers 204 whether or not the account exists, but sign-up still reveals
  that an email is registered, so this hides less than it seems. Repeat
  requests within a minute send nothing; there is no other rate limit yet.
  Moving to a managed auth provider is a separate decision, worth revisiting
  if MFA or SSO is needed.

### Google sign-in goes through Supabase Auth, but sessions stay ours

- **Why:** Supabase already hosts the database, and its Auth runs the Google
  OAuth exchange (PKCE, the Google client, redirect allowlists) without a
  second provider. It is used for that one step only. The web app's callback
  sends Supabase's access token to `POST /auth/google`, which checks its
  signature, issuer, audience and expiry, finds or creates the `User`, and
  starts an ordinary `ff_session`. The Supabase session is then signed out, so
  `AuthGuard`, `WorkspaceGuard` and everything after them are unchanged.
  Whether Google verified the email is read from Supabase's identity record,
  not the token's `user_metadata`, which the token's holder can edit. Accounts
  are linked by Google's own `sub` in `AuthIdentity`, not the Supabase user id,
  so they survive a move to another Supabase project.
- **Linking:** a Google sign-in whose email matches an existing account joins
  it only if Google verified the address; otherwise it is refused with a 409.
  If the existing account had never verified its email, its password, sessions
  and pending links are removed when Google links, because whoever set that
  password never proved they own the address.
- **Cost:** one login method now depends on Supabase Auth being up, and on
  each environment's Google provider and redirect URLs being set up by hand.
  Each Google sign-in makes one call to Supabase from the API. A person whose
  unverified password account is claimed by Google loses that password and
  can set a new one by resetting it. A Google-only account can add a password
  the same way.

### Email goes through Resend's HTTP API, not Supabase

- **Why:** Supabase Auth only emails its own auth users and caps its built-in
  sender, so it cannot send our invitations. Resend's HTTP API needs no SDK or
  SMTP connection, and the same account can later serve as Supabase's SMTP
  provider. Without a key, mail is logged, so development and tests need no
  account.
- **Cost:** one more service and secret per environment. A failed delivery
  does not fail the action that triggered it: invitations still show the link
  and say whether the email went out.

### A workspace always has at least one Owner

- **Why:** otherwise a workspace could be left with nobody able to manage it.
  Only an Owner can change another Owner.
- **Cost:** the last Owner must promote someone else before leaving.

### Supabase tables keep Row Level Security on, with no policies

- **Why:** Supabase serves every table in `public` through its REST API to
  anyone holding the public anon key. With RLS on and no policies, the `anon`
  and `authenticated` roles read and write nothing, so `User`, `Session` and
  the rest stay private. Our API is unaffected: Prisma connects as `postgres`,
  the table owner, which RLS does not restrict. For the same reason, EXECUTE
  on Supabase's `public.rls_auto_enable()` event trigger function is revoked
  from `public`, `anon` and `authenticated`, so the REST API cannot call it.
- **Cost:** this is per-project setup in the Supabase SQL Editor, not a Prisma
  migration, because local Docker and CI have no `rls_auto_enable()`. A new
  Supabase project needs the `revoke` again, and every new table needs RLS
  on: Supabase's event trigger enables it, but check the Security Advisor
  after each deploy that adds a table. Nothing in the app can use Supabase's
  REST API or client libraries for data until policies are written.

## Data

### Schema changes are committed migration files

- **Why:** every environment applies the same steps in the same order.
- **Cost:** each schema change needs a migration, created with
  `npm run db:migrate -w @flowforge/api`.

### End-to-end tests use their own database

- **Why:** the tests wipe tables before each case. They run against
  `flowforge_test`, never the development database.
- **Cost:** migrations are applied to two databases locally.

### Deploys apply migrations during the build

- **Why:** the `api` build in [vercel.json](../vercel.json) runs
  `prisma migrate deploy` for production and preview deploys, so no one has
  to remember to. A failed migration fails the build, and Vercel keeps the
  previous deployment live. Previews use a separate Supabase staging project,
  set through Preview-scoped `POSTGRES_URL` and `POSTGRES_URL_NON_POOLING` in
  Vercel, so a pull request's migrations reach staging, never production.
- **Cost:** the old deployment serves traffic against the new schema until
  the build finishes, so each migration must work with the code before it.
  Removing or renaming a column takes two deploys. All previews share one
  staging database, so a migration from an abandoned pull request stays
  there; reset staging when it drifts from `main`. If the Preview variables
  ever point at production again, pull requests migrate production.

### A content type's fields are one JSON schema, checked by shared code

- **What:** a content type stores `{ version, titleField, fields }` as JSON.
  `fields` is an ordered list; each field has a `type` (short text, long
  text, rich text, slug, number, money, date, yes or no, select,
  multi-select, media, reference, SEO), an `apiId`, a label, `required`,
  optional help text, and only the options its type allows. Entry values
  are a JSON object keyed by `apiId`. The types and both checks,
  `validateContentTypeSchema` and `validateEntryValues`, live in
  [content-schema.ts](../packages/types/src/content-schema.ts), so the API
  enforces exactly what the generated editor checks while typing. The
  package stays free of dependencies: the checks are hand-written rather
  than zod, because class-validator cannot express a list of differently
  shaped fields and the web app should not need a second schema library.
- **Two kinds of problem:** a *shape* issue (a number where text belongs, a
  key for a field that does not exist) is refused even for a draft. A *rule*
  issue (empty required field, too long, a choice that was removed) still
  saves the draft and only blocks publishing, as the Entries API requires.
- **One identifier per field:** `apiId` is both the key in entry data and
  the name in the delivery API, and it cannot change once the type has
  entries, like the content type's own API ID. Labels change freely. Money
  is stored as an integer amount in minor units with its currency, so sums
  are exact and a later change of the field's currency flags old values
  instead of silently relabelling them. Rich text is Tiptap's JSON, never
  HTML. Media and references store IDs; the API checks that they exist.
- **Cost:** renaming an `apiId` after entries exist needs a data migration
  we have not built. A type change on a model with entries (the migration
  check in Field management) has to be written per pair of types. The
  `version` key leaves room for a later format, which would need a
  converter. Rich-text nodes are checked for structure, not for which node
  types the editor supports, so the renderer must ignore unknown nodes.
  Localized fields are not part of the format yet.

### An entry keeps its draft and its published snapshot in one row

- **What:** the `Entry` table, built in phase 2 but already shaped for
  phase 4 publishing:

  | Column | Holds |
  | --- | --- |
  | `id`, `workspaceId`, `contentTypeId` | Identity. Deleting a content type that has entries is refused. |
  | `draft` | `jsonb`, never null (`{}` to start). The working copy, written by every autosave. |
  | `published` | `jsonb`, null until first published. The snapshot the live site and delivery API read. |
  | `status` | `DRAFT`, `CHANGED` (published, then edited), `PUBLISHED` or `ARCHIVED`. |
  | `revision` | Integer, raised by one on every draft save. |
  | `title`, `slug` | Copied from the draft on save, for lists, search, sorting and slug uniqueness. |
  | `createdById`, `updatedById`, `publishedById` | Users. The creator is the owner that Authors are limited to. |
  | `createdAt`, `updatedAt`, `publishedAt`, `archivedAt` | `updatedAt` is when the draft last changed. |

  Phase 2 writes only `draft`. Publishing (phase 4) copies `draft` into
  `published` in the same update that sets `status`, so the live copy is
  never half-written. Which status follows which action is defined once in
  [entry-status.ts](../packages/types/src/entry-status.ts):
  editing a published entry makes it `CHANGED`, unpublishing clears
  `published`, and archiving clears it too, so restoring gives a draft and
  nothing reappears on the live site by surprise. The live site reads
  entries whose status is `PUBLISHED` or `CHANGED`.
- **Why one row, not a row per state:** an entry keeps one ID whether it is
  draft or live, so references, pages and links point at one thing, and
  "used in N places" counts one row. Publishing is one atomic update. The
  content list filters on an indexed `status` column instead of comparing
  JSON. The status is stored rather than worked out from the two columns
  for the same reason, and only the API's entry service writes it.
- **Autosave conflicts:** a save sends the `revision` it started from; if
  someone else saved since, the API answers 409 instead of overwriting their
  work. This is what lets autosave failure handling (FLO-31) say "Not
  saved" honestly.
- **Phase 4 adds tables, not columns:** history and rollback go in an
  append-only `EntryVersion` table (a copy of each published snapshot), and
  releases get their own tables. `EntryReference` rows record whether they
  come from the draft or the published snapshot; phase 2 writes only draft
  references, and both count when blocking a delete.
- **Cost:** every row carries two copies of the content once published, and
  `title` and `slug` duplicate the draft, so the API must update them in the
  same write. A published snapshot was valid for the schema at the time;
  after fields change, the renderer must ignore keys it does not know and
  treat missing ones as empty. Saving a published entry marks it `CHANGED`
  even if the edit is undone, because comparing JSON on every autosave is
  not worth it. The slug is unique among drafts in a workspace, so a
  published entry's old slug is free for reuse until phase 4 decides on
  redirects. Scheduled publishing and localized entries are not covered.

### The database enforces the content model's own rules

- **What:** the phase 2 migration adds `ContentType`, `Entry`,
  `EntryReference` and `MediaAsset`
  ([schema.prisma](../apps/api/prisma/schema.prisma)). Beyond what the
  services check, Postgres itself refuses four things: deleting a content
  type that has entries, deleting an entry another entry still references,
  a `status` that disagrees with `published` (a check constraint: only
  `PUBLISHED` and `CHANGED` keep a snapshot), and two entries with the same
  slug in a workspace. Deleting a workspace still removes all of it, because
  the two blocking keys are `NO ACTION`, which Postgres checks at the end of
  the statement, rather than `RESTRICT`, which would stop the cascade.
- **Why:** a "used in N places" count or a live-site read that trusts a
  broken row is worse than a refused write. The services still check first,
  so a person sees a clear message instead of a database error.
- **References:** one row per link, keyed by source entry, `DRAFT` or
  `PUBLISHED`, field and target. Saving an entry rewrites its own rows, and
  "used in N places" is a count on the indexed target column.
- **Media:** `MediaAsset` names its file by `storageKey` only, so choosing
  the store (FLO-5) needs no schema change. `kind` uses the lower-case
  values of `MEDIA_KINDS` so a stored kind is the shared type.
- **RLS:** the migration turns Row Level Security on for the four tables
  itself, like `PasswordReset`, instead of relying only on Supabase's
  event trigger.
- **Cost:** the check constraint and RLS are hand-written SQL at the end of
  the migration; Prisma does not know about them, so changing them needs
  another hand-edited migration. Which media files an entry uses is not
  recorded yet: blocking the delete of a file in use (FLO-20) needs its own
  table, like `EntryReference`. Built-in content types exist as a flag, but
  nothing creates them yet.

### A content type's API ID changes only when asked, and is never renumbered

- **What:** the Content types API
  ([content-types](../apps/api/src/content-types)) generates the API ID
  from the name with `toApiId()` on create, unless one is sent. After that,
  renaming leaves it alone; it changes only when a request sends a new one,
  and only while the type has no entries. A clash is refused with a 409
  instead of becoming `article2`, as workspace slugs do. Routes address a
  type by its `id`, which never changes. The format check is `isApiId()`
  in packages/types, shared with field API IDs.
- **Why:** the API ID is what developers write in code and delivery API
  calls. Changing it silently when someone fixes a typo in the name, or
  numbering it, would hand them an identifier they did not choose.
- **Cost:** an admin who renames "Article" to "Story" keeps the API ID
  `article` unless they change it too, so the screen must show both. A
  built-in type is only a flag for now: nothing creates one yet, but the
  API refuses to delete it.

## Interface

### Colours are CSS variables first

- **Why:** [tokens.css](../packages/ui/src/tokens.css) defines each value
  once, and [tailwind.css](../packages/ui/src/tailwind.css) maps them to class
  names. A later theme changes values without renaming anything.
- **Cost:** adding a colour means editing two files.

### Interface type is Schibsted Grotesk; content is Newsreader

- **Why:** Geist is the face every new Next.js app starts with, so it made
  Flowforge look like a template. Schibsted Grotesk was drawn for a news
  publisher, which suits a publishing tool. Setting published content in
  Newsreader makes content and chrome easy to tell apart.
- **Cost:** a departure from the design package, which specifies Geist. The
  boards stay as they are; [design.md](design.md) records the difference.

### The lifecycle dot is the one signature element

- **Why:** a distinctive interface needs one memorable thing, and the
  draft-to-published lifecycle is what Flowforge is about. The dot comes from
  the logo, so the mark and the brand say the same thing.
- **Cost:** every status everywhere must go through `StatusMark`, including in
  the mobile app.

### Surfaces are frosted glass over an ambient ground

- **Why:** the owner chose a translucent look for the web app and the admin
  screens. Glass reads well only when the app controls what is behind it, so
  every page draws a calm gradient ground and the glass sits on that, never
  on photos or customer content. That keeps text contrast measurable.
- **Cost:** contrast must be checked against the blended glass colour in both
  themes, `backdrop-filter` costs some GPU time on low-end phones, and the
  fallbacks in `glass.css` (no blur support, reduced transparency, more
  contrast) must stay. A popular Dribbble style, so the identity relies on
  the type, the lifecycle dot and the ink proof panel to stay our own.

### Light, dark and system themes from one set of tokens

- **Why:** people expect their device setting to be followed, and an admin
  tool is used for long sessions. Semantic token names meant dark mode was a
  second set of values, not a rewrite.
- **Cost:** every new colour token needs a dark value checked for contrast,
  and the dark block in `tokens.css` appears twice (media query and
  attribute), which must stay identical. The choice lives in `localStorage`,
  so it does not follow the person to another device.

### A highlight colour for numbers, separate from the action colour

- **Why:** counts and trends need to catch the eye without looking clickable.
  Cobalt stays the only action colour.
- **Cost:** a second accent invites overuse. It is limited to small pills and
  chips.

### Complex components come from shadcn, restyled

- **Why:** menus, popovers, comboboxes and date pickers are hard to make
  accessible. shadcn copies Radix-based source we own, and its theming uses
  CSS variables like ours, so its names are aliases of our tokens.
- **Cost:** each copied component must be restyled before use, and
  `tailwind-merge` must be told every custom type size, or it drops classes.
  Token names must not collide with shadcn's colour names (`text-input` was
  renamed `text-control` for this reason).
- **Not done:** rebuilding simple components (buttons, fields, badges) on
  shadcn, since ours already follow the tokens. Replacing `ConfirmDialog` and
  `Toast` with shadcn's Dialog and Sonner, since ours are tested; revisit if
  nested dialogs or stacked toasts are needed.

### The UI package ships TypeScript source

- **Why:** no build step for the UI package. Next.js compiles it, via
  `transpilePackages` in [next.config.ts](../apps/web/next.config.ts).
- **Cost:** only tools that compile TypeScript can consume it.

### The public site lives in the web app, and / splits on the session cookie

- **Why:** the public pages (home, pricing, about, contact) sit in a
  `(marketing)` route group in `apps/web`, so they reuse the fonts, tokens,
  glass, theme script and components without a second app. `src/proxy.ts`
  sends a request for `/` that carries `ff_session` to `/start`, which checks
  the session and takes the person into the app. Without the cookie, `/` is
  a static page. `/start` deletes a cookie the API no longer accepts, so a
  lapsed visitor sees the home page instead of being stuck on sign-in.
- **Cost:** the public site deploys with the app, so a broken marketing page
  ships through the product's pipeline. A stale cookie costs one extra
  redirect.

### The public hero shows the flow; the editor demo has its own section

- **Why:** a first-time visitor should see the idea at a glance, then try
  it. The hero is a large headline beside a sketch of a website and a phone,
  joined to a Flowforge hub by lanes of flowing content (`FlowField`), over
  irregular shapes. Draft rings leave the hub and arrive as published dots,
  and the pointer publishes rings it passes. The live editor demo sits
  lower on the page, editor on top and previews side by side below, with no
  ambient motion to distract while typing. The canvas is hand-written, with
  no particle library.
- **Cost:** the hero is the one place where motion runs without a visitor's
  action and where decorative shapes and dialog shadows appear outside
  dialogs. It is limited to the public hero, stops off screen and under
  reduced motion. The canvas is invisible to axe, so its faintness is
  checked by eye.

### Rich text is edited with Tiptap

- **Why:** `RichTextEditor` in `packages/ui` wraps Tiptap (ProseMirror),
  restyled to our tokens, with an ARIA toolbar. Phase 2's generated editor
  needs a rich-text field too. `RichTextView` renders the same JSON as React
  elements, never raw HTML, so content cannot inject markup. Inside the
  editor, a document's headings render two levels down, so editable content
  never adds a second `h1` to the page.
- **Cost:** four Tiptap packages. The editor mounts only in the browser (it
  creates random IDs while rendering, which the prerender rejects); the
  server shows the same content read-only in the same frame.

### Buttons are bold pills

- **Why:** the old 8 px, medium-weight buttons read as timid next to the
  bolder public site. Every button is now fully rounded and semibold, from
  `Button` or `buttonClasses()`. Secondary buttons are solid `contrast` (ink
  on light, near-white on dark) instead of an outline.
- **Cost:** it changes every screen. A solid near-white button behind a dark
  drawer lightened the drawer enough to take muted text below 4.5:1, so dark
  `glass-strong` went from 90% to 96% opaque and dark `text-muted` from
  `#8E99AD` to `#9AA5B8`.

### The home page's motion is hand-written, not Framer Motion

- **Why:** the brief for the redesign (FLO-56) suggested Framer Motion "if
  the project supports it", and it did not. The motion the page needs is
  small: a header that widens on scroll (an IntersectionObserver sentinel and
  a class change), three reveals on first sight, lines that draw in
  (`stroke-dashoffset`) and a dot that travels a path (`offset-path`). CSS
  and a few observers do all of it, in the same style as `FlowField` and
  `Tilt`.
- **Cost:** no spring physics. Easing is `--ff-ease-out`. If a later screen
  needs gestures or layout animation, revisit this.

### A section can force the dark theme

- **Why:** the home page's dashboard showcase is meant to be a contrasting
  graphite band in both themes. The dark token block now also matches any
  element with `data-theme="dark"`, not only `:root`. Tailwind's tokens are
  `@theme inline`, so classes inside such an element pick up the dark values.
- **Cost:** anything inside that element must be checked in both page
  themes, and nothing may rely on `:root` alone for the theme. The `dark:`
  variant already matched nested `data-theme="dark"`.

### The editor demo became the playground

- **Why:** FLO-56 asked for the demo to show structured content, not only
  rich text. The playground edits an entry's fields (name, announcement,
  headline, description, an image and a list of items) for a café, a
  restaurant or a shop. The rich-text editor stays as the entry's "Page
  text".
- **Cost:** more state, kept in one reducer. It is still local: nothing is
  saved or sent, and the page says so.

## Inherited from the generators

These came from the project scaffolds rather than from a decision. They are
kept so the frameworks' documentation matches the code.

| Default | Where | Effect |
| --- | --- | --- |
| Cache components | Next.js | Pages are prerendered where possible. Data fetched per request must sit inside a loading boundary. |
| ES modules | NestJS | Relative imports in the API end in `.js`. |
| Vitest and oxlint | NestJS | Test runner and linter for the API. |
| npm instead of pnpm | This machine | pnpm was not installed when the repository was created. |
