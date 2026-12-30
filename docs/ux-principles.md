# UX- och copyprinciper

Det här dokumentet beskriver **vad** Matrundans produktnära UX, interaktion och
copy ska optimera för. Det kompletterar
[visual-review.md](./visual-review.md), som beskriver **hur** renderad UX granskas,
och [development-workflow.md](./development-workflow.md), som beskriver **när**
beslut, implementation och verifiering sker.

Målet är inte så lite UI eller text som möjligt. Matrundan ska kännas
**självklart, lugnt och varmt** och hjälpa gruppen genom den gemensamma matresan
utan att göra användaren till administratör av systemet.

Principerna är beslutsstöd, inte ett designsystem eller komponentbibliotek.

## 1. Utgå från användarens uppgift, inte systemmodellen

UI ska tala om grupper, ställen, besök, deltagare och handlingar som människor
förstår. Providers, RPC-versioner, lagringsmodell, overrides, kanoniska länkar och
andra implementationdetaljer ska normalt stanna under huven.

Skriv hellre `Lägg till ett ställe som saknas`, `Vad har du sett?` eller
`Jag var med` än copy som kräver förståelse av OpenStreetMap, providerstatus eller
intern datamodell.

## 2. Gör det vanliga fallet självförklarande, enkelt och lugnt

Bra defaults, automation, tydligt state och naturlig mapping ska bära förståelsen
före extra instruktioner eller steg.

Självförklarande betyder inte textlöst. När state redan visar **vad som är sant**
kan en kort mening fortfarande hjälpa användaren förstå **vad den ska göra**,
minska osäkerhet eller ge flödet rätt ton. `Alex · Du` kan till exempel visa vem
användaren är, medan `Välj alla som var med.` fortfarande kan orientera uppgiften.

Undvik att förklara sådant UI redan visar, exempelvis varför registreraren redan
är vald som deltagare.

## 3. Låt text förtjäna sin plats

Produktcopy ska göra minst en sak väl: orientera uppgiften, hjälpa ett aktuellt
beslut, förklara en verklig konsekvens, minska relevant osäkerhet eller bidra till
Matrundans lugna och varma ton. Skriv naturlig svenska med vardagliga verb.

Teknisk implementation är normalt inte produktcopy. Lägg hellre en kort,
handlingsnära rad nära rätt kontroll än permanent text om metadata, backendflöden
eller intern datastruktur som användaren inte behöver agera på.

## Matrundans röst och språk

Matrundan ska låta som en person som använder appen, inte som systemet som byggt
den. Språket är vardagligt, varmt och lugnt utan att bli tillgjort eller
överdrivet familjärt.

- **Skriv från användarens värld.** Tala om ställen, besök, personer, grupper och
  handlingar. Interna ord för datamodell, status, behörighet eller räknelogik får
  finnas i kod utan att bli produktord.
- **Beskriv situationen eller handlingen före bristen.** Om användaren kan göra
  något åt ett tillstånd, hjälp den vidare i stället för att i första hand säga
  vad som saknas eller är ofullständigt.
- **Förklara konsekvensen, inte mekaniken.** Säg vad som händer för gruppen,
  besöket, betyget eller personen. Backendflöden, overrides, scoremodeller och
  liknande hör normalt inte hemma i produktcopy.
- **Var varm utan att spela kompis.** Personlighet ska komma från enkel, mänsklig
  svenska, inte från informella ord i varje mening.
- **Använd `gruppen`, `ni` och `gäng` med olika roller.** `Gruppen` är normalt
  produktbegreppet när en faktisk Matrundan-grupp avses. `Ni` används när direkt
  tilltal blir naturligare. `Gäng` passar i vardagliga exempel och namn som
  `kompisgänget` eller `Fredagsgänget`, inte som standardsynonym till grupp.
- **Anpassa precisionen efter uppgiften.** Vanliga medlemsflöden använder
  vardagligt språk. Dedikerade administrations- och underhållsytor får vara mer
  precisa när det faktiskt hjälper uppgiften.
- **Håll etablerade produktord stabila.** `Matställen`, `Nästa ställe`, `Förslag`,
  `Besök`, `Omdöme`, `Typ av upplevelse`, `Typ av ställe` och
  `Kök och inriktning` ska inte få nya synonymer utan produktmässig anledning.
- **Kort är inte samma sak som kryptiskt.** En naturlig mening är bättre än en
  kompakt etikett som kräver kunskap om den interna modellen.

