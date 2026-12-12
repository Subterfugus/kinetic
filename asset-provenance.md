# Where the assets come from

Licences and sources for everything bundled in `dist/assets/` and `dist/vendor/`.

## Sign in with ChatGPT

[ChatGPT logo, white](https://developers.openai.com/assets/siwc/sign-in-buttons/chatgpt-logo-white.svg) from OpenAI’s [approved sign-in buttons](https://developers.openai.com/siwc/website), saved unchanged as `dist/assets/chatgpt.svg` for the black Continue with ChatGPT button. The mark belongs to OpenAI.

## Anatomy

- `front.svg` and `back.svg`: the named vector paths of the "Human Anatomy Component System" by Ryan Graves, unchanged. Original: https://www.figma.com/community/file/1320468164820924031/human-anatomy-component-system
- Retrieved 2026-10-08 from https://github.com/suryamolly/muscle_mapper at commit `8350dcaea79cd1013a140887ae4f0a3369bc4b73` (`muscle_mapper/lib/src/assets/advanced/`).
- Licence: **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/), stated in that repository's credits, kept here as `dist/assets/SOURCE-CREDITS.md`. It is separate from the MIT licence of the package's code. Figma's policy gives the same licence to free Community files: https://help.figma.com/hc/en-us/articles/360042296374-Figma-Community-copyright-and-licensing . The original Figma page could not be opened, so the licence rests on those two statements.
- Attribution: **"Human Anatomy Component System" by Ryan Graves, used under CC BY 4.0. Source: Figma Community. Changes: interactive highlighting and normalized muscle labels.**
- `muscle-map.json`: which path belongs to which muscle (87 front paths, 52 back paths). Written for Kinetic.
- These are illustrations, not a validated atlas. The source has no side view and no separate paths for soleus, brachialis, erector spinae, supraspinatus or teres major and minor, and none were drawn. Left and right are the figure's own.

## Exercises

