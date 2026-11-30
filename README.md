# Chefly — AI-Powered Kitchen Assistant

Chefly turns pantry ingredients into meals that fit your time and servings. By default it uses your installed **Qwen 3.5 4B** model through local Ollama for unfamiliar ingredient checks, meal rankings, and custom recipes.

## Run locally

Requires Node.js 20.12 or newer, a running Ollama installation, and the model `qwen3.5-4b-q4km:latest` already installed.

1. Start Ollama (or run `ollama serve` if its background server is not running).
2. Check `ollama list` to confirm the exact model name.
3. Use this configuration in `.env` in the Chefly folder:

```env
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3.5-4b-q4km:latest
AI_TIMEOUT_MS=180000
PORT=3000
HOST=127.0.0.1
```

4. Run `npm start` or `node server.js` and open **http://127.0.0.1:3000**. On Windows PowerShell, use `npm.cmd start` if execution policy blocks `npm.ps1`.

No cloud API key is needed for the local Qwen backend. All AI requests go from the Chefly server to the configured Ollama endpoint. The app does not automatically download models or fall back to a cloud service. The status badge checks that Ollama is reachable and the selected model is installed; model loading occurs on the first AI request and can take longer than later requests.

Configuration is loaded from this folder's `.env` regardless of where Node is launched. Existing environment variables take precedence. Restart Chefly and refresh the browser after changing configuration. If the model name changes, update `OLLAMA_MODEL` to match `ollama list` exactly.

The local backend uses [Ollama's chat API](https://docs.ollama.com/api/chat) with [structured JSON output](https://docs.ollama.com/capabilities/structured-outputs), thinking disabled, an 8192-token context, and server-side response validation. `AI_TIMEOUT_MS` defaults to three minutes and can be set between 1000 and 600000 milliseconds.

## Behavior

- **My recipes:** Choose **Add recipe**, enter a name, cooking time, original servings, ingredient names and amounts, and one method step per line. Saved recipes can be searched, edited, deleted, and matched against your pantry alongside the built-in catalog, including in Qwen rankings. They persist in this browser's local storage, with a limit of 100 recipes; they do not sync between devices. Clearing site data removes this collection.
- **Smart ingredient entry:** Type quantities, aliases, or food names outside the suggestions. Prefix and spelling suggestions help with typos without silently replacing your text. A shared filter rejects malformed input and obvious non-food items. Familiar foods and recognized combinations work immediately; unfamiliar names are checked by your local Qwen model. The same filter applies when saving a personal recipe.
- **Recipe generation:** Qwen returns ingredient-specific cooking steps and quantities for one serving. The portion controls scale ingredient quantities to your chosen servings.
- **Local matching fallback:** If Ollama is stopped or generation fails, catalog and personal recipe matching remain available. Unfamiliar ingredient names require a working model to verify them. After starting Ollama, refresh Chefly to detect the connection.
- **Connection status:** `Qwen (Ollama) Ready` means Ollama is reachable and the model is installed. A later inference can still fail if memory is exhausted or a request times out; errors are shown in the UI.
- Only public UI assets are served. `.env`, backend source, and tests are not accessible over HTTP.

## Endpoints

### USDA food database

The **Explore food & nutrition** panel searches USDA FoodData Central for generic foods and displays energy, protein, carbohydrate and fat **per 100 g**. Select a record matching the preparation (raw/cooked, etc.); these are not recipe or serving totals. Missing nutrients are shown as not reported, never zero.

USDA lookup runs on the server. `USDA_API_KEY` defaults to the public `DEMO_KEY`, which allows 30 requests/hour and 50/day per IP. For regular use, obtain a free key at https://fdc.nal.usda.gov/api-key-signup/ and set `USDA_API_KEY=your_key` in `.env`, then restart. An explicitly empty value disables USDA access. Keys are never returned to the browser. Search results are cached in memory for 24 hours (up to 200 queries); HTTP 429 triggers a one-hour cooldown. Searches run on submission, not each keystroke.

Unknown ingredients are accepted from USDA only when a food description matches the submitted name exactly, after case/whitespace normalization. Broad matches, missing records, timeouts and outages fall back to the existing AI check. Local accepted/rejected ingredients keep their existing behavior. The demo quota is shared by food search and ingredient checks.

Data source: U.S. Department of Agriculture, Agricultural Research Service, FoodData Central, https://fdc.nal.usda.gov/ (public domain, CC0). API documentation: https://fdc.nal.usda.gov/api-guide/.

`GET /api/foods/search?q=lentils` returns up to 10 food records with source links and per-100g nutrients. `/api/status` includes database configuration status (not a live USDA connectivity check).

| Route | Purpose |
| --- | --- |
| `GET /api/status` | Provider, model, local model readiness, and request timeout |
| `POST /api/validate-food` | Validate `{ "items": ["ingredient"] }` |
| `POST /api/recommend` | Recommend meals for `{ "pantry": ["egg"], "minutes": 30, "servings": 2 }`; optional `userRecipes` includes personal recipes |
| `POST /api/custom-recipe` | Generate a recipe using the same pantry/time/servings fields |

The previous OpenAI integration remains available only if explicitly selected with `AI_PROVIDER=openai` and configured with `OPENAI_API_KEY` and `OPENAI_MODEL`. It is not used by the default local configuration.

## Verification

Run `npm test` (`npm.cmd test` on Windows). The tests exercise the actual HTTP routes with mocked providers, including local Ollama requests, malformed responses, connection failures, ingredient filtering, personal recipe storage, and portion scaling. They do not call a paid API or require a running model.

For a real-browser check with a temporary Chrome profile, run `node browser-smoke.mjs`. To include a live local Qwen ingredient check, set `CHEFLY_SMOKE_PROVIDER=ollama` before running it. Set `CHEFLY_TEST_BROWSER` to the Chrome/Edge executable path if needed. Screenshots are written to `artifacts/`.

## Files

- `server.js`: HTTP server, built-in catalog, and cooking workflows.
- `ollama.js`: Local Qwen API client, readiness detection, and output validation.
- `openai.js`: Optional previous provider, used only when explicitly selected.
- `app.js`, `index.html`, `style.css`: Browser UI and local matching.
- `ingredients.js`: Shared food catalog, normalization, filtering, and spelling suggestions.
- `recipes.js`: Personal recipe validation and browser storage.
- `.env.example`: Local configuration template; `.env` is ignored by Git.
- `logo.svg`, `pasta.jpg`: Existing visual assets.

## Public browser edition

Run `node build-public.mjs` to create the GitHub Pages site in `dist/`. Visitors can match pantry ingredients, scale portions and save recipes on their device. AI generation, unfamiliar-food verification and USDA queries require the Node backend described above.

The Pages workflow deploys on pushes to `main` once the repository's Pages build source is set to GitHub Actions. The file `chefly-qr.png` encodes https://kareemabishakra.github.io/chefly/. Share it after that address loads successfully.
