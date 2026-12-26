# Visual review tests

## Snabb smoke check under GUI-iteration

Kör bara berörda demosökvägar i telefonprofilen (393 × 852, mobil emulering i Chromium):

```bash
bun run test:visual-smoke -- /matstallen?demo=1
```

Lägg till smal 360 px (`--narrow`) och desktop (`--desktop`) när ändringen kan påverka dem. `--hd` ger pixeltäthet 2 för bilder till människor och `--full-page` lägger till en helsidesbild för överblick:

```bash
bun run test:visual-smoke -- /matstallen?demo=1 /matstallen/p7?demo=1 --narrow --desktop
```

Skärmbilder tas med `captureScreens` i `capture.ts`: synligt skärmutsnitt och, för längre sidor, en kort scrollsekvens (`<namn>.png`, `<namn>__2.png` …). Använd hjälparen i nya specar i stället för egna `fullPage`-bilder. Profiler och motiv finns i `docs/visual-review.md#viewportar-och-skärmbilder`.

Smoke-kommandot kör endast den generiska route-capture-specen, startar Vite via Playwright och gör ingen extra produktionsbuild. Bilderna är temporära och skrivs till den git-ignorerade katalogen `visual-review/`.

## Full visuell granskningsmatris

Kör den bredare kandidatkontrollen lokalt med:

```bash
bun run test:visual-review
```

Den gör först produktionsbuild och kör därefter hela `tests/visual-review` i telefon, smal 360 px och desktop. Ange egna komma- eller radseparerade demosökvägar med `VISUAL_REVIEW_PATHS` när den generiska route-capture-specen ska begränsas.

GitHub-workflowen **Visual review artifacts** är fortsatt opt-in och används när ett beständigt granskningsunderlag ger värde. Se `docs/visual-review.md` för reviewnivåer och artifactprinciper.
