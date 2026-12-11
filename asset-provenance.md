# Anatomy and exercise asset research

Retrieved and inspected 2026-10-08. Files in this folder are source candidates and research inputs, not an app exercise curriculum.

## Preferred interactive anatomy candidate

- `anatomy/front.svg` and `anatomy/back.svg`: exact copies of the named vector paths in `muscle_mapper/lib/src/assets/advanced/`. Front viewBox `0 0 587 1137`; back viewBox is recorded in the mapping.
- `anatomy/muscle-map.json`: 87 front paths and 52 back paths; 48 normalized targets including muscle heads and regional fibers. Preserve the existing path IDs and attach interaction to the actual paths; do not overlay invented muscle shapes.
- Original author: Ryan Graves, “Human Anatomy Component System”. Original source: https://www.figma.com/community/file/1320468164820924031/human-anatomy-component-system
- Retrieved through https://github.com/suryamolly/muscle_mapper at commit `8350dcaea79cd1013a140887ae4f0a3369bc4b73`.
- Repository `CREDITS.md` explicitly licenses the advanced anatomy as **CC BY 4.0**, separately from the MIT software license. Saved as `anatomy/SOURCE-CREDITS.md`.
- Primary Figma policy independently confirms free Community files are CC BY 4.0: https://help.figma.com/hc/en-us/articles/360042296374-Figma-Community-copyright-and-licensing . Saved as `Figma-community-license.html`.
- The original Figma asset page was inaccessible to the research tools. Specific-asset licensing therefore relies on the distributing repository's explicit credits, supported by Figma's primary policy, rather than a directly inspected original asset page.
- Attribution to include in the app: **“Human Anatomy Component System” by Ryan Graves, used under CC BY 4.0. Source: Figma Community. Changes: interactive highlighting and normalized muscle labels.** Link the source and https://creativecommons.org/licenses/by/4.0/ . Adapt this change statement to actual final changes.
- Do not call the entire app MIT merely because the wrapper package is MIT; the anatomy attribution is separate.

### Anatomical precision limits

The figures are anatomical illustrations with plausible superficial muscle boundaries, not a clinically validated segmentation atlas. Path names come from the SVG publisher. All numbered external-oblique slips map to one external-oblique target; likewise abdominal segments share one rectus-abdominis target. Do not treat source numbering as distinct physiological muscles. Upper lateral rib slips are not independently validated against serratus-anterior boundaries, so avoid claiming exact boundaries at that detail.

Source names have minor spelling issues (`sartoris` is normalized to Sartorius). Left/right refers to the person depicted. Preserve that convention when toggling between front and back.

There are no dedicated named paths for soleus, brachialis, erector spinae, supraspinatus, or teres major/minor. No shapes have been created to imply these omissions are present. Named connective tissue (`iliotibial_tract`) and hands/feet/underlayer are deliberately excluded from the muscle mapping.

The `datasetGroup` fields are coarse convenience filters only. Selecting a biceps head does **not** prove an exercise isolates that head. Null groups indicate no precise source category; Sartorius is deliberately not misclassified as quadriceps.

## Side anatomy reference (removed in 1.7)

Removed on 2026-10-10 at the owner's request: the plate looked nothing like the front/back maps. The licensed source (muscle_mapper at the commit above, and its current `main`) ships only front and back views, male and female; no side view exists there. The notes below describe the removed files.


- `anatomy/side-reference.png`: unmodified 1460 × 2652 historical plate from Hermann Braus, *Anatomie des Menschen*, 1921.
- Source and license declaration: https://commons.wikimedia.org/wiki/File:Braus_1921_248.png . Saved source page: `Braus_1921_248-source.html`.
- Commons identifies the image as public domain: author died in 1924; PD-old-100-expired, PD-Art, public-domain in the United States because published before 1931. Faithful-reproduction status may vary outside covered jurisdictions as described on the source page.
- `anatomy/side-landmarks.json`: ten manually positioned points on visibly labeled muscles. These are **landmarks/pins**, not traced muscle boundaries. The points support a lateral reference view without claiming segmentation.
- The original plate is cropped at the upper calf, lacks feet/lower calf, and depicts some dissected or removed structures. It is not a complete matching full-body side counterpart to the SVG pair. Do not imply full 360-degree anatomical coverage.
- Suggested credit: **Hermann Braus, Anatomie des Menschen (1921), lateral superficial-muscle plate. Public domain; via Wikimedia Commons.**

