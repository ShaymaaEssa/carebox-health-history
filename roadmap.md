# CareBox identity refinement

- [x] Extend premium teal-and-warm-paper identity across shared UI and every existing screen
- [x] Add dashboard stat icons, deterministic member colors, relationship badges, and attachment previews
- [x] Add visual form introductions to family and prescription forms
- [x] Add restrained motion, pressed states, shaped skeletons, and login panel texture
- [x] Resolve login hydration mismatch and verify public screens at mobile, tablet, desktop
  - Signed-in screens couldn't be checked automatically (no test login available); please review them in the preview.

# Optional prescription details

- [x] Add collapsible optional details fields to add/edit forms with shared range validation and NULL normalization
- [x] Persist and read the four existing prescription columns without database changes
- [x] Show populated details on prescription pages and include text fields in search
- [x] Add tests for required measurement boundaries and empty-value normalization

# Home dashboard reference refresh

- [x] Adapt the mobile family shelf and web family grid to the Stitch references
- [x] Refine dashboard greeting, summary counts, privacy note, and recent prescription section
- [ ] Verify dashboard layout at phone and desktop widths (requires an authenticated preview session)

# Dashboard simplification

- [x] Make recent records easier to reach and family members easier to scan on mobile
- [x] Remove redundant dashboard controls and unverifiable security claims
- [ ] Verify the updated dashboard at phone, tablet, and desktop widths (requires an authenticated preview session)

# Public privacy page

- [x] Replace the data-access wording with the user-approved statement
- [x] Add a public `/privacy` page with the CareBox privacy text and app-specific analytics disclosures
- [x] Add the sign-in/sign-up disclaimer and Privacy links in the app shell and Account screen
- [x] Add the supplied CareBox contact email to the privacy and deletion text
- [x] Regenerate the route tree, verify the public page, and commit the generated route entry
