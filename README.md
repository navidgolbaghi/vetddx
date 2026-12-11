# VetDDx: differential diagnosis app (dogs and cats)

Offline app. Tick clinical signs (symptoms, physical exam, paraclinical) and it
ranks differential diagnoses by summed score (1 = +, 2 = ++, 3 = +++).

- `www/`: the app (also works as an installable web app)
- `www/data/dog.json`, `cat.json`: built-in databases (currently DEMO placeholders)
- `tools/excel-to-json.mjs`: converts your Excel into the built-in database
- `.github/workflows/build.yml`: GitHub builds the APK and the web address automatically

## Excel layout the app reads
Sheet named "Diseases" (or the first sheet). Row 1: `Sign | Category (optional) | Disease 1 | Disease 2 …`.
Each row is one sign, with cells 0–3 or +/++/+++. Category = Symptom / Physical exam / Paraclinical.

## Updating the built-in database
    npm install
    node tools/excel-to-json.mjs DogDDx.xlsx dog
    node tools/excel-to-json.mjs CatDDx.xlsx cat
Then change VERSION in www/sw.js (e.g. vetddx-v2) and push to GitHub.
You can also load an Excel file straight into the app from the ⋮ menu on the phone. No rebuild is needed.
