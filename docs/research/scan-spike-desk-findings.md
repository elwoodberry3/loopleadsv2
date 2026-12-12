# Phase 2b scan spike: desk findings

Date: 2026-12-05. Status: **DESK RESEARCH ONLY.** No API keys were used and nothing was
measured. Every cost below is **ESTIMATED from published list prices** and must be
replaced by measured numbers before D11 is decided. Prices and terms change; links are at
the end.

Decisions this informs: **D7** (which AI surfaces, and how), **D11** (cost ceiling per
report), **D8** (scoring spec, indirectly), **D4** (n8n: nothing here needs it).

## 1. Summary

1. **Two AI surfaces have legitimate, metered APIs with web search:** OpenAI (the
   Responses API `web_search` tool) and Google Gemini (Grounding with Google Search, and
   separately Grounding with Google Maps). Both can be measured within the build plan's
   rules.
2. **Google AI Overviews has no official API.** The only ways to read it are third-party
   scrapers of Google results (SerpApi, DataForSEO, Bright Data and others). That is
   exactly the "AI Overviews scraping" the build plan rules out. **Recommendation:** do
   not measure AI Overviews. Show it as `UNAVAILABLE` with a reason, or leave it out of the
   report. The prototype's "Google AI Overviews 0/10" line cannot be produced honestly.
3. **API answers are not app answers.** Several independent tests found that API answers
   differ strongly from what people see in the ChatGPT app. In one, API answers named
   about 5 tools per answer against about 1 in the app. The report must say "ChatGPT
   (API, with web search)", not "what customers see in ChatGPT". This also matches the
   existing copy rule (no "exactly what customers see").
4. **Answers vary run to run.** A single run per question is close to meaningless.
   Plan several runs per question and report frequencies ("named in 4 of 10 answers").
   The prototype already used that shape (30 answers).
5. **Google review data (rating, review count) comes from the Places API, under Google
   Maps Platform terms.** Place IDs may be stored indefinitely; the terms restrict caching
   other Maps content. Storing rating and review counts inside an immutable report
   snapshot needs a terms check **before** Slice C stores real data. This is the main
   legal open question.
6. **Estimated cost per free report: roughly $0.35 to $1.00 at list prices** (Section 4),
   before free tiers and retries. That supports a hard ceiling of about **$1 per free
   report** as a starting point for D11, pending measurement.

## 2. Candidate surfaces

| Surface | Legitimate access | Location control | Published price (list) | Fit | Recommendation |
| --- | --- | --- | --- | --- | --- |
| OpenAI, Responses API + `web_search` tool | Yes, official API | `user_location` on the tool (approximate city/region/country) | $10 per 1,000 search tool calls, plus search content tokens at the model's rate. One request can trigger several tool calls; `max_tool_calls` caps it | Good for "does an AI assistant with web search name this business?" Not the ChatGPT app | **Measure**, labelled as the API |
| Gemini API, Grounding with Google Search | Yes, official API | Unverified: no tool-level user location found in the docs reviewed. Location may only be expressible in the prompt | 5,000 search queries per month free (shared across Gemini 3.x), then $14 per 1,000. One prompt can run several queries, each billed | Good. Uses Google's index | **Measure.** Confirm location control in the measured spike |
| Gemini API, Grounding with Google Maps | Yes, official API | Built around places; details to verify | 5,000 per month free, then $14 per 1,000 | Possibly the best fit for local trades | **Evaluate in the measured spike** |
| Google Places API (New): Place Details | Yes, official API | n/a (looks up a known place) | Place Details Enterprise (rating, review count): $20 per 1,000 at the first paid tier; Enterprise + Atmosphere (reviews text): $25 per 1,000 | Needed for review metrics and business matching | **Use**, subject to the caching-terms check |
| Google AI Overviews / AI Mode | **No official API.** Only third-party scraping of Google results | Varies by vendor | SerpApi from $75/month for 5,000 searches; DataForSEO AI Mode from $1.20 per 1,000 | Would be the most "customer-like" Google signal | **Do not measure** (build plan rule; terms risk) |
| Perplexity | Official API, but in transition: Sonar Chat Completions support ends 27 Sep 2026; new builds go to the Agent API | `user_location` on its web search tool | Changed during 2026; re-check | Smaller share of local-service searches | **Defer** |
| Vendors that capture consumer app answers (e.g. DataForSEO LLM Scraper) | Third party drives the consumer apps | Varies | Per task | Closest to "what people see" | **Do not use** without a terms review: likely conflicts with the AI providers' consumer terms |