## Additional anatomy candidate with historical educational provenance

- `Muscles_front_and_back.svg`: actual editable vector shapes; no embedded raster. ViewBox `0 0 406.99026 354.43411`. Original paths use arbitrary IDs rather than muscle names.
- Source: https://commons.wikimedia.org/wiki/File:Muscles_front_and_back.svg . Saved source page: `Muscles_front_and_back-source.html`.
- Authors: OpenStax, Tomáš Kebert, umimeto.org. Uploaded 2020-09-13. Explicit **CC BY-SA 4.0** on the file page. Derivatives must retain attribution, license link, modification notice, and the same/compatible license for the adapted asset.
- Description states it was manually redrawn from OpenStax's 2016 diagram and modified, especially posterior view. Thus this is an educational-derived illustration, not a newly verified medical segmentation.
- Current OpenStax Anatomy & Physiology 2e web pages display CC BY-NC-SA restrictions, so do not assume new/current source figures are CC BY merely from older OpenStax conventions. The historical Wikimedia file's documented license is distinct.
- Rendered visual QA: `anatomy-front-back.png`.

## Exercise dataset candidate

- `exercises.json` (single-array JSON), `exercise-schema.json`, `free-exercise-db-LICENSE.md`, `exercise-audit.json`.
- Complete original checkout with exercise photos at `free-exercise-db/exercises/`. All 1746 referenced image files were found locally.
- Source: https://github.com/yuhonas/free-exercise-db ; original upstream acknowledged by source: https://github.com/wrkout/exercises.json . Main commit retrieved: `f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5`.
- License declared by repository: **Unlicense/public-domain dedication**, not CC0. Attribution is not required by that license, but provenance credit is useful: “Exercise metadata adapted from free-exercise-db by yuhonas, based on exercises.json by Ollie Jennings.”
- Actual current count: 876 exercise entries. User scope now favors a curated 50–70 established movements; use this only as a candidate source and review that subset.
- Fields: `id`, `name`, `force`, `level`, `mechanic`, `equipment`, `primaryMuscles`, `secondaryMuscles`, `instructions`, `category`, `images`.
- Seventeen broad muscle categories, not individual anatomy muscles. No quantified participation, EMG measurements, per-head activation, dose prescription, set recommendations, or scientific evidence fields.
- Audit: 30 null `force`; 87 null `mechanic`; 77 null `equipment`; 5 entries with empty instruction arrays. No missing primary-muscle arrays. Dataset assigns categorical muscles but is not a peer-reviewed exercise biomechanics reference.
- Photo reuse is declared under the repository license; no separate model-release or original-photographer chain-of-title evidence was provided in the repository. For an offline scientific app the metadata is more directly useful than bundling all photos. Avoid presenting repository licensing as an independent guarantee of third-party image provenance.

## Relevant primary educational references for factual cross-checking

- Upper-limb and shoulder anatomy/actions: https://openstax.org/books/anatomy-and-physiology-2e/pages/11-5-muscles-of-the-pectoral-girdle-and-upper-limbs
- Hip and lower-limb anatomy/actions: https://openstax.org/books/anatomy-and-physiology-2e/pages/11-6-appendicular-muscles-of-the-pelvic-girdle-and-lower-limbs

Use these for anatomical fact checks and citations. Do not copy current restricted figures or large portions of textbook prose into an app under an assumed permissive license. No action/activation percentages have been invented.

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
