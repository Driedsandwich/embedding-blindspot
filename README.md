# Embedding Blindspot

A browser word game that uses MiniLM to map English words and shows where its similarity rankings diverge from human ratings.

## How to try it

1. On a computer, open the game in Chrome or Edge. [https://driedsandwich.github.io/embedding-blindspot/](https://driedsandwich.github.io/embedding-blindspot/)
2. In the opening challenge, start at **compare** and click **test**, then **examine**, then **analyze**. For keyboard play, press **Tab** once, then **Enter** three times.
3. The game shows **Target reached**, your three-move route, and the human rating and MiniLM score for **compare** and **analyze**.

On the first visit, the browser loads 7.68 MB of precomputed MiniLM vectors, part of 7.93 MB of game data. The offline benchmark recorded 9.94 seconds to load the 90.4 MB MiniLM model and generate the vectors. [Offline build record](evidence/build.json)

MiniLM encodes 5,000 isolated English words into 384-dimensional vectors. Each word has 16 neighbors in the precomputed graph. The game displays cosine similarity to the target as a percentage, and the map positions are schematic. Progress lasts for the current page session. Open **Blind spot study** to see the benchmark and ranked examples.

## Benchmark

The benchmark uses all **999** SimLex-999 pairs and assigns average ranks to ties. The spelling-based baseline compares boundary-padded character bigram and trigram counts using cosine similarity. [Benchmark record](evidence/build.json) · [Scored pairs](evidence/scored-pairs.csv)

| Method | Spearman rank correlation (ρ) with SimLex-999 human similarity ratings |
| --- | ---: |
| MiniLM cosine | 0.4462 |
| Character n-gram cosine | 0.02526 |
| Improvement (Δρ) | +0.4209 |

The recorded pass threshold was an improvement of **+0.15**. The game includes **30** challenges, and the study displays **20** ranked blind spots. [Shortest routes](evidence/challenges.csv) · [Ranked blind spots](evidence/blindspots.csv)

## Limitations

- A “blind spot” is a gap between MiniLM's similarity ranking and the human ratings in SimLex-999. SimLex-999 asks how alike two words are and treats strength of association as a separate property. A rank gap alone cannot establish a model error. For example, humans rated **bubble** and **suds** 8.57/10. The pair's percentile was 93.3% in the human rankings and 1.10% in the MiniLM rankings. [Ranked blind spots](evidence/blindspots.csv)
- The benchmark covers one English dataset, one model, and one spelling-based baseline. The model sees isolated words without sentence context. Challenges favor reachable word pairs with high human ratings and large human–model rank gaps.
- Headless Chromium completed all 30 routes at both 1440 × 900 and 390 × 844 on a local server mounted at `/embedding-blindspot/`. The opening challenge and main controls passed keyboard-only checks. On December 1, 2026, headless Chromium also completed the opening challenge at both viewport sizes on the public GitHub Pages site, with zero console errors and zero network failures. Google Chrome, Microsoft Edge, and screen readers were outside the test scope. [Browser results](evidence/browser.json) · [Live check](evidence/live-pages-check.md)
- The measured palette pairs reached at least 5.80:1 for text and 3.45:1 for interface indicators. An opaque background behind the target word keeps the diamond outline clear of the letters. Before the fix, the glyph pixel check fell below 4.5:1 in 12 of 120 measured states, with a minimum of 1.00:1. After the fix, 0 of 120 states fell below 4.5:1, with a minimum of 15.48:1. The target word is also displayed above the map. [Earlier browser results](evidence/browser.json) · [Fix and live check](evidence/live-pages-check.md) · [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [WCAG non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

## Sources and licenses

- **SimLex-999.** Felix Hill, Roi Reichart and Anna Korhonen. 2015. SimLex-999: Evaluating Semantic Models with (Genuine) Similarity Estimation. Computational Linguistics. (arXiv 1408.3456). The authors' dataset page requests this citation and lists no license. The benchmark used the Yuti **CC BY 4.0** distribution at revision `e87197824261f272ad1e9c02e32db3144bbeb0ca`, checked against the authors' release. `inputs/simlex-original.zip` is that release as downloaded from the authors' page and is used only for this check. The scored-pairs CSV retains all 999 pairs and their human ratings and adds MiniLM and character n-gram scores, human and MiniLM percentiles, their percentile gap, and a rank for eligible pairs. [Scored pairs](evidence/scored-pairs.csv) · [Paper](https://aclanthology.org/J15-4004/) · [Authors' dataset](https://fh295.github.io/simlex.html) · [Licensed distribution](https://huggingface.co/datasets/Yuti/SimLex-999) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **FrequencyWords 2018 English** by Hermit Dave. The project filters and sorts the list and adds SimLex terms. The adapted vocabulary in `data/map.json` is shared under **CC BY-SA 4.0**. [Source](https://github.com/hermitdave/FrequencyWords#license) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- **CMUdict**, copyright 1993–2015 Carnegie Mellon University, was used as a lexical filter and is distributed under a **BSD-style license**. [Source](https://github.com/cmusphinx/cmudict) · [Bundled license](inputs/cmudict.LICENSE)
- **all-MiniLM-L6-v2** by sentence-transformers, ONNX export by Xenova. The **Apache-2.0** weights in `inputs/model.onnx` are 90,387,606 bytes and are used for offline vector generation. The browser uses the generated vectors. [Model card](https://huggingface.co/Xenova/all-MiniLM-L6-v2) · [Bundled license](inputs/Apache-2.0.txt)
- **Newsreader** and **DM Sans** Latin web fonts are bundled under **SIL OFL 1.1**. [Newsreader license](fonts/newsreader-OFL.txt) · [DM Sans license](fonts/dm-sans-OFL.txt)
- **Playwright Core** (Apache-2.0) and **axe-core** (MPL-2.0) run the browser checks. **NumPy**, **ONNX Runtime**, **PyArrow** and **Tokenizers** support offline generation. [JavaScript dependencies](package-lock.json) · [Python dependencies](requirements.txt)

## Built with AI

This project was built with AI tools. The AI-generated parts are:
- Code, evaluation scripts, browser checks and this README: written by OpenAI Codex (GPT-6.2 Sol) running as a coding agent.
- Planning, the design of the tests against non-AI baselines, and review of the results: Claude (Anthropic) agents.
- Interface mock-ups used to choose the layout and colours: generated with Codex's image tool.
- The project idea was chosen from candidates proposed by several AI models (Claude, GPT, Grok and Gemini) and ranked against the hackathon's published judging criteria.

Pre-existing components are the models, datasets and libraries listed under Sources and licenses. Everything else in this repository was written during AI OpenBuild, starting on 30 November 2026.

License: to be added

## Reproduce locally

```sh
npm ci
npm test
npm run browser:install -- --only-shell
npm run test:browser
npm run serve
```

```sh
# Needs at least Python 3.12 (required by the pinned numpy==2.5.5)
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python scripts/precompute.py
```
