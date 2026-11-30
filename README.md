# Embedding Blindspot

A browser word game about where an AI model's idea of similarity diverges from human ratings. Navigate a map of English words by stepping from one word to a MiniLM neighbor.

**Try it in three moves.** Open the published project site at `https://<owner>.github.io/embedding-blindspot/`. To try it locally, run `npm run serve` from this directory and open the URL it prints. On the opening challenge, choose **test**, **examine**, then **analyze** to reach the target from **compare**. With a keyboard, press **Tab** once to focus **test**, then press **Enter** three times. Open **Blind spot study** to see the benchmark and ranked examples.

**What the AI does.** MiniLM encodes 5,000 isolated English words into 384-dimensional vectors. The game reads those bundled vectors and a precomputed graph of 16 nearest neighbors per word. Target proximity is cosine similarity displayed as a percentage. The map positions are schematic. Play progress lasts for the current page session.

## Benchmark

Spearman ρ against human similarity ratings across all **999** SimLex-999 pairs, using average ranks for ties. The character baseline compares boundary-padded character bigram and trigram counts with cosine similarity. [Original benchmark record](evidence/build.json) · [Scored pairs](evidence/scored-pairs.csv)

| Method | Spearman ρ |
| --- | ---: |
| MiniLM cosine | 0.44618308079082153 |
| Character n-gram cosine | 0.025260543200330596 |
| Improvement, rounded to six decimal places | +0.420923 |

The original pass threshold was an improvement of **+0.15**. The game includes **30** challenges and the study displays **20** ranked blind spots. [Shortest routes](evidence/challenges.csv) · [Ranked blind spots](evidence/blindspots.csv)

## Limits

- The benchmark covers one English dataset, one model, and one spelling-based baseline. The model sees isolated words with no sentence context. Challenges favor reachable word pairs with high human ratings and large human–model rank gaps.
- Headless Chromium completed all 30 routes at both 1440 × 900 and 390 × 844 on a local server mounted at `/embedding-blindspot/`. The opening challenge and main controls passed keyboard-only checks. The GitHub Pages production host, other browser engines, and screen readers were outside the test scope. [Browser results](evidence/browser.json) · [Release summary](summary.json)
- The measured palette pairs reached at least 5.80:1 for text and 3.45:1 for interface indicators. Some map labels overlap the target diamond outline. The glyph pixel check fell below 4.5:1 in 12 of 120 measured states, with a minimum of 1.00:1 at the outline. The target word is also displayed above the map. [Browser results](evidence/browser.json) · [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [WCAG non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

## Sources and licenses

- **SimLex-999** by Felix Hill, Roi Reichart, and Anna Korhonen (2015). The benchmark used the Yuti **CC BY 4.0** distribution at revision `e87197824261f272ad1e9c02e32db3144bbeb0ca`, checked against the authors' release. The derived data adds predictions, percentile ranks, and routes. [Paper](https://aclanthology.org/J15-4004/) · [Authors' dataset](https://fh295.github.io/simlex.html) · [Licensed distribution](https://huggingface.co/datasets/Yuti/SimLex-999) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **FrequencyWords 2018 English** by Hermit Dave. The project filters and sorts the list and adds SimLex terms. The adapted vocabulary in `data/map.json` is shared under **CC BY-SA 4.0**. [Source](https://github.com/hermitdave/FrequencyWords#license) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- **CMUdict**, copyright 1993–2015 Carnegie Mellon University, was used as a lexical filter. [Source](https://github.com/cmusphinx/cmudict) · [Bundled license](inputs/cmudict.LICENSE)
- **all-MiniLM-L6-v2** by sentence-transformers, ONNX export by Xenova. The **Apache-2.0** weights in `inputs/model.onnx` are 90,387,606 bytes and are used for offline vector generation. The browser uses the generated vectors. [Model card](https://huggingface.co/Xenova/all-MiniLM-L6-v2) · [Bundled license](inputs/Apache-2.0.txt)
- **Newsreader** and **DM Sans** Latin web fonts are bundled under **SIL OFL 1.1**. [Newsreader license](fonts/newsreader-OFL.txt) · [DM Sans license](fonts/dm-sans-OFL.txt)

**AI authorship.** OpenAI Codex wrote the previous interface, map rendering, browser checks, and documentation. For this release Codex applied the supplied blue-amber colors, prepared the Pages layout, adapted and ran the verification scripts, captured the screenshots, and revised this README. The word graph, model weights, vectors, benchmark outputs, and solver come from the previous build.

License: to be added

## Publish and verify

Copy the contents of this directory, including `.nojekyll` and `index.html`, into the root of the `embedding-blindspot` repository. Push with Git, then set the Pages source to your branch and `/(root)`. The site is ready to serve as static files. Its scripts, styles, fonts, and play data load from relative URLs. GitHub's browser upload limit is 25 MiB per file, so use Git for the bundled model. [Pages setup](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) · [File size limits](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github) · [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

With Node.js 20 or later, use the following commands from the repository root to repeat the checks and screenshots.

```sh
npm ci
npm test
npm run browser:install -- --only-shell
npm run test:browser
```

To use an existing Chromium executable, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` before running the browser check. Screenshots are in [screens/](screens/). Desktop images show keyboard focus and mobile images use a touch viewport. For offline regeneration, install the Python packages in [requirements.txt](requirements.txt) and run `python3 scripts/precompute.py` with the bundled [inputs](inputs/).
