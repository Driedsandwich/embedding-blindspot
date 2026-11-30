# Live GitHub Pages check and label contrast fix

## Public site

Date: 1 December 2026. Site: https://driedsandwich.github.io/embedding-blindspot/ . Browser: headless Chromium (Playwright), a fresh browser context with an empty cache. Viewports: desktop 1440 × 900 and touch emulation 390 × 844.

| Measurement | Desktop | Mobile |
| --- | ---: | ---: |
| Page opened to the word map being usable, first visit | 1.64 s | 0.40 s |
| Same, repeat visit in the same context | 0.31 s | — |

- The opening challenge (compare → test → examine → analyze) completed with mouse clicks, with touch emulation, and with the keyboard (Tab once, then Enter three times). The **Blind spot study** screen also opened with the keyboard.
- Console errors: 0. Failed requests (request failures and HTTP 4xx or 5xx): 0, across all runs.

## Label contrast fix

The target word on the map now has an opaque background in the panel colour, so the diamond outline no longer crosses the letters. The glyph pixel check over the same 120 measured states gave:

| | States below 4.5:1 | Minimum ratio |
| --- | ---: | ---: |
| Before the fix | 12 / 120 | 1.00:1 |
| After the fix | 0 / 120 | 15.48:1 |

After the fix, `npm test` and the browser test passed, and the local headless Chromium run completed all 30 routes at both viewports with zero axe violations across 9 checked states. The study screen now shows the correlations as 0.4462 and 0.02526, matching the benchmark table.
