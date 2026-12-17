# Agent instructions

## Project

- Local web UI for NA-PORTAL: `web_ui.py` (server) and `web/` (`index.html`,
  `app.js`, `style.css`). The web app uses only the Python 3.9+ standard
  library; do not add runtime dependencies.
- Use `snake_case` for Python module and script filenames. Keep conventional
  filenames and paths required by external deployment tools (`opt/`).

## Validation

Run from the project root before finishing a change:

```sh
node --check web/app.js
python3 -m unittest discover -s tests -q
```

Tests use a fake portal. Never run mutating requests against a real backend
while testing or capturing screenshots.

## Documentation

Keep `README.md` focused on what users can do and what they need to get
started. Include relevant setup details, such as the Python version. Keep
maintenance procedures (tests, screenshot updates, and generated files) here
instead of in the user-facing README.

## Updating API Explorer operations

Download the NA-PORTAL OpenAPI JSON (`doc/swagger/na-portal-rest-api-doc.json`
in the upstream `AlticeLabsProjects/na-portal` repository) from the intended
revision. From the project root, regenerate `web/api_operations.json` with:

```sh
python3 tools/generate_api_operations.py /path/to/na-portal-rest-api-doc.json
```

## Updating screenshots

Regenerate the README screenshots in `docs/screenshots/` whenever a change
affects what they show, such as the header, navigation, connection card, API
Explorer, or Data Management pages. Run from the project root with Node.js 22+
and Google Chrome or Chromium installed:

```sh
node tools/update_screenshots.mjs
```

- The script starts `web_ui.py` on port `18775` (override with `--port N`) and
  captures the pages in headless Chrome (set `CHROME` to use another browser
  executable).
- Backend responses come from `docs/screenshots/sample_data.json`. Any other
  backend action is rejected, so the script never contacts a real NA-PORTAL
  backend. If a screenshot needs another backend action, add sample data for
  it there.
- Never commit screenshots that contain real environment data.
- View the regenerated images, then update the README captions and alt text if
  their content changed.