## 3. Method recommendations (for D8 and Slice C)

- **Questions:** a versioned library per category and market, e.g. "best HVAC company for
  AC repair in Frisco, TX". The CR's prompt library (VAL-005) already asks for versioning.
- **Runs:** at least 5–10 runs per question per surface, spread over time. Report
  "named in X of N answers" with N always shown.
- **Matching:** match a named business to the customer by name plus at least one of
  website domain, phone or Places ID. Never count a same-name business in another city.
- **Failures:** a failed or empty API call is `UNAVAILABLE` with a reason, never "not
  mentioned" (CLAUDE.md).
- **Labels:** every metric says which surface, model and date. "ChatGPT (API with web
  search, model X, 2026-12-05)", not "ChatGPT".
- **No guarantees:** results are observations under stated conditions (CR §9.7).

## 4. Cost estimate per free report (ESTIMATED, list prices)

Assumes the prototype's shape: 10 questions × 1 run per surface for the free report, 2 AI
surfaces, plus Places lookups for the business and 5 competitors.

| Item | Assumption | Estimate |
| --- | --- | --- |
| OpenAI web search | 10 requests × 1–3 tool calls × $0.01, plus small-model tokens | $0.10–0.40 |
| Gemini + Google Search | 10 prompts × 1–3 queries × $0.014 (after the free 5,000/month) | $0.14–0.42 |
| Places Place Details Enterprise | 6 lookups × $0.020 | ≈ $0.12 |
| **Total** | before retries, free tiers and any paid-report extras | **≈ $0.36–0.94** |

At 1,000 free reports a month that is roughly $360–940 a month at list prices, lower while
Gemini's 5,000 free queries cover the volume. More runs per question (Section 3) raise the
AI lines proportionally, so the run count is the main cost lever. **These are not
measurements.**

## 5. Proposed next step: the measured spike (time-boxed)

1. Owner creates: an OpenAI API project with a hard monthly budget (e.g. $25), and a Google
   Cloud project with the Gemini API and Places API (New) enabled and a budget alert.
   Keys go into a local `.env.local`, never chat or git.
2. A throwaway script (not production code) runs 10 questions × 3 markets (e.g. Frisco,
   Plano, Coppell) × 2 categories × 5 runs on each surface, and records answers, named
   businesses, tool calls, tokens and cost per call.
3. Output: measured cost per report, run-to-run variability, and whether location control
   changes answers. That closes D7 and D11 with evidence.
4. In parallel, the owner or counsel reviews the Google Maps Platform terms for storing
   rating and review counts in report snapshots.

## 6. Decisions requested (proposed, not approved)

| ID | Proposal |
| --- | --- |
| D7 | Measure OpenAI API + web search and Gemini + Google Search (evaluate Maps grounding). Use Places for review data. **Exclude AI Overviews** (no official API). Perplexity later |
| D11 | Hard ceiling $1.00 per free report and a separate ceiling for paid reports, enforced per scan run, to be confirmed by the measured spike |
| D8 | Score only from observed, labelled metrics; show N; unavailable data lowers coverage, never the score as zero |

## Sources

- OpenAI web search tool: https://developers.openai.com/docs/guides/tools-web-search ;
  pricing: https://developers.openai.com/api/docs/pricing ; community notes on per-call
  billing: https://community.openai.com/t/web-search-tool-with-gpt-4o-mini/1383113
- Gemini API pricing (Grounding with Google Search and Maps): https://ai.google.dev/gemini-api/docs/pricing
- Google Maps Platform pricing: https://developers.google.com/maps/billing-and-pricing/pricing ;
  service terms (Google ID caching): https://cloud.google.com/maps-platform/terms/maps-service-terms
- SerpApi pricing: https://serpapi.com/pricing ; DataForSEO AI Mode: https://dataforseo.com/pricing/serp/google-ai-mode-serp-api ;
  DataForSEO AI optimization: https://dataforseo.com/llm-mention-visibility-api
- Perplexity pricing and Sonar transition: https://docs.perplexity.ai/getting-started/pricing ;
  https://flexprice.io/pricing-index/perplexity-sonar-api
- API vs app differences: https://windsor.ai/ai-visibility-tracking-accuracy/ ;
  https://surferseo.com/blog/llm-scraped-ai-answers-vs-api-results
- Run-to-run variability: https://searchengineland.com/repeated-chatgpt-runs-brand-visibility-468552
- Local AI visibility context: https://www.brightlocal.com/research/local-ai-visibility-study/

## 7. Measured results, round 1 (2026-12-10)

