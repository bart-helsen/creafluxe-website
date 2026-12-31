# Creafluxe website (versie 2)

Statische website in HTML, CSS en JavaScript, met PHP voor de formulieren en de materiaalstalen. Geen externe diensten en geen cookies: werkt op gewone gedeelde hosting zoals EasyHost.

## Opbouw

Korte homepage die doorverwijst, en per taak een eigen pagina:

| Pagina | Wat |
| --- | --- |
| `index.html` | Home: hero met snijplan-animatie, drie vertrekpunten, werkwijze, link naar de technieken, realisaties, over mij, contact |
| `realisaties.html` | Wat al gemaakt is, met per stuk een knop "Zoiets voor mij" die de aanvraag start |
| `atelier.html` | Eigen idee: uitleg, offerteaanvraag in vijf stappen met samenvatting, veelgestelde vragen |
| `samenstellen.html` | Overzicht van de drie samenstellers |
| `webshop.html` | **Verborgen** (geen links, `noindex`): bestaande producten personaliseren. Zie "Webshop terug aanzetten" |
| `doos.html` | Samensteller doos (2D + 3D voorbeeld) |
| `organizer-wand.html` | Samensteller organizer-wand: grootte van de wand, maten en aantal bakjes, live indeling |
| `ladeverdeler.html` | Samensteller ladeverdeler: maat van de lade en wat erin moet, automatische indeling die de klant zelf aanpast |
| `materialen.html` | Technieken met animaties, overzicht per materiaal, stalen uit de admin-app |
| `ontwerpgids.html` | Gids voor wie voor het eerst een bestand maakt, met sjabloon om te downloaden |
| `voorwaarden.html` | Verkoopsvoorwaarden (eerste ontwerp, laten nakijken voor de site live gaat) |
| `src/partials/eu-garantie.html` | Officiële Europese kennisgeving over de wettelijke garantie, op `voorwaarden.html` en bij elk formulier. De afbeelding komt van de Europese Commissie: niet aanpassen |
| `privacy.html`, `bedankt.html` | Privacyverklaring en bedankpagina (zonder JavaScript) |
| `404.html` | Foutpagina voor een adres dat niet bestaat (`ErrorDocument` in `.htaccess`) |

## Pagina's aanpassen

De `.html`-bestanden in de hoofdmap zijn **gegenereerd**. Pas de inhoud aan in `src/pages/<naam>.html` en draai daarna:

```powershell
python tools/build.py
```

Dat script (gewone Python 3, geen pakketten) zet rond elke pagina dezelfde kop, het menu en de footer. Menu en footer staan bovenaan in `tools/build.py`. Herbruikte stukken staan in `src/partials/` (snijplan van de hero, de vier techniek-animaties, de spamvelden van een formulier). Verhoog `VERSION` in `tools/build.py` als je CSS of JavaScript wijzigt, zodat browsers de nieuwe bestanden ophalen.

### Foto's

Zet een nieuwe foto als JPG in `assets/img/` of `assets/img/realisaties/` en draai `python tools/photos.py` (heeft Pillow nodig: `pip install pillow`), daarna `python tools/build.py`. Het eerste script maakt kleinere WebP-versies naast de JPG; het tweede zet ze in de pagina, zodat de browser de kleinste kiest die nog scherp is. In een pagina voeg je een foto toe met `{{foto: bestand | alt-tekst | breedte op het scherm | klasse}}`.

### Gedeelde links

Deelt iemand een pagina via WhatsApp, Facebook of LinkedIn, dan verschijnt een beeld van 1200 × 630 uit `assets/img/delen/`. Standaard is dat `creafluxe.jpg`; een pagina krijgt een eigen beeld met `image:` in het instellingenblok.

## Bestanden

