# Velocity Zone Manager

This is my build for the Velocity Zone Manager task (TER-S01 + TER-S02).

It's a small full-stack app for managing robotic mower zones. You make a property
(a golf course, airport, whatever), draw zones on a map as polygons, assign how
many mowers each zone gets, and the app tells you when a zone doesn't have enough
mowers for its size. You can also import/export the zones as GeoJSON.

- **TER-S01** – auth, property + zone CRUD, the OpenLayers map, and the GeoJSON
  import/edit/export flow.
- **TER-S02** – the mower coverage validation (block 0 mowers, flag understaffed
  zones) and the summary endpoint.

## Stack

- Frontend: React 18 + TypeScript (strict), Vite, Tailwind, OpenLayers
- Backend: Flask, Flask-SQLAlchemy, PyJWT, bcrypt
- DB: PostgreSQL 16, geometry kept as JSONB
- Docker Compose ties the three together

## Running it

```bash
docker compose up --build
```

Then:

- App: http://localhost:5173
- API: http://localhost:5000
- Postgres: localhost:5432 (velocity / velocity)

First time it boots, a seed script adds a demo user and one property
("Bengaluru Golf Club") with 3 zones already drawn. One of them is understaffed
on purpose so you can see the flag right away without doing anything.

Login with **demo@velocity.io / demo123**, or just sign up.

If you want a totally clean run (fresh DB), do `docker compose down -v` first,
then `docker compose up --build`.

## Quick things to try

1. Log in, open the golf club property. The map should zoom to fit the 3 zones.
2. Hit "Draw Zone", click out a polygon, fill in the little form, save.
3. Hit "Edit Boundaries" and drag a corner — it saves on its own, and it's still
   there after a refresh.
4. Export GeoJSON (downloads a file), then Import it back (there's also a
   `sample-zones.geojson` in the repo root you can use).
5. Try saving a zone with 0 mowers — you get the error inline, not a crash.

## A few decisions I made

**JSONB instead of PostGIS.** The task let me pick either. The only spatial thing
I actually needed was the area of each polygon, and I do that in Python from the
coordinates, so PostGIS felt like overkill. Keeping plain Postgres also means the
image is small and the build stays quick. The geometry also goes straight in and
out of OpenLayers as GeoJSON with no conversion. If this thing ever needed real
spatial queries (like "which zones overlap") at scale, that's when I'd switch to
PostGIS with a proper index — I just didn't need it here.

**Acreage always comes from the polygon, never the typed-in number.** The property
has a `total_acreage` field but that's just a headline number the operator types.
The understaffed flag and the summary both measure the actual drawn polygon
instead. The math is in `backend/services/geometry.py` — it projects the lon/lat
ring onto a flat plane and runs the shoelace formula. Not survey-grade but well
within a fraction of a percent for zones this size.

**Understaffed is computed, not stored.** It's just `acreage > mower_count * 2`
(the rule is 1 mower per 2 acres). I don't save it in the DB, I calculate it every
time a zone is read, so it can never be out of sync. In the UI understaffed zones
get a red border + warning in the sidebar and a red fill on the map.

**Validation lives in one place.** `validate_zone_payload` in
`backend/services/zone_validation.py` is the only place the zone rules live.
Create, update, and import all call it, so there's no chance of the rules drifting
apart. That's also where the "A zone must have at least one assigned mower" 400
comes from.

## Endpoints

```
POST   /auth/signup
POST   /auth/login

GET    /properties                       (supports ?search= and ?type=)
POST   /properties
GET    /properties/:id
PUT    /properties/:id
DELETE /properties/:id

GET    /properties/:id/zones
POST   /properties/:id/zones
PUT    /properties/:id/zones/:zone_id
DELETE /properties/:id/zones/:zone_id
GET    /properties/:id/zones/summary     (totals + understaffed count)
GET    /properties/:id/zones/export      (GeoJSON FeatureCollection)
POST   /properties/:id/zones/import      (takes a GeoJSON FeatureCollection)
```

Everything except the auth routes needs a `Authorization: Bearer <token>` header.
Errors come back as `{ "error": "..." }` with the right status code (400 for bad
input, 401 for auth, 404 when something isn't there, 409 on a duplicate signup).

## Tests

There are two pytest tests for the backend (0 mowers gets rejected, and the
summary counts understaffed zones correctly):

```bash
docker compose exec backend pytest -q
```

## Layout

```
backend/     Flask app, models, services, seed script, tests
frontend/    React + TS + OpenLayers
docker-compose.yml
sample-zones.geojson   sample file for testing import
```

## Extra stuff I added (bonus)

- Search + filter on the property list (by name / type).
- Import actually validates the GeoJSON — it rejects anything that isn't a
  FeatureCollection or has non-polygon geometry, and tells you which feature was
  bad.
- The two pytest tests mentioned above.

## AI Workflow

**Q1. What AI did I use and for what?**

I used Claude (through Claude Code in my editor). Mostly for three things:

- Getting through the boring boilerplate faster — the axios setup with the token
  interceptor and the 401-redirect, the Tailwind markup for the modals, and the
  Flask app-factory/blueprint plumbing. Stuff I know how to write but didn't want
  to hand-type.
- The OpenLayers projection stuff. The map works in Web Mercator (EPSG:3857) but
  GeoJSON is lon/lat (EPSG:4326), and getting the read/write conversions right
  plus wiring the Draw/Modify/Select interactions into React refs so they don't
  duplicate on re-render is fiddly. I leaned on AI to get that scaffolding down
  and then adjusted it.
- Talking through the acreage approach before I committed to it (do the area in
  Python vs. bring in PostGIS).

**Q2. Something I took as-is.**

The `require_auth` decorator in `backend/auth.py`. I asked for basically: a Flask
decorator that pulls the Bearer token, decodes it with PyJWT (HS256, secret from
config), returns a 401 JSON if it's missing/expired/invalid, and puts the user id
on `g`. What it gave me split out the expired-token vs invalid-token cases and set
`g.user_id` exactly how I wanted, so I kept it as it was.

**Q3. Something I threw out / rewrote.**

The acreage calculation. The first version it gave me just ran the shoelace
formula straight on the raw lon/lat degrees. That's wrong — a degree of longitude
isn't the same real distance as a degree of latitude, and it gets worse the
further you are from the equator, so the areas would've been off. I rewrote it so
it first projects each point onto a flat metric plane (scaling longitude by the
cosine of the latitude) and *then* does the shoelace, and divides by 4046.86 to
get acres. It also wasn't handling polygon holes, so I added subtracting the inner
rings. This one mattered because the whole understaffed feature depends on the
area being right.

**Q4. Where AI didn't really help and I just did it myself.**

Figuring out how the drawing flow should actually feel. I decided that drawing a
new zone should grab the shape, drop you out of draw mode, and pop a form to fill
in the details before saving — but editing an existing boundary should just save
straight away when you let go of the vertex. Every time I asked AI about it, it
kept pushing one big combined form, which doesn't match how the create-vs-update
API split works or how an operator would actually use it. That's a product/feel
decision, not something you look up, so I just designed it the way I wanted.