Run on GitHub Actions ("Scan spike" workflow, runs 48645168474 and 48649193880), questions
`spike-2026-12-v1`: 5 questions × HVAC and plumbing × Frisco, Plano, Coppell. Only aggregate
numbers are kept here; business names and Google ratings stay in the short-lived run output.

**OpenAI (Responses API, `gpt-5-mini`, `web_search` with `user_location`): OBSERVED**

| Measure | Result |
| --- | --- |
| Answers | 90 requested, 59 answered; 31 failed with `credit_balance_exhausted` (prepaid balance ran out during run 3: the spend guard worked) |
| Answers naming at least one local business from the Places top 20 | 97% |
| Local businesses named per answer | 3.4 on average |
| Web search tool calls per answer | 3.6 on average, despite `max_tool_calls: 3`: check how calls are counted and billed against the OpenAI usage page |
| Tokens per answer | about 17,000 input / 2,300 output |
| Time per answer | about 18 seconds |
| Run-to-run similarity (same question, same market) | mean Jaccard 0.47; identical results in only 4 of 29 questions |
| Search fees per answer | $0.036 ESTIMATED (list price × observed calls); token cost not included |

**Gemini (Search and Maps grounding): no data.** All requests returned HTTP 429
`RESOURCE_EXHAUSTED` ("exceeded your current quota"), which points to the key's Google
project being on the free tier without grounding quota, or a request limit set too low.

**Google Places Text Search:** worked; 18–20 businesses per market and category. Some
businesses appear twice (two listings), so matching must de-duplicate by name.

### What this means so far

- **One run per question is not enough.** Fewer than 1 in 7 questions gave the same set of
  businesses on every run. Reports should use several runs and show "named in X of N".
- **Cost is driven by search calls, not tokens.** At about $0.036 in search fees per answer
  plus tokens, 10 OpenAI questions cost roughly $0.40–0.50 per report (ESTIMATED; confirm
  on the billing page). With a second surface at a similar cost, $1 per free report is
  tight: lower `max_tool_calls`/search context, fewer questions, or a higher ceiling.
- **A report scan takes minutes, not seconds** (≈18 s per answer): it must run as a
  durable background job with an honest progress screen, as already planned.
- Still to measure: Gemini (after the quota fix) and the real billed totals.

## 8. Measured results, round 2 (2026-12-12)

Run on GitHub Actions ("Scan spike" workflow, runs 49021034720 and 49024896130), questions
`spike-2026-12-v2`: 7 questions (one per deep-report question style) × HVAC × Frisco and
Plano. ChatGPT 3 runs, Gemini 2 runs (prepaid Gemini credit was $4.96). Aggregates only.
Costs are ESTIMATED at list prices (search fees + tokens; Gemini thinking tokens as output).

| Measure | ChatGPT (gpt-5.4-mini, web search) | Gemini 3.6 Flash, Search grounding | Gemini 3.6 Flash, Maps grounding |
| --- | --- | --- | --- |
| Answers (failed) | 42 (0) | 28 (0) | 28 (0) |
| Answers naming at least one local business | 79% | 96% | 100% |
| Local businesses named per answer | 1.9 | 3.4 | 4.2 |
| Search or grounding calls per answer | 1.2 | 1.9 | 1.0 |
| Tokens per answer (input / output) | 9,164 / 552 | 210 / 1,674 | 114 / 1,376 |
| Seconds per answer | 4.9 | 8.2 | 6.2 |
| Run-to-run similarity (mean Jaccard) | 0.36 (2 of 14 identical) | 0.62 (5 of 14) | 0.57 (4 of 14) |
| ESTIMATED cost per answer | $0.021 | $0.042 ($0.015 while grounding is in the free 5,000 a month) | $0.027 ($0.013 likewise) |

### What this means for the deep report (S4)

- **Cost is well under the $15 ceiling.** 40 questions × 3 runs: ChatGPT about $2.50 and
  Gemini Search about $5.10 at full list price, so about $7.60 plus Places. Adding Gemini
  Maps as a third surface adds about $3.20 (about $10.80 in all).
- **ChatGPT's newer model names fewer businesses** (1.9 per answer, 21% name none) and varies
  most between runs, so 3 runs per question stay necessary.
- **Gemini Search and Maps name different businesses** for the same question: Maps leans to
  nearby listings with few reviews, Search to well-reviewed companies. They measure different
  things and should be labelled separately if both are used.
- Gemini grounding requests are free up to 5,000 a month (shared across Gemini 3 models), so
  early billed costs will be lower than these estimates.