| Undvik som generell produktcopy         | Hellre i rätt kontext                                          |
| --------------------------------------- | -------------------------------------------------------------- |
| `Det här besöket är scorelöst`          | `Det här besöket har inget betyg`                              |
| `Ditt omdöme saknas`                    | `Lämna ditt omdöme` eller `Du har ett besök att tycka till om` |
| `Besök och progression`                 | Konkret copy om besök, nivåer och utmärkelser                  |
| `gruppens admin`                        | `gruppens administratör` eller `ägare och administratörer`     |
| `Skicka underlag`                       | `Skicka rapport`                                               |
| `Gruppens egen uppgift`                 | `Ändrat i gruppen`                                             |
| `Vill ni uppdatera uppgiften?`          | `Stämmer det?` med **Ja** och **Nej**                          |
| `En annan grupp har ändrat webbplatsen` | `Ny webbplats. Stämmer den?`                                   |

Tabellen visar en riktning, inte globala sök- och ersättningsregler. Den exakta
formuleringen avgörs av ytan, uppgiften och vad användaren behöver förstå.

## 4. Visa sekundära val när de blir relevanta

Använd progressive disclosure för sekundära, sällsynta, tekniska och
situationsstyrda behov. Kärnan ska vara synlig; undantag ska vara lätta att hitta
när de behövs men inte permanent dominera huvudflödet.

Ett typiskt mönster är `Lägg till gäst` → kompakt inlinekomplettering → kollaps
när handlingen är klar. Kontextuell integritets- eller hjälpcopy visas när den
faktiskt behövs, inte överallt hela tiden.

## 5. Designa bort innan du organiserar

När en vy blir tät är första frågan vad som kan tas bort, härledas, slås samman
eller flyttas — inte vilket nytt kort, accordion eller meny som kan organisera
allt.

Förenkla det som skapar brus. Ge det användaren kom för tydlig visuell tyngd.
Återkommande handlingar ska vara lätta att hitta, och samma information får
finnas på flera ställen när det hjälper användaren i olika delar av en vy.

Varje state bör ha en tydlig primär handling. Sekundära handlingar ska vara
möjliga att hitta men visuellt underordnade huvuduppgiften.

## 6. Var konsekvent, inte uniform

Återanvänd samma begrepp, identitet, interaktionsmönster och visuella språk där
det hjälper igenkänning. Gör inte olika vyer identiska när deras uppgifter skiljer
sig.

Skapa och redigera ett besök ska exempelvis kännas som samma flöde, samtidigt som
redigeringsläget får ha de semantiska skillnader som ett redan existerande besök
kräver.

## 7. Gör härledda resultat och status begripliga

Vid inmatning ska användaren förstå hur de egna valen påverkar resultatet
utan att resultatet tar över. När användaren läser en sammanfattning kan
resultatet komma först med underlaget nära, exempelvis gruppens helhetsbetyg
och hur många omdömen och besök det bygger på.

Undvik dold viktning, automatiska slutsatser som presenteras som användarens
sanning och statusfärger som överdriver ett problem. Ett tydligt exempel är
detaljbetyg → automatiskt helhetsbetyg.

## 8. Bevara kontext och kontinuitet

Låt användaren fortsätta där den redan befinner sig och återanvänd samma verkliga
objekt och etablerade flöde. Undvik parallella administrativa produkter eller att
tvinga användaren att leta upp samma ställe eller besök igen för en närliggande
handling.

## 9. Respektera användarens uppmärksamhet

Påminnelser, pending-signaler, gamification och sociala interaktioner ska vara
varma, diskreta och sekundära. Att mer data eller fler funktioner finns betyder
inte att fler badges, filter, notiser eller lika starka kontroller ska visas.

Fler möjligheter kräver tydligare prioritering.

## 10. Designa för Matrundans verkliga sammanhang

Gruppens gemensamma matresa är primär:
**samla → välja → besöka → minnas → välja igen**. Sökning, karta, statistik,
topplistor, rekommendationer och gamification stödjer den resan men får inte
ta över den.

Gruppens egna erfarenheter och betyg får ha en framträdande plats när de är
centrala för användarens uppgift. Gränsen mot en publik recensionsplattform
gäller offentlig exponering, externa omdömen och offentlig ranking.

