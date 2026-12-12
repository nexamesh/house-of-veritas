# Recycling guide

The shared `/dashboard/[persona]/recycling` page gives Hans, Charl, Lucky and Irma a reference for sorting common household recyclables. It is educational reference content, not household inventory, a collection booking, or a live price feed. The filter and weight estimate run in the browser and store no data.

## Source of truth

- [Plastics SA material identification codes](https://www.plasticsinfo.co.za/2021/01/26/what-do-the-numbers-on-plastic-products-mean/) explains codes 1–7 and examples. A code describes the main polymer, not collection availability.
- [Petco FAQs](https://petco.co.za/faqs/) explains local acceptance and separation at source. Buyers decide which forms and grades they accept.
- [WasteGo Green buyback page](https://wastegogreen.co.za/what-we-buy) supplied the displayed R/kg examples. Checked 29 October 2026. These are one Milnerton buyer's published rates; the site asks sellers to confirm the price on the day. No quote was inferred for PVC or code 7.
- [Petco buyback centre directory](https://petco.co.za/buy-back-centres/) helps readers find a local point.

If rates are updated, edit the integer cents in `lib/recycling-guide.ts` and `PRICE_CHECKED_AT` together, after checking the buyer page. Do not imply national or guaranteed prices. The grade and sorting copy should be reviewed against the same primary sources when changed.

Each material card uses one panel of `public/images/recycling/material-examples.png`, an AI-generated illustrative contact sheet. Photos show typical objects, not proof of resin code, grade or local acceptance.

The optional photo estimate calls `/api/recycling/estimate-photo` only after the resident selects a photo and opts in. The authenticated route accepts JPEG, PNG or WebP up to 5 MB, checks file signatures, limits calls to five per hour per user, and sends the image to Sluice with low-cardinality metadata. Set `SLUICE_RECYCLING_VISION_MODEL` to an approved, vision-capable Sluice alias before enabling it. The server also needs its existing `SLUICE_BASE_URL` (or `SLUICE_GATEWAY_URL`) and `SLUICE_API_KEY`; without them the manual guide remains available. The photo is not stored by this feature. Check the selected model's upstream processing and retention terms before activation.

The model only proposes item regions, material categories and broad mass ranges. The resident can correct the categories and weights. Unidentified and unpriced materials are excluded from the total, and the buyer's dated prices produce an indicative range rather than a payout quote. Do not promote the visual guess to a verified material or sale record.

## Images

The original three images under `public/images/recycling/` were generated with OpenAI image generation in photorealistic natural mode on 29 October 2026. The eleven-panel material example sheet was generated on 12 December 2026. These depict representative objects and have no logos, text or purported resin stamps. They do not prove a pictured item's material. Prompts:

- `hero.webp`: wide South African household recycling guide hero with separated PET bottle, HDPE jug, PP tub, LDPE bag, aluminium can, glass bottle, copper coil and steel pieces; dark slate background and negative space for heading.
- `plastics.webp`: neutral flat lay of unbranded PET bottle, HDPE jug, PP tub and LDPE film bag.
- `metals-glass.webp`: neutral table with separate clean copper wire, aluminium cans, steel offcuts and glass bottles.
- `material-examples.png`: a 4-by-3 contact sheet with one panel each for PET, HDPE, PVC, LDPE, PP, PS, mixed plastics, clean copper, aluminium cans, steel cans and glass bottles; the twelfth panel is blank. Each material card crops its corresponding panel.

## Delivery

The original guide was an isolated UI/navigation change. The photo-estimate addition also changes an authenticated API route. Validate with lint, focused Vitest cases, type checking and a production build; use an authenticated browser session to check the overlay and mobile layout. No demo data or persistence is added. Production activation needs a separately approved vision alias and privacy review.
