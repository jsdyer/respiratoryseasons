# Respiratory Seasons

[Compare Canadian influenza and RSV seasons](https://coolcode.ca/respiratoryseasons/). The tool opens with national influenza positivity for the latest two completed surveillance seasons. Change the area, virus or season to see reported counts, the denominator and the week ending date. The [peak calendar](https://coolcode.ca/respiratoryseasons/results/peak-calendar/) shows both viruses across Canada. It and the four individual season reports work without JavaScript.

<!-- coolcode:guide -->
Try flu versus RSV in Canada. RSV test positivity peaked first in 2024–25 and influenza peaked first in 2025–26. Select a peak or move the week slider to see the tests behind each percentage. Open the peak calendar to compare provinces and territories. Changes in testing and laboratory participation affect comparisons.
<!-- /coolcode:guide -->

## Data and calculations

The Public Health Agency of Canada publishes the [Canadian Respiratory Virus Surveillance Report archive](https://health-infobase.canada.ca/respiratory-virus-surveillance/archive/) and the [laboratory data dictionary](https://health-infobase.canada.ca/src/data/respiratory-virus-detections/download/Data_Dictionary.xlsx). The archived week 34 CSV preserves an entire season from surveillance week 35 to week 34. The first edition here is 2024–25. The archive URL and final-report publication date for each season are stored beside the counts. Official national, provincial and territorial aggregates are selected by their exact source labels. No laboratory records are added to those totals. Data credit and licence: [PHAC, Open Government Licence – Canada](https://open.canada.ca/data/en/dataset/5469834f-a096-4cca-a2fd-a121cf905804).

Each weekly percentage is 100 × positive specimens / specimens tested for the virus. The peak is the highest unrounded weekly percentage with both counts and at least one test. Equal peaks are shown together. The comparison aligns surveillance week numbers and identifies years without week 53. Counts reflect testing of specimens and participation by reporting laboratories. Population infection rates and individual outcomes cannot be inferred. The site only requests its saved aggregate JSON. A shared URL contains the chosen comparison, areas, seasons, viruses and inspected surveillance week. Changing filters updates the URL locally. Opening an example requests that page from the site. Following a PHAC report or CSV link opens the publisher’s site.

## Read a comparison

- [Compare flu and RSV in Canada in 2025–26](https://coolcode.ca/respiratoryseasons/?mode=virus&season=2025-26&area=Canada&virus=flu&otherVirus=rsv). The highest weekly share of influenza-positive specimens was 20,727 / 59,729 (34.70%) on December 27. RSV reached 2,893 / 32,501 (8.90%) on February 14. The gap is seven weeks between week-ending dates. The tool reports a gap only for two unique peaks in the same season.
- [Compare BC and Nova Scotia in 2024–25](https://coolcode.ca/respiratoryseasons/?mode=area&season=2024-25&area=British+Columbia&otherArea=Nova+Scotia&virus=flu). Use the chart, range input or earlier and later buttons to inspect a week. Open the matching table row or follow the dated CSV link to check the publisher’s area, date and numerator and denominator fields.
- In the calendar, horizontal position measures time across the entire season. Select a date to compare both weekly curves for that area. A percentage describes specimens tested. A large percentage from a small number of tests can change sharply. The final reports here describe completed seasons only.

## Expand or customize

1. Edit `config.json`. The initial area and virus are under `default`. The `areas` entries must exactly match a PHAC aggregate. The keys in `viruses` correspond to paired `pos_<key>` and `test_<key>` source columns. Keep `flu` and `rsv` for the paired peak calendar. Added viruses are available in the interactive selectors. To add a static result, add a unique lowercase slug, area and virus to `pages`. The slug `peak-calendar` is reserved.
2. Run `python3 scripts/refresh.py` with internet access. It finds official season-ending releases for the configured year range, validates dates and count bounds, and atomically replaces `web/data/index.json` after validation. An incomplete candidate or a missing previously captured season fails the refresh. No API key is needed. Publish fresh captures with their config. Older captures with different available area or virus series display missing observations.
3. Run `node --test tests/*.test.mjs`, `python3 -m unittest discover -s tests -v` and `python3 scripts/build.py`. The default build uses only committed inputs. Serve with `python3 -m http.server --directory dist` or install the browser requirements and run `python3 -m playwright install chromium` and `python3 tests/browser_smoke.py`.
4. Push to main. GitHub Pages publishes passing builds. The monthly `refresh.yml` also supports manual dispatch, commits a checked snapshot, and dispatches Pages. Its schedule guard manages the named refresh workflow. The hub can check `data/index.json` for `checked_at` (UTC collection time), `source_edition` (latest PHAC report date), and `count` (distinct national weeks across the published seasons). A routine monthly check does not change official release dates.

Canonical URLs are written to `dist/sitemap.xml`. Query-string filters are shareable views of the app; stable result pages have self-referencing canonicals.