Mobil är en designförutsättning, inte en efterkontroll. Relevanta huvudflöden ska
fungera vid 360 px med tangentbord, längre svensk text, realistiska namn och data
samt flera deltagare utan att bli tunga eller få horisontell overflow.

## Etablerade mönster

Följande mönster har återkommit tillräckligt för att vara användbara utanför en
enskild feature:

- **State först, copy sedan.** Visa valt state, `Du` eller ett härlett resultat
  genom beteende och presentation; använd copy för orientering eller konsekvens,
  inte för att dokumentera state.
- **Sekundära undantag hålls kollapsade.** Gäster, extra metadata och liknande
  öppnas när de behövs och lämnas inte permanent stora efter avslutad handling.
- **Inline före ny dialog när kontexten är liten.** Undvik dialog-i-dialog för en
  enkel komplettering som kan göras nära den aktuella kontrollen.
- **Ett visuellt attribut har en huvudsaklig betydelse.** Om färg betyder `vald`
  ska samma färg inte samtidigt behöva betyda `jag` när en lågmäld etikett kan
  uttrycka det senare.
- **Tekniska implementationdetaljer stannar normalt under huven.** Exponera dem
  bara när användaren behöver dem för ett verkligt beslut eller en handling.
- **Dialoger och ark har samma form.** Rubriken och Stäng (44 × 44 px) står i
  samma rad och ligger kvar medan innehållet scrollar. Knappraden ligger fast
  under. Fortsätter innehållet under den kastar knappraden en skugga och kanten
  tonas ut, så att ingen tror att rutan slutar där. Bara det översta lagret
  dämpar sidan. Startfokus ligger på rubriken,
  eller på fältet när ett enda fält är hela uppgiften. Baskomponenterna i
  `components/ui` bär formen. Bildvisaren, köksväljaren på mobil och sökytan
  behåller sina egna layouter.
- **En fråga är ett flytande kort utan kryss.** Säker handling först och ett
  tydligt verb efter, sida vid sida när de ryms och annars under varandra i
  samma ordning för syn och tangentbord. Startfokus ligger på Avbryt. Flera
  likvärdiga val står under varandra med huvudvalet först och Avbryt sist, och
  då får rubriken fokus. En åtgärd som tar tid låter frågan ligga kvar och visa
  status. Ett fel visas i frågan. Efter tio sekunder går frågan att stänga
  medan åtgärden fortsätter, och beskedet kommer som en notis. Efter ett fel
  läses läget om innan åtgärden får göras om. Går det inte att läsa erbjuds
  bara Kontrollera igen, och samma åtgärd skickas aldrig två gånger.
- **Ett val som hör till en knapp står vid knappen.** Filter och dagsvar är ett
  bottenark på mobil och mellanbredd, och från 1 024 px en ruta vid knappen
  utan dämpning, så att det som ändras syns bakom (`ContextPanel`). Ett nästa
  steg öppnas i samma yta med ← tillbaka, inte som ett nytt lager. Detsamma
  gäller en profil som öppnas från en lista i en panel: ← går tillbaka till
  samma rad och position. Esc och Stäng stänger hela ytan. Står konsekvensen
  av ett val i ytan behövs ingen extra fråga efteråt.

## När en lokal lärdom blir en princip

Feature-Issuet äger den aktuella lokala UX-sanningen och PR:n äger
implementationsevidensen. Det här dokumentet ska bara bära generaliserade,
varaktiga lärdomar.

När en UX-/copydiskussion, preview eller faktisk användning leder till ett
materiellt nytt beslut:

1. uppdatera relevant Issue-body till det som gäller nu;
2. lägg en kort daterad beslutskommentar när varför, ett ersatt antagande eller
   ett viktigt fynd har framtida värde;
3. uppdatera inte detta dokument för varje lokal justering;
4. lyft hit lärdomen först när den är återanvändbar eller flera observationer
   pekar på samma princip;
5. låt Issue och PR behålla konkreta exempel och historik — här hör
   generaliseringen hemma.

## Avgränsning

Det här dokumentet är inte:

- ett komplett designsystem eller komponentbibliotek;
- en katalog med spacing-, färg- eller typografitokens;
- en skärmspecifikation för varje vy;
- en generell webb- eller WCAG-handbok;
- ett arkiv över alla historiska UX-beslut.

Nya konkreta UI-problem ska hanteras i rätt feature-/bugg-Issue. De ska inte
smygimplementeras bara för att en princip gör dem synliga.
