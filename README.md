# Seed & Flask

The grow journal behind [seedandflask.com](https://seedandflask.com). Internally the project is still
`plantlab` (Java package, `PLANTLAB_*` settings, database name).

Tracks seed and plant experiments: plant groups (medium, stratification, seeds sown, hybrid
parents), a lab log of counts, conditions, notes and photos, and germination curves per group.

Three sections:

- **Grows** (`#`): every grow (an experiment, in the API and database) in one table with its germination rollup; click through
  to the detail page (`#e-<id>`). An experiment can be marked flasked, and a flasked one can be replated:
  the replate is a new experiment linked to it as its parent, and can be flasked and replated in turn.
- **Seeds** (`#seeds`): seed lots (packets, jars, your own harvests). A plant group can name the
  lot it sowed from, and for lots counted in seeds, stock on hand goes down by itself. The sowing
  history is a ledger (`seed_use`) keyed by group, so re-saving a group never double-counts, and it
  outlives deleted groups and experiments. Editing "on hand" is a recount.
- **Calendar** (`#calendar`): a day-by-day agenda of tasks you plan, dates from your grows (starts, ends,
  sowings, cuttings, stratification) and a reminder to log every running grow at least weekly. The
  menu shows how many items are due.
- **Inventory** (`#inventory`): plants kept by count, one line per species and variety, each with a dated
  history (from a grow, bought, sold, died, gave away, recount). A plant group's survivors move in with
  **Move to inventory**; one move per group, so moving again edits it instead of counting twice.
- **Plants** (`#plants`): plants tracked one by one: mother plants (kept for cuttings) and special plants,
  in a grow or not, with species, location and where they came from.

Spring Boot 4 (Java 25) + Postgres 17 + Flyway. The UI is a Vite + React +
TypeScript app in `web/`, built into the API's static files and served by it.

```
api/
  src/main/java/dev/plantlab/
    experiment/ group/ plant/ observation/ photo/ seed/   one package per resource
    events/      live sync over server-sent events
    config/      settings + basic auth / CSRF guard
  src/main/resources/
    db/migration/   Flyway migrations (the schema lives here and only here)
    static/         the built UI (generated, git-ignored)
  compose.yaml      dev database
web/                Vite + React + TypeScript UI
  src/lib/          API mapping, store (optimistic writes, live sync), selectors
  src/components/   pages
  src/dialogs/      forms
docker-compose.yml  production stack
```

## Run it locally

Needs Docker running, Java 25 and Node.js.

```bash
cd api
./mvnw spring-boot:run        # Windows: mvnw.cmd spring-boot:run
```

Spring Boot starts the Postgres in `api/compose.yaml` and points the datasource at it. Flyway migrates
on startup.

`spring-boot:run` also turns on the `dev` profile, and on an empty database that fills in test data
(`api/src/main/java/dev/plantlab/devseed/DevSeed.java`): seed lots, mother plants, grows in every state,
inventory and tasks, dated relative to the day it runs, for the dev account Alice, and a small lab for Bob.
Sign in as either from the sign-in screen (no OAuth keys needed in dev) to see that labs stay apart. It never
touches a lab with anything in it, and the packaged jar never runs it. To start over from fresh test data:

```bash
docker compose -f api/compose.yaml down -v   # wipes the dev database
```

The UI is a Vite + React + TypeScript app in `web/`. In a second terminal:

```bash
cd web
npm install
npm run dev                   # http://localhost:5173, forwards /api to the API on :8080
```

`npm run build` type-checks and writes the built UI into `api/src/main/resources/static/` (git-ignored),
so the API serves it on http://localhost:8080 too. The Docker image builds the UI itself.

## Changing the schema

1. Add `api/src/main/resources/db/migration/V<next>__what_changed.sql`, e.g. `V3__add_ph_to_observation.sql`:
   ```sql
   ALTER TABLE observation ADD COLUMN ph numeric(3, 1) CHECK (ph BETWEEN 0 AND 14);
   ```
2. Add the field to the record(s), the service SQL (`INSERT`, `ON CONFLICT ... SET`, row mapper), and the
   UI's `fromApi` / `toApi` mapping (`web/src/lib/api.ts`), its type (`web/src/lib/types.ts`) and its form.
3. Restart. Flyway applies it in dev, and in production on the next deploy.

Rules: never edit a migration that has run anywhere (Flyway checksums it and refuses to start);
fix forward with a new one. Add columns as nullable or with a default so old rows stay valid.

## Deploy (home server)

```bash
cp .env.example .env     # set POSTGRES_PASSWORD, a Google and/or GitHub OAuth client, PLANTLAB_OWNER_EMAIL
docker compose up -d --build
```

Redeploy after a change: `git pull && docker compose up -d --build api`. Migrations run on boot.

Everyone who signs in gets a private lab of their own; signing up is open. Data from before sign-in
existed belongs to whoever first signs in with `PLANTLAB_OWNER_EMAIL` (verified by the provider).
Accounts are never merged by email: Google and GitHub sign-ins with the same address are two labs.
Sign-in needs HTTPS outside localhost (the providers insist), so put it behind a TLS reverse proxy.

Because anyone can sign up, each user is limited: 1 GB of photos, 300 changes a minute and 200 photo
uploads an hour (see `.env.example`). The rate limits are kept in memory, per instance. Users can make
their lab public at `/u/<link name>` (read-only, without email or tasks), download all of it as JSON,
and delete their account, which deletes their whole lab at once. The privacy policy is at `/privacy`;
set `PLANTLAB_CONTACT_EMAIL` for its contact line, and give Google its URL when setting up sign-in.

Admins: signing in with the verified `PLANTLAB_OWNER_EMAIL` address makes that account an admin. To add or
remove one by hand: `UPDATE app_user SET admin = true|false WHERE email = '...'`, or from the admin page. It's
checked on every request. Admins can't suspend, delete or unmake themselves, so there's always one left. Every
admin action goes in `admin_log`, which keeps names after the account is deleted (the privacy page says so).

## Backup and restore

Everything, photos included, is in Postgres.

```bash
docker compose exec -T db pg_dump -U plantlab -Fc plantlab > plantlab-$(date +%F).dump
docker compose exec -T db pg_restore -U plantlab -d plantlab --clean < plantlab-2026-12-11.dump
```

## API

Everything under `/api/` but `/api/session` needs a signed-in user (session cookie) and answers 401
otherwise. All of it is that user's lab only: another lab's ids are 404, exactly like missing ones, and
references between labs are refused (by the database, too). Writes are idempotent upserts keyed by
client-generated UUIDs and need an `X-Client` header (CSRF guard). Errors are RFC 9457 problem JSON.

| Method | Path | |
|---|---|---|
| GET | `/api/experiments` | list, with `lastActivityAt` and a `summary` rollup (view `experiment_summary`) |
| PUT / DELETE | `/api/experiments/{id}` | `flasked`, `flaskedOn`; `parentId` makes it a replate of a flasked experiment. Delete cascades to everything below (its replates stay, parentless); `?keepPlants=true` moves its plants to the inventory first |
| POST | `/api/experiments/{id}/archive`, `/unarchive` | an archived grow keeps all its data, read-only: changes to it, its groups, plants and log entries get 409 |
| GET | `/api/experiments/{id}/groups` | |
| PUT / DELETE | `/api/groups/{id}` | `propagation`: `seed` (default) or `cutting`, with a `mother` plant (tracked or by name); `seedLotId` links the lot a seed group sowed from and records the sowing; `?keepPlants=true` on delete keeps its plants, groupless |
| GET | `/api/experiments/{id}/plants` | |
| GET | `/api/plants` | every plant, with experiment, group and seed-lot context |
| PUT / DELETE | `/api/plants/{id}` | `role`: `mother` or `special` (default); responses list the `cuttings` taken from it; `experimentId` optional; a plant with log entries can't leave its experiment |
| GET | `/api/seed-lots` | with `onHand`, `seedsUsed` and the sowing history (`uses`) |
| PUT / DELETE | `/api/seed-lots/{id}` | PUT takes `onHand` as counted now; delete drops its history |
| GET | `/api/experiments/{id}/observations` | log entries with counts and photo ids |
| PUT / DELETE | `/api/observations/{id}` | |
| POST | `/api/photos` | raw image body; JPEG, PNG, WebP or GIF, sniffed from the bytes |
| GET | `/api/photos/{id}` | |
| GET | `/api/events` | server-sent change events |
| GET | `/api/stock` | inventory lines with `count` and their `moves` |
| PUT / DELETE | `/api/stock/{id}` | a line: species, variety, location, notes |
| PUT / DELETE | `/api/stock-moves/{id}` | a change to a line: `kind` bought, sold, died, gave-away, recount (`amount` is the new total) or other |
| PUT / DELETE | `/api/groups/{id}/stock` | moves a group's plants into the line for a species and variety (made if missing) |
| GET | `/api/lineage/{type}/{id}` | family tree: provenance and descendants of a `lot`, `grp`, `plant`, `stock` line or `exp` |
| GET | `/api/calendar?today=&days=` | tasks, weekly log reminders for running grows, and grow, sowing and stratification dates; overdue first |
| PUT / DELETE | `/api/tasks/{id}` | a planned task: `title`, `dueOn`, optional `experimentId`, `notes`, `done` |
| GET | `/api/suggestions` | quick picks for free-text fields (common and scientific names, varieties, media, treatments, locations, …): kept list values first, then everything entered so far minus hidden ones, plus common → scientific name pairs |
| GET | `/api/lists` | the managed lists (media, pretreatments, suppliers, origins, locations, storage): kept, hidden, entered-only and starter values for each |
| PUT | `/api/lists/{kind}` | replace a list's `kept` (in order) and `hidden` values; up to 300 values of 300 characters |
| GET | `/api/session` | the signed-in `user` (or null), `canEdit`, and the `signIn` options (links) when signed out |
| GET | `/oauth2/authorization/{google,github}` | starts signing in with that provider |
| POST | `/api/logout` | signs out (204) |
| GET / PUT | `/api/account` | name, email, public link (`handle`, `publicLab`), photo space used and allowed; PUT sets `name`, `handle`, `publicLab` (409 if the link name is taken) |
| GET | `/api/account/export` | the whole lab as one JSON download |
| DELETE | `/api/account` | deletes the account and everything in the lab, and signs out everywhere |
| GET | `/api/u/{handle}/...` | a public lab, read-only, for anyone: `experiments` (and their `groups`, `plants`, `observations`), `plants`, `seed-lots`, `stock`, `lineage`, `photos`; 404 unless that lab is public |
| GET | `/u/{handle}` | the UI, showing that public lab |
| GET | `/privacy` | the privacy policy |
| GET | `/api/admin` | admins only (403 otherwise): every account with counts of what its lab holds, totals, open reports, the signup setting, the last 30 days of activity and the admin log. Never the contents of a lab. The UI shows it at `#admin` |
| POST | `/api/admin/users/{id}/suspend` · `/unsuspend` | `{"reason"}`: signs them out everywhere, refuses their sign-ins, hides their public lab; the lab is kept |
| PUT | `/api/admin/users/{id}/public-blocked` · `/admin` | `{"on": true\|false}`: keep their public link off; make or unmake an admin |
| DELETE | `/api/admin/users/{id}` | deletes the account and its whole lab |
| PUT | `/api/admin/settings/signups-open` | `{"on": false}` stops new accounts; existing ones and the owner still sign in |
| POST | `/api/admin/reports/{id}/resolve` | `{"action": "dismiss" \| "hide" \| "suspend"}`; closes every open report of that lab |
| POST | `/api/u/{handle}/report` | anyone, signed in or not: `{"reason"}` (5 an hour per person or address; the address isn't stored) |
| GET | `/api/dev/login?as=alice\|bob` | dev profile only: signs in as a development account |
| GET | `/actuator/health` | no auth |

Unattached photos (an entry deleted and not undone) are swept after 24 hours.

## Querying with SQL

```bash
docker compose exec db psql -U plantlab
```
```sql
SELECT group_name, germination_pct, days_since_sow FROM group_germination ORDER BY germination_pct DESC;
```