| Pad | Wat |
| --- | --- |
| `assets/css/style.css` | Alle opmaak, volgens het Creafluxe design system (inhoudstafel bovenaan het bestand) |
| `assets/js/main.js` | Menu, animaties bij het scrollen, uploadvakken, versturen van de formulieren |
| `assets/js/aanvraag.js` | Atelier: verdeelt het formulier in vijf stappen, met samenvatting |
| `assets/data/realisaties.json` | De realisaties: pagina, startpagina en keuze in het formulier |
| `assets/js/webshop.js` | Toont de producten, filter, productvenster met personalisatie |
| `assets/data/producten.json` | Producten van de webshop die nog niet in de Catalogus van de admin-app staan |
| `php/producten.php`, `php/producten-common.php`, `php/product-foto.php` | Producten uit de Catalogus van de admin-app (met prijs, opties en foto) plus `producten.json`, met cache |
| `assets/js/configurator-box.js`, `box-3d.js` | Samensteller doos (2D + 3D voorbeeld): doos met deksel of boek |
| `assets/js/configurator-organizer.js` | Samensteller organizer-wand: hangt de bakjes op het raster zoals de generator dat doet |
| `assets/js/drawer/` | Ladeverdeler: indeling, tekening en aanpassingen. **Kopie** van `product-tools/drawer-organizer/configurator` (`settings.js`, `kinds.js`, `planner.js`, `glyphs.js`, `app.js`): pas ze daar aan en kopieer ze naar hier |
| `assets/js/configurator-drawer.js` | Ladeverdeler: versturen van de aanvraag |
| `assets/js/materialen.js` | Laadt de stalen en toont ze (filter, detailvenster, zoom) |
| `assets/downloads/creafluxe-sjabloon.svg` | Sjabloon 600 × 305 mm met lagen voor snijden, lijngraveren en vlakgraveren |
| `php/aanvraag.php` | Verwerkt alle formulieren: admin-app, e-mail naar jou, bevestiging naar de klant |
| `php/box.php`, `php/organizing-wall.php`, `php/drawer-organizer.php` | Controleren de keuzes van een samensteller en zetten ze in woorden |
| `php/materialen.php`, `php/materiaal-foto.php`, `php/materialen-common.php` | Stalen en foto's uit de admin-app, met cache |
| `private/config.example.php` | Voorbeeld van de instellingen; kopieer naar `private/config.php` |

## Aanvragen en bestellingen

Elk formulier post naar `php/aanvraag.php`. Dat script:

1. controleert de invoer en houdt spam tegen;
2. stuurt de aanvraag naar de admin-app (`intake_url`), als `intake_key` is ingevuld;
3. mailt de aanvraag altijd naar **offerte@creafluxe.be** (`notify_to`), met de bestanden van de klant en een bijlage `aanvraag.json` met dezelfde aanvraag in een vaste vorm (soort, klant, levering, product, configuratie, bestandsnamen), zodat de admin-app ze uit die mailbox kan oppikken;
4. stuurt de klant een bevestiging.

Leest de admin-app de mailbox offerte@ uit, laat `intake_key` dan leeg. Anders komt elke aanvraag twee keer binnen.

Soorten aanvragen (`kind` in `aanvraag.json`): `atelier`, `webshop`, `box`, `organizing-wall`, `drawer-organizer`.

