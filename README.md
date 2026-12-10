# StyrDox Fältskiss

Ritverktyg för iPhone (PWA) för att i fält rita underlag för rör, ventilation och rumsstyrning, som sedan blir underlag för driftkort och apparatlistor. Appen fungerar också med mus på datorn.

Appen är ren HTML/CSS/JavaScript utan byggsteg och utan externa bibliotek. Den behöver ingen server-kod, bara statisk webbhosting över **https**.

## Installera på iPhone

1. Lägg upp hela mappen på en webbserver med **https**. Det kan vara företagets egen webbserver, GitHub Pages, Netlify, Cloudflare Pages eller liknande. Det krävs https för att offlineläget (service worker) ska fungera. `http://` till en dator i nätverket räcker inte.
2. Öppna adressen i **Safari** på iPhone.
3. Tryck på **Dela** och sedan **Lägg till på hemskärmen**.
4. Öppna appen från hemskärmen en gång medan du har nät. Under **Export** står "Appen är nedladdad och fungerar utan nät" när allt är cachat.

Därefter går appen att öppna, rita i och spara i flygplansläge.

Mappen `tools/`, `test-output/` och `.claude/` behöver inte laddas upp.

## Använda

| Verktyg | Gör |
|---|---|
| **Markera** | Tryck för att markera. Dra en komponent för att flytta den (rören följer med). Dra en etikett för att flytta bara texten. Dra mittpunkten på ett rörsegment för att flytta segmentet. Dra en ledningsände för att koppla om den. Tryck på en markerad symbol eller dess etikett för att byta namn. |
| **Ledning** | Tryck ut startpunkt, hörn och slutpunkt. Hörnen blir 90° (kan slås av med "Fri"). Avsluta genom att trycka på en anslutning, trycka på sista punkten igen eller trycka **Klar**. Välj Rör, Kanal eller Signal och sedan medium (framledning, retur, tilluft, frånluft …). |
| **Komponent** | Välj symbol i biblioteket och tryck i ritningen. Trycker du på en ledning infogas komponenten i den: röret delas vid symbolens anslutningar och symbolen riktas längs röret. Givare monteras med ett mätuttag. |
| **Pil** | *Flödespil*: tryck på en ledning. Tryck på pilen igen för att vända den. *Hänvisningspil*: tryck på startpunkten (t.ex. rörets ände) och sedan där pilen ska peka, och skriv text som "Till radiatorer plan 2". |
| **Text** | Fri text i ritningen. |
| **Ångra / Gör om** | Under pågående ledning tar Ångra bort senaste punkten. |

* Panorera och zooma med **två fingrar**. En tvåfingersgest lägger aldrig till någon ritpunkt, eftersom en punkt placeras först när fingret lyfts och bara om inget andra finger varit nedtryckt. Med mus: hjulet zoomar och du drar i tom yta för att panorera.
* Medan fingret är nere visar en blå ring och en etikett högst upp exakt vad som kommer att väljas, till exempel *"Ansluter till VS01-P01 · Utlopp"* eller *"Ny förgrening på Retur"*. Placeringen sker när du lyfter fingret, så du kan dra fingret till rätt punkt först.
* **Förgrening och korsning** skiljs åt både i bild och i data. En förgrening har en fylld punkt och en egen förgreningspunkt (`junction`) som ledningarna är kopplade till. Ledningar som bara korsar varandra har ingen koppling, och den undre ledningen ritas med ett avbrott vid korsningen. Signal- och mätledningar som ansluter mot ett rör blir ett mätuttag, som ritas som en ring.
* **Beteckningar**: Har bladet systemet VS01 och du skriver P01 föreslår appen VS01-P01. Kryssrutan "Systemprefix" styr detta, och raden "Sparas som" visar exakt vad som sparas. Du kan också skriva en helt fri beteckning.
* **Projekt och blad** (☰): flera projekt, flera namngivna blad per projekt, med system och rumsnummer per blad.
* **Apparatlista** (listikonen): uppdateras direkt när du byter namn. Tryck på en rad för att hoppa till komponenten.

## Spara, export och import

* Allt sparas automatiskt på telefonen efter varje ändring, i IndexedDB plus en reservkopia i localStorage. Ett halvritat rör sparas också, så du kan låsa telefonen mitt i en ledning.
* **Export** (dela-ikonen): PDF (A4/A3 liggande, ett eller alla blad), SVG, apparatlista som CSV (semikolonseparerad, UTF-8, öppnas direkt i Excel) och projektfil (`.styrdox.json`).
  * **Dela / Spara i Filer** öppnar iOS delningsmeny (Spara i Filer, AirDrop, Mail …).
  * **Ladda ned** sparar filen direkt (på datorn i Hämtade filer).
* **Importera projektfil** på datorn eller telefonen fortsätter arbetet med alla symboler, anslutningar och interna ID:n bevarade. Symboldefinitionerna följer med i projektfilen, så även egna symboler fungerar på en dator som saknar dem.

