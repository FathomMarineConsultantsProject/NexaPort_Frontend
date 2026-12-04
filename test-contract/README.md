# Test commands

- `npm test` runs from a clean checkout. Its documents are synthetic and built in `test/fixtures`.
- `npm run test:contract` compares the frontend with a backend checkout. Set `NEXAPORT_BACKEND_DIR`; the backend needs
  `npm ci` and its Python requirements. It also checks that `test/fixtures/backend-matcher` is still the backend matcher.
- `npm run test:browser` runs four browser checks. It needs Chrome (`NEXAPORT_TEST_CHROMIUM`) and `NEXAPORT_TEST_BACKEND`
  for the paste recovery check; two of the scripts expect Chrome at its default Windows location.
- `test/conversion.e2e.mjs` and `test/converter-route-production.mjs enabled` no longer match the current screens and are
  not part of any command until they are updated.