- **Atelier**: vijf stappen (idee, maat, ontwerp, timing, versturen). `details` in `aanvraag.json` bevat `start` (soort vraag), `example` (gekozen realisatie), `size`, `quantity`, `personalText`, `neededBy` en `budget`. Zo zie je later welke stukken vaak gevraagd worden. De keuzelijsten staan in `src/pages/atelier.html` en in `START_LABELS` / `BUDGET_LABELS` (`php/aanvraag.php`): pas ze op beide plaatsen aan. Zonder JavaScript staan de stappen onder elkaar.
- **Webshop**: geen winkelmandje en geen online betaling. De klant stuurt een bestelling door; jij bevestigt met prijs, voorbeeld en betaalgegevens.
- **Organizer-wand**: de mail bevat `organizer-wand-config.py.txt` met `WALL_W`, `WALL_H`, `BOXES` en `LAYOUT`, klaar om in `product-tools/organizing-wall/generator/config.py` te plakken. De admin-app kent dit product nog niet (strikt schema), dus naar de intake gaat enkel de beschrijving in tekst.
- **Ladeverdeler**: de mail bevat `lade-<klant>.json`, klaar voor `python generate.py --config lade-<klant>.json` in `product-tools/drawer-organizer/generator`. Je kunt het bestand ook openen op de pagina daar om de indeling nog aan te passen. Maten, grenzen en materialen staan in `assets/js/drawer/settings.js`; PHP leest hetzelfde bestand. Ook dit product gaat enkel als tekst naar de intake.
- **Doos**: `configuratie-doos.json` in de mail, `configuration` naar de intake. Model `style`: `classic` of `book`. Het boek heeft geen `lid` en `feet`, `lidSide` is de kant van de rug en `lock` de sluiting (`elastic`, `strap` of `none`; standaard het elastiek). Het boek heeft houten kaften en een rug van stof als scharnier (`clothbook.py` van de generator). De maten in `BOOK` (JavaScript, 2D en 3D) volgen zijn `config.py`; het riempje vraagt minstens 150 mm van rug tot voorrand (`STRAP_MIN` / `BOX_STRAP_MIN`). `textPosition` (`top`, `middle`, `bottom`) is de plaats van naam en datum, `font` het lettertype: dezelfde lijst staat in `FONTS` (`configurator-box.js`), `BOX_FONTS` (`php/box.php`), `decor.py` van de generator en de admin-app. De bestanden staan in `assets/fonts` (vrij te gebruiken, licenties erbij). Het oude adres `herinneringsdoos.html` verwijst door naar `doos.html` (`.htaccess`).

## Realisaties

Alles staat in `assets/data/realisaties.json`; draai daarna `python tools/build.py`. Per stuk: `id`, `name`, `tag`, `text`, `material`, `image` (960 × 720), `alt`, en optioneel `price` (toont "Vanaf € … per stuk incl. btw") of `priceText` (eigen tekst voor de prijs, ook incl. btw), `link` (extra link) en `home` (ook op de startpagina). Met `"show": false` verdwijnt een stuk van de site en uit het formulier. De heupfles met leeuw en de kaarthouder met zeilschip staan zo klaar tot de licentie van de tekeningen nagekeken is.

`atelier.html?zoals=<id>#aanvraag` opent de aanvraag met dat stuk al gekozen.

## Webshop terug aanzetten

De webshop blijft werken op `webshop.html`, maar er wijst niets naartoe. Terug aanzetten: haal in `tools/build.py` het `#` weg voor de regel van de webshop in `NAV` en zet de link in de footer, maak `LEAVE_OUT` in `tools/package.py` leeg, verwijder de regel `head: … noindex` in `src/pages/webshop.html` en draai `python tools/build.py`.

## Producten van de webshop

De webshop toont eerst de producten uit de **Catalogus** van de admin-app: elk product dat *Actief* is en waarbij **Tonen in de webshop** aanstaat. Naam, omschrijving, basisprijs (incl. btw), de opties (materiaal, maat, stijl, ontwerp, met hun meerprijs) en de hoofdfoto komen uit de admin-app; het veld *Filter / categorie* wordt de categorie op de site (leeg: "Producten"). De SKU is de id op de site, dus `webshop.html#408-001-11` opent dat product. De lijst wordt 5 minuten bewaard: een wijziging in de admin-app staat dus binnen 5 minuten online. Is de admin-app onbereikbaar, dan gebruikt de site de laatste goede lijst (tot een week oud), of anders enkel `producten.json`.

Daarna volgen de producten uit `assets/data/producten.json`, voor wat nog niet in de Catalogus staat. Bewerk dat bestand zo: Per product: `id`, `name`, `category`, `text`, optioneel `price` (euro per stuk; zonder prijs toont de site "Prijs op aanvraag"), optioneel `image` (foto 4:3, bv. `assets/img/producten/doosje.jpg`) en `personalise` (`"text"`, `"file"` of allebei). Zonder foto toont de site een lijntekening (`art`, getekend in `assets/js/webshop.js`). Een product uit de Catalogus zonder foto krijgt een lijntekening die bij de naam past.

