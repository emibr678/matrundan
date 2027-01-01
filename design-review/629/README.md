# Prototyp till Issue #629 – Ge fler matställen en träffande symbol från kök och inriktning

Granskningsmaterial. Inget här används av appen och inget är godkänt för implementation.
Slutsatser, siffror, källor och öppna beslut finns i Issue #629.

Öppna `index.html` direkt i en webbläsare. Inga byggsteg behövs.

- **Skafferiet** (`art-a.js`): målade rätter snett framifrån.
- **Trycket** (`art-b.js`): få toner och stora former, ritat för små storlekar.
- **Porslinet** (`art-c.js`): dukat bord ovanifrån. Maten visar vad, kärlet typen och dekoren vilket ställe.
- `logic.js`: dagens regler från `8df2159` intill det nya förslaget.
- `data.js`: 42 påhittade ställen, utbudet i hela Sverige, resultatet av en riktig hybridsökning, testfall och aggregerade tal. © OpenStreetMap-bidragsgivare.

- `rakna.cjs`, `sverige.json` och `stader.json`: räknar om täckningen i hela Sverige eller tre städer. Kör `node design-review/629/rakna.cjs [stader]` från repots rot.

Illustrationerna är egna SVG-teckningar. Skärmbilder: `app-porslinet`, `jamfor-*` och `bibliotek-*`.
