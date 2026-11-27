# Shelf Rescue

Open `dist/index.html` in a modern browser. Everything runs on your device. The app opens with synthetic sales for ten canteen products. Import the three CSVs under `samples/` to try the full import flow, or choose your own files. Imports last for the current tab session and reset on reload.

## Demo

Open **Rescue simulator** and pick **Mango Juice / Peach Juice**. Tomorrow’s expected mango sales are 30 with 18 on hand. The standard order is 12. Set **Shoppers who switch** to 8. The mango order becomes 4, eight spare peach units are used, and nine spare peach units remain beyond expected peach sales and reserve. Try **Historical replay** to compare forecasts on the final week of sales.

## Architecture

The browser reads CSVs through the File API. All JavaScript, artwork and fonts are bundled locally.

- `dist/data.js` validates the three CSVs, reconciles product identifiers and supplies the sample dataset.
- `dist/engine.js` calculates daily forecasts, suggested orders, compatible substitution pairs and the historical replay.
- `dist/app.js` renders the overview, stock queue and simulator. `dist/dialogs.js` handles CSV import, product explanations and historical comparison.

The app forecasts one day beyond the latest sales date. It assumes replenishment arrives before opening and each shopper switch uses one equivalent unit. Donors retain enough stock for their forecast sales plus the inventory reorder level. Set `substitute_group` in inventory to match compatible products and pack sizes. Where neither product has a group, the app can suggest a category match for staff to review. Check the sample CSV headers for the expected fields.

When replaying the final week, both policies use earlier observations only and start with equal stock. Known stock-out observations are excluded. Observed sales are a proxy for demand, so replay outcomes are estimates. Customer switching is a scenario assumption and is excluded from the historical comparison.

## Voice assistant

Choose **Ask Shelf Rescue**, allow the microphone, and ask “What should I refill?” or “How much Mango Juice should I order?” You can also type either question. The assistant answers in English using the current inventory and the selected simulator scenario. It reads the recommendation aloud and leaves the text visible.

On the private hosted Site, a Worker calls Gnani for transcription and speech playback. It reads `GNANI_API_KEY` from the Sites runtime secret. The app sends the short recording for transcription and the generated text for speech. The inventory calculations run in the browser. Choose **Browser** under **Speech service** to use your browser’s speech features if Gnani is unavailable. The offline download uses browser speech where available.

Run `node scripts/build-site.mjs /tmp/shelf-rescue-hosted` from the project directory to build the hosted Worker. Only the private hosted version should configure the Gnani key.