Bij een bestelling controleert `php/aanvraag.php` het product en de gekozen opties tegen dezelfde lijst; de mail en `aanvraag.json` vermelden de SKU, de opties en de prijs per stuk.

## Materialen (stalen uit de admin-app)

De foto's van de materialen beheer je in de admin-app (Materialen, bij *Stalen & bewerkingen*). Zet daar **Toon op de website** aan en ze verschijnen op `materialen.html`. De namen op de site (vlakgraveren, fotograveren, lijngraveren, snijden; MDF en acryl) staan in `assets/js/materialen.js`: de admin-app gebruikt de namen van de lasersoftware. `php/materiaal-foto.php` verkleint de foto's en heeft daarvoor de PHP-extensie `gd` nodig; zonder `gd` krijgt de bezoeker de originelen van meer dan 1 MB. De admin-app staat standaard op `https://admin.creafluxe.be`; pas dat aan met `admin_url` in `private/config.php` of de variabele `ADMIN_URL`.

## Online zetten (easyhost)

1. Draai `python tools/package.py --eerste-keer` voor de eerste keer, daarna `python tools/package.py`. Dat bouwt de pagina's en maakt `creafluxe-website.zip` naast deze map. Zonder `--eerste-keer` zit `private/config.php` er niet in, zodat de instellingen op de server blijven staan.
2. Neem een kopie van de huidige site en pak de zip uit in de webroot. Let op de verborgen bestanden `.htaccess` en `.user.ini`.
3. PHP 8.1 of nieuwer (easyhost: 8.4), met `curl`, `fileinfo`, `gd` en `mbstring`. De postvakken offerte@ en noreply@ moeten bestaan.
4. Stuur een testaanvraag vanaf het atelier en de drie samenstellers.

`.htaccess` stuurt de adressen van de oude site door, laat elke pagina ook zonder `.html` werken, dwingt https af en zet de beveiligingsheaders. De webshop zit niet in de zip (`LEAVE_OUT` in `tools/package.py`); `webshop.html` stuurt daar door naar de realisaties. `.user.ini` geeft plaats aan bestanden tot samen 15 MB. Adres, telefoon, mail en sociale media staan op één plaats: `COMPANY` in `tools/build.py`. Ze komen in de footer, in het contactblok op de homepage en in de bedrijfsgegevens voor Google (JSON-LD, enkel op de homepage).

`tools/build.py` maakt ook `sitemap.xml`; `robots.txt` verwijst ernaar. Een pagina met `noindex` of met `sitemap: no` in het instellingenblok komt er niet in. Dien `https://creafluxe.be/sitemap.xml` na het online zetten in bij Google Search Console.

De testsite op Railway (`Dockerfile`, test.creafluxe.be) werkt zoals voorheen; daar is geen mailserver, dus versturen geeft er een foutmelding.

## Lokaal bekijken

```powershell
php -S localhost:8080
```

## Nog te doen

- **Producten**: echte foto's, prijzen en beschrijvingen in `assets/data/producten.json`. Enkel "Gepersonaliseerd doosje, € 35" komt van de huidige site; de andere producten zijn afgeleid van de categorieën en voorbeelden daar.
- **Teksten nakijken**: materialentabel (o.a. PVC, karton en steen), ontwerpgids (snijlijn ca. 0,2 mm, marge 2 mm, 100 pixels per cm voor foto's), veelgestelde vragen in het atelier, "binnen twee werkdagen", privacyverklaring, verkoopsvoorwaarden.
- Een echte foto van het atelier op de homepage; nu staat er een foto uit de laser (`assets/img/in-de-laser.jpg`).
- Admin-app: `organizing-wall`, `drawer-organizer` en webshop-bestellingen als eigen soort opnemen, en `aanvraag.json` uit de mailbox offerte@ inlezen.
- Design system: de extra tokens bovenaan `style.css` (lijnkleuren, tussenmaten, oranje op donker, foutkleur) eventueel toevoegen.