The exercise list in `dist/data.js` is written for Kinetic. Muscle actions were checked against OpenStax Anatomy & Physiology 2e, [11.5](https://openstax.org/books/anatomy-and-physiology-2e/pages/11-5-muscles-of-the-pectoral-girdle-and-upper-limbs) and [11.6](https://openstax.org/books/anatomy-and-physiology-2e/pages/11-6-appendicular-muscles-of-the-pelvic-girdle-and-lower-limbs). No figures or text were copied.

## Anthropic SDK

`dist/vendor/anthropic.js` is the official `@anthropic-ai/sdk`, MIT licence, bundled by `npm run vendor`.

## Food database

`dist/assets/foods.json` is the offline food database used by food search and recipes (`dist/foods-db.js`). It is built by `scripts/build-foods.mjs` from USDA FoodData Central and is not edited by hand.

- Source: U.S. Department of Agriculture, Agricultural Research Service, FoodData Central, https://fdc.nal.usda.gov/ (bulk downloads at https://fdc.nal.usda.gov/download-datasets/). Retrieved 2026-12-10.
- Datasets, pinned by file name and SHA-256 in the script:
  - Foundation Foods, 2026-10-29 release: `FoodData_Central_foundation_food_json_2026-10-29.zip`, SHA-256 `dd414cc9f1a132626bad354ef6655972c78b44aff14f16114dc899708663c579`.
  - SR Legacy, April 2018 (final release): `FoodData_Central_sr_legacy_food_json_2018-04.zip`, SHA-256 `0fe8ae486a2c8eb42cb96413f058deb51863a46c8fb8eeb4b1fb45006dd338ef`.
  - Food and Nutrient Database for Dietary Studies (FNDDS) 2021–2023, 2024-10-31 release: `FoodData_Central_survey_food_json_2024-10-31.zip`, SHA-256 `dfb06ae7ddc397ccd570b91c14b75438ab2ba39f64f22d321f61d4a52a77f3eb`.
- License: FoodData Central's API guide states that its data "are in the public domain and they are not copyrighted. They are published under CC0 1.0 Universal (CC0 1.0)". No permission is needed; FDC asks users to name FoodData Central as the source. Suggested citation: U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, 2019. fdc.nal.usda.gov. The app names USDA FoodData Central next to database results and shows each food's FDC id.
- Rebuild: `node scripts/build-foods.mjs [--cache <folder>]`. The downloads go to a cache folder outside the repository (the system temp folder by default) and are read as data only; the script stops if a file's hash differs from the pin. `--dump` lists every kept food with its original FDC description.
- What is kept (5,645 foods, 687 KB of JSON, 149 KB gzipped):
  - FNDDS survey foods, the foods people report eating in What We Eat in America, with their everyday portions (4,551). Left out: baby foods and formula, water, the codes FNDDS uses only as recipe ingredients, mixed dishes that differ only by which vegetables they include, reduced-sodium, low-sodium and decaffeinated duplicates, and names with more than four commas. Where FNDDS lists one food several ways (fat added, no fat added, not known, toasted, from fresh or frozen), one is kept under its own full name: the one cooked without fat, else FNDDS's "not specified" default.
  - Foundation Foods, the newer laboratory values for basic foods (337). When a Foundation food has no household portions, those of the SR Legacy food with the same NDB number are used, and that SR Legacy food is dropped.
  - SR Legacy foods that FNDDS uses as recipe ingredients (757): raw meats and fish, flours, oils, spices and similar. Foods used only once or twice are kept only in basic ingredient categories. Left out: branded items (SR Legacy writes brands in capitals), baby foods, American Indian/Alaska Native foods, fast-food and restaurant items, rare game and industrial ingredients.
  - The same food from two datasets, or the same words in another order, is kept once.
- Per food: name, kcal, protein, carbohydrate (by difference), fat and total dietary fiber per 100 g, a ranking prior, the FDC id, and up to five household portions with gram weights. Energy is FDC nutrient 1008 (kcal), else the Atwater specific (2048) or general (2047) factors, else kJ ÷ 4.184; fat falls back to 1085 and carbohydrate to 1050 (by summation), fiber to 2033. Foods without energy, protein, fat or carbohydrate are left out, and so are any whose protein, fat and carbohydrate add up to more than 105 g per 100 g or whose energy is over 902 kcal. Fiber stays empty (unknown) when FDC has no value.
- Names: SR Legacy's index-style names are reordered and trimmed ("Chicken, broilers or fryers, breast, meat only, cooked, roasted" becomes "Chicken breast, meat only, roasted"; "Cheese, cheddar" becomes "Cheddar cheese"), and notes such as "NFS", "all grades" and "(Includes foods for USDA's Food Distribution Program)" are removed. Portion labels are FDC's own, with RACC and NLEA reference amounts left out.
- Ranking prior (1–6): for SR Legacy and Foundation foods, how often FNDDS recipes use the food as an ingredient (a proxy for how common it is); for FNDDS foods, 3 for "not further specified" generic entries, 2 for short names, otherwise 1.
- More nutrients, in a second file: `dist/assets/foods-nutrients.json` (183 KB, 56 KB gzipped). The same script builds it, from the same pinned downloads.
  - Contents: one row per food in `foods.json` order, with these amounts per 100 g:
    - sodium, FDC nutrient 1093 (mg)
    - total sugars, 2000, else 1063 (g)
    - saturated fat, 1258 (g)
    - potassium, 1092 (mg)
    - calcium, 1087 (mg)
    - iron, 1089 (mg)
    - vitamin D, 1114 (µg), else 1110 (IU) ÷ 40
    - vitamin C, 1162 (mg)
    - vitamin B12, 1178 (µg)
  - Missing values: `null` means FDC has no value, and trailing nulls are left off. Added sugars (1235) are absent for every kept food in all three datasets, so the file has no column for them.
  - Plausibility: values are set to null when sugars exceed carbohydrate + 0.5 g, saturated fat exceeds fat + 0.5 g, or sodium exceeds 39,300 mg (pure salt).
  - Coverage: 5,377–5,631 of the 5,645 foods have each amount.
  - Matching: `foods.json` carries an `id`, the first 12 hex digits of the SHA-256 of its FDC id list. The nutrient file names that id in `foods`. The app ignores a nutrient file built for another food list (`attachNutrients`), so values never land on the wrong food.
  - Loading: the app fetches the file only after someone switches on Track more nutrients. The service worker precaches it for offline use.

- `tests/check-assets.js` checks the file on every `npm run check`: it is in the service worker's offline list, under 1.5 MB, has no duplicate names, and every row is plausible per 100 g. It checks the nutrient file too: it is in the offline list, is under 400 KB, has the same id and number of rows as `foods.json`, has the expected fields and units, keeps every value within its limit, and has no sugars or saturated fat above the carbohydrate or fat they belong to.
- Limits: values are averages for generic foods, mostly as eaten in the United States; brands, recipes and portion sizes vary. SR Legacy has not been updated since 2018. FNDDS "not specified" foods assume typical preparation (for example, beans with some fat added). Branded products come only from the optional Open Food Facts search, never from this file.