## Symboler och färger

Symbolerna följer svensk standard enligt:
- *Projektering av VVS-installationer*: tabell 7.1 (s. 7:10–7:12) och figur 2.44 (s. 2:39).
- *Fastighetsautomation*: givare enligt SS 32260 (fig. 5:15–5:16, s. 180–181), ställdon och ventiler (fig. 5:25–5:27, s. 186–187), spjäll (fig. 5:29, s. 192), flödesschema (fig. 5:4, s. 162) och luftbehandlingsaggregat (fig. 5:34–5:35, s. 198–199).

Kort om symbolerna:
- **Givare:** kon (▽) på skaft mot röret eller kanalen. Rumsgivare ritas utan skaft. Mätstorheten anges i beteckningen (GT, GP, GM, GF, GX).
- **Ventilställdon och spjällställdon:** ring på skaft, med "M" för elmotor.
- **Backventil:** tvåvägsventil där halvan på utloppssidan är ifylld.
- **Ventilationen:**
  - Till- och frånluftsfläkt (TF/FF): stor ring med triangel.
  - Frekvensomformare (FO).
  - Spjäll (SP): ruta med snett streck och vridpunkt. Varianter: med ställdon (ST), avstängningsspjäll, brandspjäll och VAV.
  - Luftfilter (LR), luftvärmare (LV, ⊕) och luftkylare (LK, ⊖). Värmare och kylare har röranslutningar för vattensidan.
  - Roterande värmeväxlare och plattvärmeväxlare som spänner över till- och frånluftssidan.
  - Ljuddämpare (LD), luftfuktare (LF) och intagsgaller (UD).
- **Rör:** pump, frekvensomformare, styrventil 2- och 3-vägs, avstängnings-, injusterings-, back- och säkerhetsventil, smutsfilter (SIL), värmeväxlare, avluftning, manometer och termometer. Dessutom ackumulatortank (TK), expansionskärl (EXP), kylmaskin (KY) och kylmedelkylare (KMK), efter driftkort S-81-8-006.
- **Proportioner:** följer driftkorten för Ånge kommunhus (S-81-8-001 och följande).
  - Roterande värmeväxlare (RVX) och plattvärmeväxlare (PVX) är höga delar som spänner över frånluftsraden (övre) och tilluftsraden (nedre), med 120 enheter mellan raderna.
  - Rotorn har motorring (M), ⊖/⊕, lameller och rotationspil.

**Typsnitt:** all text i ritningen ritas med ett eget enkelstreckstypsnitt i ISO 3098-stil (`js/isofont.js`), som liknar AutoCADs ISOCP. Texten består av linjer, så den ser likadan ut på skärmen, i SVG och i PDF och kräver inga fontfiler. I SVG följer texten med som `<title>`. Kanaler och rör ritas heldragna i mediets färg, som i driftkort.

**Färgstandard** (`MEDIA` i `js/model.js`). Fram och retur har samma färg, och riktningen visas med flödespilar.

| Rör | | Kanal | |
|---|---|---|---|
| Kallvatten | #42B4E6 | Uteluft | #42B4E6 |
| Köldbärare | #006699 | Tilluft | #B10043 |
| Värme primär | #800080 | Frånluft | #F1CD45 |
| Värme sekundär | #F1CD45 | Avluft | #63593D |
| Värmeåtervinning | #339999 | Evakuering | #9FA0A4 |
| Varmvatten (och VVC) | #B10043 | | |
| Köldmedium | #009530 | | |

**Kompletterande symboler** (`symbols/komplettering.js`), efter SWE-standardkomponenterna, ritade som platta linjesymboler:
- **Rör:** parpump, magnetventil 2/3-vägs, självverkande ventil 2/3-vägs, kompressor, varmvattenberedare (el/slinga/slinga och el), värmeväxlare för tappvarmvatten och energimätare (MQ).
- **Rum:** golv-/markvärme, konvektor, värmebaffel, belysning och vägg.
- **Ventilation:** elbatteri (ELV), DX-kylbatteri, kombibatteri, återvinningsbatteri, tvålägesspjäll med ställdon, spjäll med fjäderåtergång och brandspjäll med ställdon.
- **Givare:** ljusgivare och skymningsrelä.
- **Brandlarm:** rökdetektor, värmedetektor, larmknapp, larmdon (akustiskt och optiskt), brandlarmcentral och adressenhet.

**Flödespilar:** finns som triangel eller vinkel (›, flödesriktningsvisare).
- I en ledningsände ritas vinkeln utanför änden i ledningens färg, som i driftkorten.
- Mitt på en kanal ritas den vit.

**Platt utseende:** gränssnitt och symboler är helt platta, utan skuggor, toningar eller 3D.

## Lägga till egna symboler

Symbolerna är ren data och ligger separat från ritverktygets kod:

* `symbols/standard.js`: standardbiblioteket. Formatet beskrivs överst i filen.
* `symbols/styrdox.js`: lägg egna StyrDox-symboler här. Där finns ett exempel (Styrenhet DUC).

En symbol består av namn, kategori, beteckningsprefix, anslutningspunkter (typ `pipe`, `duct`, `signal` eller `tap`, med riktning) och enkla ritprimitiver (linje, cirkel, rektangel, polygon, båge, text). Samma definition används för skärm, SVG och PDF.
Höj `CACHE_VERSION` i `sw.js` när du ändrar någon fil, så hämtar installerade telefoner den nya versionen nästa gång de har nät.

## Filer

```
index.html             sidan
css/app.css            layout (stående, liggande, dator)
js/app.js              ritverktyg, gester, paneler, dialoger
js/model.js            datamodell: ledningar, anslutningar, förgreningar, infogning, apparatlista
js/render.js           ritning till primitiver och SVG
js/pdf.js              egen PDF-skrivare (vektor, åäö)
js/export.js           SVG/PDF/CSV/projektfil, delning och import
js/store.js            lagring (IndexedDB + reservkopia)
js/geom.js             geometri
symbols/*.js           symbolbibliotek
sw.js                  offline (service worker)
manifest.webmanifest   installationsdata
icons/                 appikoner
tools/serve.py         lokal testserver:  python tools/serve.py   →  http://localhost:5173
tools/make_icons.py    genererar ikonerna
```

## Testrapport för första versionen

### Testat på fysisk iPhone
**Ingenting.** Jag har inte haft tillgång till någon iPhone.

### Testat i simulator
Testerna gjordes i Chromium (Claude-appens inbyggda webbläsare) med iPhone-storlek 375 × 812 och emulerad pekskärm, mot en lokal server. Det är **inte** Safari/WebKit och inte iOS Simulator.

Genomfört och godkänt:

* Stående iPhone-format: skapade bladet *Undercentral* med system VS01 och rum U012 i projektpanelen. Ritade framledning och retur med Ledning-verktyget.
* Tryckte på framledningen → **Infoga komponent** → Pump. Röret delades i två ledningar kopplade till pumpens in- och utlopp, och pumpen riktades längs röret. Namndialogen föreslog P01, sparades som **VS01-P01**, och vyn (plats och zoom) var oförändrad efter Klar.
* Placerade en temperaturgivare (rör) på framledningen. Den blev **VS01-GT01** och kopplades med ett mätuttag.
* Lade till hänvisningspilen **"Till radiatorer"** fäst i framledningens ände.
* Flyttade pumpen genom att dra den. Båda rören följde med och behöll 90-gradershörn, och givarens uttag satt kvar.
* Bytte namn på pumpen till **VS01-P1A** genom att trycka på etiketten. Internt ID och rörkopplingar var oförändrade, och apparatlistan visade det nya namnet direkt.
* Simulerad tvåfingersgest (pekhändelser) i Ledning-verktyget: vyn zoomade och **ingen** ritpunkt lades till. Ett vanligt enfingertryck lade en punkt.
* Förgrening ger en förgreningspunkt i datan. En korsning ger ingen koppling och ritas med avbrott. Rotation 90° får rören att följa portarna. Differenstryckgivarens +uttag kopplas till röret.
* Omladdning: allt fanns kvar (IndexedDB).
* **Simulerat flygplansläge**: stängde av servern, laddade om appen (laddades från service workerns cache), gjorde en ändring, laddade om igen. Ändringen fanns kvar.
* Export: PDF:en har giltig struktur och visas korrekt i Chromes PDF-läsare. SVG:n tolkas utan fel och visar symboler, beteckningar, pilar, legend och namnruta. CSV:n har kolumnerna System, Rumsnummer, Beteckning, Komponenttyp, Kommentar, Blad och Internt ID. Exempel finns i `test-output/`.
* Projektfil: export → import via filväljaren gav identiska komponenter, ledningar, förgreningar och pilar, och de använda symbolerna fanns inbäddade.
* Liggande läge: verktygen flyttas till en kolumn till höger och ritningen ligger kvar i mitten vid vridning.
* Datorlayout med mus: fungerar.

### Återstår att verifiera på riktig iPhone
* Lägga till på hemskärmen och öppna i fristående läge (ikon, statusfält, safe areas runt notch och hemindikator).
* Att tangentbordet öppnas automatiskt direkt efter placering, och att textfältet och **Klar** ligger synliga ovanför iOS-tangentbordet. Positioneringen bygger på `visualViewport` och kan bara bekräftas på riktig iOS.
* Riktig nyp-zoom och tvåfingerspanorering i Safari samt träffsäkerhet med finger.
* Riktigt flygplansläge, låsa och låsa upp mitt i arbetet, och att iOS inte rensar lagringen.
* Delningsmenyn: **Spara i Filer** för PDF, SVG, CSV och projektfil. Import av `.json` från appen Filer.
* PDF-utskrift och visning i iOS och Adobe Reader.
* Att arbeta vidare på datorn med en projektfil som skapats på iPhone.
