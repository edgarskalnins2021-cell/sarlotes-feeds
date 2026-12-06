# Šarlotes audumi – cenu salīdzināšanas XML faili

Katru stundu (6:17–21:17 pēc Latvijas laika) GitHub automātiski nolasa preces
no Shopify, pārrēķina un vienā reizē uzbūvē astoņpadsmit failus (četri Latvijas cenu salīdzinātājiem, viens Igaunijai,
viens Lietuvai, vienpadsmit Google Merchant Center – Latvijai latviski, Igaunijai un Lietuvai angliski, astoņām
charlottesfabric.com valstīm angliski – un viena Google Ads dinamiskā remarketinga plūsma latviski), kā arī piegādes
datus no Shopify (3 faili: panelis, JSON, CSV):

| Fails | Kam | Adrese |
|---|---|---|
| `salidzini.xml` | Salidzini.lv (nolasa 08–12, 12–13, 15–16, 18–19) | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/salidzini.xml |
| `kurpirkt.xml` | Kurpirkt.lv (`manufacturer`, `category`, `category_full` ar ">", `delivery_cost_riga`, `used` 0/1) | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/kurpirkt.xml |
| `ceno.xml` | Ceno.lv (skat. sadaļu "Ceno.lv") | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/ceno.xml |
| `cenueksperts.xml` | Cenueksperts.lv (skat. sadaļu "Cenueksperts.lv") | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/cenueksperts.xml |
| `hindee.xml` | Hind.ee, Igaunija (skat. sadaļu "Hind.ee") | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/hindee.xml |
| `kaina24.xml` | Kaina24.lt, Lietuva (skat. sadaļu "Kaina24.lt") | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/kaina24.xml |
| `google-lv.xml.gz` | Google Merchant Center, Latvija, latviešu valodā (skat. sadaļu "Google") – vēl nav pieslēgts | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/google-lv.xml.gz |
| `google-ee-en.xml.gz` | Google Merchant Center, Igaunija, angliski (sharlottekangad.ee/en) – savs konts (5924842013) | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/google-ee-en.xml.gz |
| `google-lt-en.xml.gz` | Google Merchant Center, Lietuva, angliski (sarlotesaudiniai.lt/en) – savs konts (5902483950) | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/google-lt-en.xml.gz |
| `google-com-at.xml.gz` … `google-com-gr.xml.gz` | Google Merchant Center, charlottesfabric.com angliski – viens konts "Charlotte's Fabric" (548792647), katrai valstij savs fails: `at`, `be`, `nl`, `ie`, `it`, `es`, `sk`, `gr` (skat. sadaļu "charlottesfabric.com") | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/google-com-at.xml.gz (u.c.) |
| `google-ads-custom-lv.csv` | Google Ads dinamiskā remarketinga plūsma "Pielāgoti" (Custom), latviski (skat. sadaļu "Google Ads Custom") – vēl nav pieslēgts | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/google-ads-custom-lv.csv |
| `google-lv-papildu.tsv` | Google Merchant Center LV konts (342375638), kura preces sūta Shopify Google & YouTube lietotne – papildu plūsma: metrā grieztajām precēm atgriešanas izņēmums (skat. sadaļu "Google LV papildu plūsma") | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/google-lv-papildu.tsv |
| `piegade.html`, `piegade.json`, `piegade.csv` | Piegādes cenas un dienas no Shopify: informācijas panelis, dati citām sistēmām, tabula Excel (skat. sadaļu "Piegādes dati") | https://edgarskalnins2021-cell.github.io/sarlotes-feeds/piegade.html |

Grafiks GitHub pusē mēdz kavēties; vajadzības gadījumā: **Actions → Salidzini XML → Run workflow**.

Drošības noteikumi: ja Shopify īslaicīgi neatbild, skripts mēģina vēlreiz; ja preču ir aizdomīgi maz
(zem 100 vai uz pusi mazāk nekā iepriekš – arī Ceno failā atsevišķi), netiek izvietots neviens fails un
publiski paliek iepriekšējā versija. Ja neizdodas tikai Igaunijas vai Lietuvas fails, Latvijas faili tiek
izvietoti, bet `hindee.xml` / `kaina24.xml` / `google-*.xml.gz` paliek iepriekšējā versija (arī tad, ja iepriekšējais
`stats.json` nav nolasāms; preču skaitu ņem no paša faila). Ja iepriekšējo publikāciju (`stats.json` vai pārņemamo failu)
nevar nolasīt tīkla vai servera kļūdas dēļ, izvietošana nenotiek vispār – citādi nedarbotos krituma pārbaude un fails
varētu pazust; ja iepriekšējās `stats.json` nav (404, pirmā publicēšana), turpina bez krituma pārbaudes. Pēc izvietošanas darbs `verify` nolasa visus publiskos XML
(HTTP 200, derīgs XML, preču skaits sakrīt ar `stats.json`). Reizi nedēļā (pirmdienas rītā)
tiek ierakstīts `status/last-run.json`, lai GitHub neatslēgtu grafiku 60 dienu neaktivitātes dēļ.

## Ko fails dara

| Noteikums | Kā |
|---|---|
| Metrā tirgotās preces (tags `decimal`) | cena × 10 (par 1 m), atlikums ÷ 10 (metros), nosaukumā "(cena par 1 m)" |
| Atlikumā mazāk par 1 m | nerāda |
| 0 atlikums / atlikums netiek uzskaitīts | nerāda (izņemot apdrukas preces, skat. zemāk) |
| Dāvanu kartes, digitālās preces, 0 € | nerāda |
| Apdrukas preces (tips `Customizer`, `CONFIG.madeToOrder`; Edgars 21.11.2026) | rāda; izgatavo pēc pasūtījuma – atlikums netiek likts (tukšs), piegādes termiņam pieskaita izgatavošanu 1–2 d.d. (Salidzini/Ceno 3 + 2 = 5 d., Cēsīs 0 + 2 = 2 d., Hind.ee/Kaina24 5 + 2 = 7 d., Google apstrāde 1–3 d.); nerāda tikai, ja Shopify variantu pasūtīt neļauj (uzskaitīts, 0, DENY) |
| Apdrukas preces ar vienu maketa bildi visām krāsām (`CONFIG.apparel.mergeOneImage`; Edgars 21.11.2026) | cenu portālos **viens ieraksts produktam**: "T-krekls “Auseklis” (12 krāsas, XXS-4XL)", bērniem "(6 krāsas, 2-12 g.)"; krāsu skaits un izmēri – no variantiem katrā palaidienā; saite un Salidzini `<color>` – baltā krāsa (maketi ir balti krekli; ja baltas nav – pirmā krāsa bez `<color>`), tās lētākais izmērs; ja nosaukumā nav preces veida – priekšā "T-krekls ar apdruku". Hind.ee / Kaina24 – "(12 värvi, …)" / "(12 spalvų, …)". Kad krāsām Shopify ir savas bildes, automātiski atpakaļ uz ierakstu katrai krāsai. Tags `viens-ieraksts` – viens ieraksts arī ar dažādām bildēm. Google failos – katrs variants kā līdz šim |
| Tehniskās opcijas portālu nosaukumos (`CONFIG.apparel.hiddenOptions`; Edgars 21.11.2026) | TeeInBlue "Available Product" ("Priekšauts ar Tavu apdruku-tumši zaļš") nosaukumā netiek likta; krāsa netiek atkārtota, ja tā jau ir produkta nosaukumā ("Priekšauts tumši zaļš “Grila boss”"). Shopify produktā un Google failos nekas nemainās |
| Apģērbi (tipi `Customizer`, `Apģērbi`; `CONFIG.apparel`; Edgars 21.11.2026) | cenu portālos viens ieraksts katrai krāsai (visi izmēri kopā; saite uz lētāko, tad pirmo izmēru; nosaukumā bez izmēra; atlikums – tā izmēra); Google failos katrs izmērs atsevišķi. Kategorija: Shopify Google Shopping lauki (custom_label_0/1, piem. "Gatavie izstrādājumi un apdruka >> Bērnu T-krekli"); ja to nav – pēc nosaukuma "Gatavie izstrādājumi un apdruka >> T-krekli / Džemperi / Priekšauti / Auduma maisiņi". Hind.ee un Kaina24 – igauniski / lietuviski (`apparelCategories`; ja LV kategorijas kartē nav – pēc nosaukuma, nekad vispārīgā šūšanas kategorija). Zīmols SOL'S / RTP Apparel – no nosaukuma |
| Minimālā cena | nav (`minPrice: 0`); ja vajag, var iestatīt, piem. 3 € – metrā tirgotajām precēm tiek salīdzināta 1 m cena |
| Vienāds nosaukums divreiz | rāda vienu reizi |
| Nosaukumā "ar defektu", "bojāts", "lietots", "demo" | `<used>1</used>` (Salidzini prasība) |
| Nosaukumā "pēdējais gabaliņš 50cm", "-neatjaunot" | "gabals 50 cm", piezīme tiek izņemta |
| Domuzīme "–" (nosaukumos, variantos, aprakstos; visos failos, arī Hind.ee, Kaina24, Google) | "-" (veikala stils kopš 18.11.2026); produkta un varianta nosaukumu atdala " - " |
| Kategorija | Google Shopping lauki, piem. "Audumi >> Kokvilnas audumi"; bez tiem – tips + konkrētākais tags (SEO tagi, kas ir vairāk nekā pusei tipa preču, netiek ņemti) |
| Kategoriju nosaukumi tikai Salidzini un Kurpirkt (`portalCategoryNames`, Edgara apstiprinājums 20.11.2026) | "Dzija >> Vilnas un dzīvnieku šķiedru dzija" → "Dzija >> Vilnas dzijas"; "Šūšanas materiāli >> Citi šūšanas materiāli" → "Šūšanas materiāli >> Polsteri" (tikai precēm ar "polster" nosaukumā). Shopify lauki, Ceno, Cenueksperts, Google, Hind.ee, Kaina24 – bez izmaiņām |
| Apdrukas preču kategorijas Salidzini, Kurpirkt un Ceno (`PRINT_CATEGORIES` → `portalCategoryNames` un `ceno.categoryNames`, Edgara apstiprinājums 21.11.2026; pamatojums `visas_preces/kategorijas_apdruka/GALA_IETEIKUMS.md`) | Pēc pasūtījuma izgatavotie (`madeToOrder`): T-krekli → "Apģērbu apdruka >> T-kreklu apdruka", Bērnu T-krekli → "Apģērbu apdruka >> T-kreklu apdruka bērniem", Džemperi → "Apģērbu apdruka >> Džemperu apdruka"; Apdrukas paneļi → "Gatavie izstrādājumi un apdruka >> Auduma apdruka". SOL'S/RTP sagataves (ar atlikumu), priekšauti, maisiņi, krūzes – bez izmaiņām. Ceno rāda tikai pēdējo līmeni. Cenueksperts, Google, Hind.ee, Kaina24 – bez izmaiņām |
| Hind.ee / Kaina24: neiztulkotas preces (`hindee/kaina24.sameNameTypes`, Edgars 26.11.2026) | prece, kuras igauņu / lietuviešu nosaukums vēl sakrīt ar latvisko (nav iztulkota), netiek sūtīta (izlaista "nav iztulkots"); tiklīdz iztulkota – nākamajā palaidienā tiek iekļauta ar pareizo nosaukumu. Iemesls: Hind.ee / Kaina24 paņem pirmo saņemto nosaukumu un to vairs nemaina. Izņēmumi – tipi ar vienādu nosaukumu visās valodās (Žurnāli) un produkti, kuru nosaukums attiecīgajā valodā ir tieši tāds pats (`sameNameProducts`; Kaina24: "Organza - balta") |
| Hind.ee / Kaina24 kategorija ne-apģērbiem pēc LV kategorijas (`hindee/kaina24.lvCategories`, 21.11.2026) | Pirms EE/LT veikala Shopify tipa: Priekšauti (arī SOL'S GALA ar tipu "Auduma maisiņi") → Põlled / Prijuostės; Krūzes → Kruusid / Puodeliai; Apdrukas paneļi (latvisks tips "Audums") → Kangatrükk / Spauda ant audinio |
| Zīmols | tikai īsti zīmoli (SCHMETZ, Milward, Prym, DROPS, Alize u.c.) |
| EAN | tikai derīgi kodi (automātiski ģenerētie netiek likti) |
| Piegāde | 3,30 € (Omniva), 0 € no 70 €; tikai kurjers – 11,90 € / 15,90 € virs 3 kg; 3 dienas; veikalā Cēsīs – šodien (Salidzini rāda "0d" un zaļo "Ātra piegāde") |
| Kopīgs ieraksts tikai Kurpirkt (`kurpirktCombined`, Edgara lēmumi 21.11.2026: tests ar DROPS Air, tad visas dzijas) | `kurpirkt.xml` sākumā papildus viens ieraksts katram Shopify tipa "Dzija" produktam (`productTypes`, var arī `productIds`) ar visām krāsām, piem. "Dzijas DROPS Air - 50 g / 150 m (19 krāsas)": saite uz produkta lapu bez `?variant`, produkta galvenā bilde, atlikums – visu krāsu kopā. Krāsu ieraksti paliek. Tikai, ja failā ir ≥ 2 krāsas, produkta vienīgā opcija ir "Krāsa"/"Color" (`colourOption`; ne "Krāsa un svars", "Tonis") un visām krāsām vienāda cena un kategorija. Pārējie faili bez izmaiņām (Salidzini un Ceno noteikumi aizliedz vienu preci norādīt vairākas reizes). Kurpirkt preču skaits, kopīgo skaits un izlaišanas iemesli – `stats.json` laukā `kurpirkt` |

Visi skaitļi ir `feed-core.mjs` augšā, blokā `CONFIG` (piem. `minPrice: 0`).

## Ceno.lv (`ceno.xml`)

Tās pašas preces kā Salidzini/Kurpirkt failos (`buildItems`), ar Ceno pielāgojumiem (`toCenoXml`, `CONFIG.ceno`).
Formāts pēc https://ceno.lv/pages/xml-file (pārbaudīts 08.11.2026). Ceno datus atjauno reizi dienā.
Cenas un atlikumi jau ir pārrēķināti uz pārdošanas vienību, otrreiz netiek pārrēķināti.

| Tags | No kurienes |
|---|---|
| `name` | produkta + varianta nosaukums; metrā tirgotajām "(cena par 1 m)" – saīsinot nosaukumu, šī norāde paliek |
| `link` | preces saite, variantiem ar `?variant=` |
| `price` | cena, ko pircējs maksā, EUR ar PVN; metrā tirgotajām par 1 m (arī akcijas precēm) |
| `price_sale` | netiek likts (`salePrice: false`): Ceno kartiņā rāda tikai `price`, tāpēc akcijas cena jāliek tur |
| `image` | varianta attēls, citādi produkta attēls; bez attēla prece netiek iekļauta |
| `manufacturer` | tikai īsti zīmoli (tie paši noteikumi kā Salidzini) |
| `model` | netiek likts – SKU ir piegādātāja iekšējie kodi, nevis modelis |
| `ean` | tikai derīgi kodi |
| `category`, `category_full` | tā pati kategorija kā Salidzini, atdalītājs " > " |
| `category_link` | tikai veikalā publicēta kolekcija, kurā prece ir un kuras nosaukums sakrīt ar kategoriju; citādi nav |
| `in_stock` | atlikums pilnās pārdošanas vienībās (metrā tirgotajām – pilni metri, uz leju) |
| `used` | `0`; preces ar defektu / demo / lietotas Ceno failā 1. versijā netiek iekļautas |
| `delivery_omniva` | 3,30 €, 0 € ja vienas vienības cena ≥ 70 €; tukšs, ja "tikai kurjers" vai > 30 kg |
| `delivery_dpd_paku_bode` | 4,99 € (DPD Pickup pakomāts); tukšs, ja "tikai kurjers" vai > 30 kg |
| `delivery_cost_riga`, `delivery_latvija` | Ceno: "maksimālā piegādes cena" – dārgākais šai precei pieejamais veids (kurjers 11,90 € / 15,90 € virs 3 kg) |
| `delivery_latvijas_pasts`, `delivery_pasta_stacija`, `delivery_circlek`, `delivery_venipak` | netiek piedāvāti – tukšs tags (Ceno prasība); tāpat `delivery_omniva`/`delivery_dpd_paku_bode` precēm "tikai kurjers" |
| `delivery_days_riga`, `delivery_days_latvija` | 3 ("1–3 darba dienas") |

Svars: Shopify svars metrā tirgotajām precēm ir par 0,1 m (piem. kokvilna 20 g), tāpēc 1 m = svars × 10.
Ceno faktu skaits un izlaišanas iemesli – `stats.json` laukā `ceno` (`items` laukā paliek Salidzini/Kurpirkt skaits).

## Cenueksperts.lv (`cenueksperts.xml`)

Formāts pēc Cenueksperts parauga (https://static.guenstiger.de/download/productfileexample.xml, saite no
https://w.cenueksperts.lv/buj): `<DataFeeds><item_data>…`. Tās pašas preces un cenas kā pārējos failos.

| Tags | No kurienes |
|---|---|
| `item_unique_id` | Shopify varianta ID (nemainīgs) |
| `item_manufacturer`, `item_upc` | zīmols un derīgs EAN (kā Salidzini); tukšus neliek |
| `item_name`, `item_page_url`, `item_image_url`, `item_price` | kā Salidzini (metrā tirgotajām – cena par 1 m, "(cena par 1 m)") |
| `item_category` | kategorija ar " / " |
| `item_short_desc` | produkta apraksts no Shopify (bez HTML, līdz 500 zīmēm); bez apraksta prece netiek iekļauta (obligāts lauks) |
| `item_inventory`, `item_condition` | `AVAILABLE`, `New` (failā ir tikai preces noliktavā; ar defektu / demo netiek iekļautas) |
| `item_shipping_charge` | lētākā piegāde Latvijā: 3,30 € (0 € no 70 €), "tikai kurjers" – 11,90 € / 15,90 € |

## Hind.ee (`hindee.xml`, Igaunija)

Igaunijas veikals https://sharlottekangad.ee. Formāts – Hind.ee oficiālais paraugs https://www.hind.ee/xml/example.xml
(lapā nav saites, bet fails ir; pārbaudīts 09.11.2026). Tas ir tieši tāds pats kā Kaina24 – abi portāli pieder
UAB Elektroninės prekybos centras –, tāpēc abiem failiem ir kopīgs kods (`localizeItems` + `toProductsXml`).

Preces – tās pašas kā Latvijas failos (`buildItems`: atlikums, metrā tirgotās, zem 1 m nerāda, apģērbiem viens ieraksts krāsai),
bet teksti un cena – no Igaunijas veikala publiskā `/products.json` (igauņu valodā, Igaunijas cena ar Igaunijas PVN).
Lauki – kā tabulā sadaļā "Kaina24.lt", ar šīm atšķirībām:

| Tags | Igaunijā |
|---|---|
| `title` | igauņu nosaukums; metrā tirgotajām "(hind 1 m kohta)"; "viimane tükk 50cm" → "tükk 50 cm" |
| `price` | Igaunijas cena (piem. 0,40 € par 0,1 m → 4,00 €) |
| `product_url` | `https://sharlottekangad.ee/products/<igauņu adrese>` |
| `category_name` | igauņu tips (piem. "Kangas", "Lõng"); bez tipa – pēc LV kategorijas; citādi "Õmblus- ja käsitöötarbed" |
| `delivery` | kuller 15,90 €, pakiautomaat (Omniva) 5,99 €, 5 darba dienas (veikala Igaunijas preču lapās "Eeldatav tarneaeg" ir par 2 darba dienām vēlāk nekā Latvijā) |

Nerāda: preces ar defektu / demo / lietotas, bez attēla, kuru nav Igaunijas veikalā. Bezmaksas piegādes slieksnis
Igaunijā nav. Drošība: ja preču ir zem 100, uz pusi mazāk nekā iepriekš vai vairāk nekā puse nosaukumu sakrīt ar
latviešu nosaukumiem, publiski paliek iepriekšējā `hindee.xml` versija.

## Kaina24.lt (`kaina24.xml`, Lietuva)

Lietuvas veikals https://sarlotesaudiniai.lt. Formāts – Kaina24 oficiālais paraugs https://www.kaina24.lt/xml/example.xml
(pārbaudīts 09.11.2026): `<products><product id="…">`. Kaina24 un Hind.ee ir viens uzņēmums (UAB Elektroninės prekybos
centras). Preces un drošības noteikumi – tāpat kā Hind.ee (kopīgās funkcijas `localizeItems`, `toProductsXml`), teksti un cena – no
Lietuvas veikala publiskā `/products.json` (Lietuvā PVN 21 %, tāpēc cenas sakrīt ar Latvijas).

| Tags | No kurienes |
|---|---|
| `product id`, `product_id` | Shopify varianta ID |
| `title` | lietuviešu nosaukums + varianta nosaukums; metrā tirgotajām "(kaina už 1 m)"; "paskutinis gabalėlis 50cm" → "gabalas 50 cm" |
| `price` | Lietuvas cena; metrā tirgotajām par 1 m |
| `condition` | `new` (preces ar defektu / demo / lietotas netiek iekļautas) |
| `stock` | atlikums (metrā tirgotajām – pilni metri) |
| `ean_code`, `manufacturer`, `image_url` | kā Latvijas failos |
| `product_url` | `https://sarlotesaudiniai.lt/products/<lietuviešu adrese>`, variantiem ar `?variant=` |
| `category_name` | lietuviešu produkta tips; bez tipa – pēc LV kategorijas (kā Hind.ee); citādi "Siuvimo ir rankdarbių prekės" (lauks obligāts) |
| `description` | lietuviešu apraksts (CDATA, bez HTML, līdz 1000 zīmēm) |
| `delivery/home_delivery` | kurjers 15,90 €, 5 darba dienas |
| `delivery/parcel_locker_delivery` | lētākais pakomāts (Omniva) 5,99 €, 5 darba dienas; nav "tikai kurjers" precēm un > 30 kg |

## Google Merchant Center (`google-lv.xml.gz`, Latvija, latviski)

Google faili ir lieli (~20 MB), tāpēc tiek publicēti saspiesti (`.gz`) – Merchant Center tos pieņem
(https://support.google.com/merchants/answer/12631822), un GitHub Pages izvietošana paliek ātra.

Pašlaik (10.11.2026) Google Latvijai latviešu valodu **neatbalsta**: Merchant Center valodu sarakstā Latvijai
latviešu nav, un Shopify Google & YouTube lietotne raksta "Latvian – This language isn't supported by Google in
this country". Tāpēc Shopify lietotne sūta preces angliski (avots "Shopify App API"). Šis fails ir gatavs brīdim,
kad Google latviešu valodu ieslēgs: tad Merchant Center pievieno **jaunu primāro avotu → Add products from a file →
Enter a link to your file** ar šo adresi (`.gz`), valsts Latvija, valoda latviešu (pieslēdz tikai tad, ne agrāk).

Formāts: RSS 2.0 ar `g:` laukiem (https://support.google.com/merchants/answer/7052112). Preces – tās pašas kā
Salidzini (noliktavā vai apdruka pēc pasūtījuma; metrā tirgotās – vismaz 1 m; bez dāvanu kartēm, defektiem/demo), bet apģērbiem –
katrs izmērs atsevišķi (cenu portālos – viens ieraksts krāsai).

| Lauks | No kurienes |
|---|---|
| `g:id` | `shopify_ZZ_{produkta ID}_{varianta ID}` – tāds pats kā Shopify lietotnes angliskajām precēm (Google: viena prece visās valodās – viens ID) |
| `g:title` | latviskais produkta + varianta nosaukums (līdz 150 zīmēm), bez "(cena par 1 m)" un emocijzīmēm |
| `g:description` | pilns latviskais apraksts no `sarlotesaudumi.lv/products.json` (bez HTML un saitēm, līdz 5000 zīmēm); ja nav – no Shopify Admin; ja nav arī tur – nosaukums |
| `g:link` | latviskā preces lapa `https://sarlotesaudumi.lv/products/...`, variantiem ar `?variant=` |
| `g:image_link`, `g:additional_image_link` | varianta / produkta attēls; līdz 10 papildu attēliem (variantu precēm – tikai kopīgie un šī varianta, ne citu krāsu) |
| `g:price` | **cena par Shopify vienību, kā preces lapā** (metrā tirgotajām – par 10 cm, piem. `0.39 EUR`), EUR ar PVN |
| `g:unit_pricing_measure`, `g:unit_pricing_base_measure` | metrā tirgotajām `10cm` un `1m` – Google parāda arī "3,90 €/m" (ES prasība precēm, ko pārdod pēc garuma) |
| `g:sale_price` | netiek likts (`salePrice: false`, kā Ceno) |
| `g:availability`, `g:condition` | `in_stock`, `new` |
| `g:brand`, `g:gtin`, `g:identifier_exists` | tikai īsti zīmoli; GTIN – derīgs EAN, ne veikala iekšējie diapazoni (2…, 02…, 04…); bez GTIN – `identifier_exists=no` |
| `g:item_group_id`, `g:item_group_title`, `g:variant_option` | variantu precēm: `shopify_ZZ_{produkta ID}`, produkta nosaukums, Shopify opcijas (piem. "Krāsa: Rozā - #12") |
| `g:color`, `g:size`, `g:pattern` | no opcijām "Krāsa" (bez kodiem: "Balta – #650" → "Balta"; tikai cipari – netiek likts), "Izmērs"/"Adatas izmērs"/"Garums", "Motīvs" |
| `g:google_product_category` | pēc Shopify produkta tipa (oficiālās taksonomijas ID, piem. Audums → 47, Dzija → 2669); neskaidriem tipiem – Google nosaka pats |
| `g:product_type` | LV kategorija, piem. "Audumi > Kokvilnas audumi" |
| `g:shipping` | tikai precēm "tikai kurjers" un > 30 kg: kurjers 11,90 € / 15,90 € (virs 3 kg), 0–1 + 1–2 darba dienas. Pārējām – Merchant Center konta piegādes politika (Latvija: 3,30 €, no 70 € bez maksas, 1–3 darba dienas, pasūtījumi līdz 11:00) |
| `g:min_handling_time`, `g:max_handling_time` | tikai apdrukas precēm (`CONFIG.madeToOrder`): 1 un 3 darba dienas (0–1 + izgatavošana 1–2); ar faila piegādi (`g:shipping`) – tās iekšā |
| `g:shipping_weight`, `g:ships_from_country` | Shopify svars par vienību (g); `LV` |
| `g:custom_label_0…4` | LV kategorija, apakškategorija, "metrā"/"gabalos", cenu grupa, "akcija" (Google Ads kampaņu dalīšanai; pircēji neredz) |

Pašizmaksa (`cost_of_goods_sold`) un atlikuma skaits failā netiek likti – fails ir publisks.

### Igaunija un Lietuva angliski (`google-ee-en.xml.gz`, `google-lt-en.xml.gz`)

Igauņu un lietuviešu valodu Google vēl neatbalsta, angļu – jā. Katram domēnam savs Merchant Center konts
(Google: viens konts – viens apstiprināts domēns; vienus un tos pašus preču ID vairākos kontos lietot drīkst).
Tas pats kods kā `google-lv.xml.gz`, atšķirības:

| Lauks | Igaunijā / Lietuvā |
|---|---|
| `g:link` | valsts domēna angļu lapa `https://sharlottekangad.ee/en/products/...` / `https://sarlotesaudiniai.lt/en/products/...` |
| `g:title`, `g:description`, `g:product_type`, `g:variant_option` | no valsts veikala `/en/products.json`; "last piece 50cm" → "piece 50 cm". Ja nosaukums nav iztulkots (sakrīt ar latvisko) – prece netiek iekļauta; ja nav iztulkots apraksts – tā vietā angliskais nosaukums |
| `g:price` | valsts cena par Shopify vienību (Igaunijā ar 24 % PVN), metrā tirgotajām + vienības cena 10cm / 1m |
| `g:shipping` | katrai precei no Shopify (skat. "Piegādes dati"): lētākais pakomāts (ne "tikai kurjers", līdz 30 kg; Igaunijā Omniva 5,99 €, 2–3 dienas) un kurjers (15,90 €, 3–5 dienas); apstrāde 0–1 + ceļā = Shopify dienas (apdrukas precēm apstrāde 1–3). Ja Shopify datu nav – `CONFIG.googleMarkets.common.shipping` |
| `g:product_type` | valsts veikala tips angliski; netiek likts, ja nav iztulkots (sakrīt ar latvisko) vai tajā nav burtu (piem. ")") |
| `g:custom_label_*` | angliski: tips, "by the metre"/"by the piece", cenu grupa, "sale" |
| `g:product_type`, `g:custom_label_0` | ja tips nav iztulkots angliski (sakrīt ar latvisko) – netiek likts (Google: vienā avotā viena valoda) |
| `g:color` (visi 3 faili) | tikai krāsa: varianta numurs ("2. variants", "tone"), apraksts ar pieturzīmēm – netiek likts; vairākas krāsas – ar "/" (līdz 3) |
| `g:return_policy_label` | Lietuvā un Igaunijā (kopš 04.12.2026): metrā tirgotajām `cut-to-length` → Merchant Center izņēmums "cut-to-length policy" (atpakaļ tikai bojātas, maiņa nav – kā noteikumos par nogrieztām precēm) |

Drošība: ja `/en/` pāradresē prom vai vairāk nekā 25 % nosaukumu nav angliski – paliek iepriekšējā versija.
Pārbaudes darbs pēc katras izvietošanas atver 3 nejaušas preču lapas kā Google robots (Storebot-Google).

### charlottesfabric.com angliski (`google-com-at.xml.gz` … `google-com-gr.xml.gz`, 8 valstis)

Viens Merchant Center konts "Charlotte's Fabric" (548792647, pārveidots 04.12.2026, biznesa valsts Latvija) un
**8 valstis**: Austrija, Beļģija, Nīderlande, Īrija, Itālija, Spānija, Slovākija, Grieķija (Edgars 04.12.2026: 8, nevis 9 –
rezerve līdz Google 150 000 preču limitam kontā, ~16 000 preču katrā valstī; Portugāle – rezervē, dārgākā piegāde).
Katrai valstij **savs fails un savs datu avots**, jo cena katrā valstī cita (Shopify tirgus "Eiropa": uzcenojums + tās
valsts PVN, piem. viena prece 9,40 € Austrijā, 9,63 € Īrijā, 9,71 € Grieķijā). Valstis – `CONFIG.googleMarkets.com`.
Tas pats kods kā Igaunijai un Lietuvai, atšķirības:

| Lauks | charlottesfabric.com |
|---|---|
| teksti un cena | no `https://charlottesfabric.com/products.json?country=AT` (u.c.) – angliski, tieši tās valsts cena EUR (pārbauda, ka veikals rāda EUR) |
| `g:link` | `https://charlottesfabric.com/products/...?country=AT` (variantiem `?variant=…&country=AT`) – lapā tā pati cena kā failā |
| `g:id`, `g:item_group_id` | ar valsts kodu: `shopify_AT_{produkts}_{variants}` (kā Shopify Google lietotne), lai viena konta 8 datu avoti preces nesajauktu |
| `g:shipping` | no Shopify katrā palaišanas reizē (skat. "Piegādes dati"): kurjers pēc svara (līdz 3 kg / virs 3 kg), DPD pakomāts līdz 30 kg (ne "tikai kurjers") – kur tas Shopify ir; katram savas dienas (apstrāde 0–1 + ceļā = Shopify dienas). Ja Shopify datu nav – rezerve zemāk (bez ceļā laika) |
| `g:return_policy_label` | metrā tirgotajām `cut-to-length` (Merchant Center izņēmums: atpakaļ tikai bojātas, maiņa nav); Slovākijā un Grieķijā – `cut-to-length-gr-sk` (tām atsevišķa atgriešanas politika "Standard for Greece", jo politikas valstis vēlāk mainīt nevar, un etiķete drīkst būt tikai vienai politikai) |

Rezerve (`CONFIG.googleMarkets.com.countries`, Shopify 04.12.2026) – tikai, ja Shopify piegādes dati nav nolasāmi:

| Valsts | Kurjers līdz 3 kg | Kurjers virs 3 kg | DPD pakomāts |
|---|---|---|---|
| Austrija (AT) | 17,90 € | 28,90 € | – (lapā minēts 19,99 €, Shopify nav) |
| Beļģija (BE) | 14,90 € | 19,90 € | 22,90 € |
| Nīderlande (NL) | 15,90 € | 29,90 € | 22,90 € |
| Īrija (IE) | 25,90 € | 53,90 € | 39,90 € |
| Itālija (IT) | 20,90 € | 23,90 € | – |
| Spānija (ES) | 44,90 € | 60,90 € | 38,90 € |
| Slovākija (SK) | 22,90 € | 40,90 € | – |
| Grieķija (GR) | 29,90 € | 56,90 € | – |

Ja Shopify piegādes cenas vai dienas mainās – plūsmas mainās pašas nākamajā palaišanas reizē. Pārbaudes darbs pēc
izvietošanas katram .com failam pārbauda, ka visās saitēs ir tās valsts `country=XX` un visi ID sākas ar `shopify_XX_`.

## Google Ads Custom (`google-ads-custom-lv.csv`, Latvija, latviski)

Google Ads dinamiskā remarketinga plūsma tipā **"Pielāgoti" (Custom)** – reklāma parāda latviski tieši to preci, ko
apmeklētājs skatīja (B ceļš, Edgars 24.11.2026). Specifikācija: https://support.google.com/google-ads/answer/6053288
(sadaļa "Custom"). Ieraksti – tie paši kā `google-lv.xml.gz` (visi varianti, apģērbiem katrs izmērs). Darba uzdevums un
pārbaužu saraksts – Claude Doc "Latviskā Custom plūsma (B ceļš)".

Fails ir UTF-8 CSV bez BOM, komats kā atdalītājs, pēdiņas pēc RFC 4180. Kolonnas (angliski, tieši šādā secībā; **jaunu
kolonnu pēc pirmās ielādes pievienot nevar**, tāpēc tukšās kolonnas paliek failā):

| Kolonna | No kurienes |
|---|---|
| `ID` | Shopify varianta ciparu ID (Google: tikai burti un cipari, `shopify_ZZ_…` neder). Tam jāsakrīt ar taga `items[].id` |
| `Item title` | produkta nosaukuma daļa līdz " - ", bez sākuma "Dzijas" pirms zīmola (`DROPS Air`); līdz 25 zīmēm – saīsina pa frāzēm / veseliem vārdiem, bez daudzpunktes, nepārgriež izmēru (`20 × 30 cm`, `Ø13 mm`) un pēdiņas; garam nosaukumam ar zīmolu vidū – no zīmola (`DROPS Pro Circus`), bet ne piederumam (`pēdiņa priekš Janome …`); apdrukas precēm – preces veids + dizains (`Kokvilnas T-krekls “TĒTI”`), garš dizains – aprakstā |
| `Item subtitle` | varianta opcijas (krāsa, izmērs), bez TeeInBlue "Available Product"; līdz 25 zīmēm; tukšs tikai, ja tieši tāds pats kā nosaukums |
| `Item description` | garš dizaina nosaukums vai nosaukuma daļa pēc " - " (`50 g / 150 m`); ja nav – daļa pirms zīmola, atmestā nosaukuma daļa (`Bez šūšanas 12 mm` – "bez", "pret", "priekš" netiek atmesti) vai kategorija; līdz 25 zīmēm |
| `Item category` | LV kategorijas pirmā daļa (`Dzija`, `Audumi`) |
| `Final URL` | `https://sarlotesaudumi.lv/products/...`, variantiem ar `?variant=` |
| `Image URL` | varianta / produkta attēls; Shopify CDN – vienmēr ar `width=1200` (Google: līdz 6 milj. pikseļu) un `format=pjpg` (CDN JPG, PNG un WebP oriģinālus klientiem, kas pieņem WebP, citādi atdod kā WebP, ko Google neatbalsta). Izņēmumi (pārbaudīts 24.11.2026 visiem 15 661 attēlam): PNG/WebP ar caurspīdīgu fonu (~0,7 %) Shopify uz JPEG nepārveido – arī ar `format=png` atdod WebP, ja klients to pieņem (bez tā – PNG); tos labo, Shopify augšupielādējot JPG ar baltu fonu. HEIC (iPhone foto) netiek likts vispār |
| `Price`, `Sale price` | `5.30 EUR`; metrā tirgotajām – **par 1 m** (kā preces lapā "18,90 €/m"); akcija (salīdzinājuma cena > cena): `Price` = salīdzinājuma cena, `Sale price` = cena |
| `Formatted price`, `Formatted sale price` | tikai metrā tirgotajām: `18,90 € / m` (aizstāj `Price` reklāmā) |
| `Contextual keywords` | līdz 10 atslēgvārdiem, atdalīti ar `; `, **tikai no Edgara atslēgvārdu tabulas, rakstība 1:1** (`data/google-ads-atslegvardi.json`, skat. zemāk); ja neviens neder – tukšs |

Contextual keywords (`adsKeywords`, `data/google-ads-atslegvardi.json`, Edgars 24.11.2026): vārdi nāk tikai no Edgara
atslēgvārdu tabulas ("Mega 2 klasteris", rakstība 1:1, 3 342 vārdi, no tiem izmantoti 825). Tie sasaistīti ar preču
grupām (102 grupas): prece ir grupā, ja tā ir kādā grupas Shopify kolekcijā, tās Shopify tips ir grupas kategorijās
(`_typeCategory` – pēc tipa/tagiem, nevis mm-google-shopping etiķetēm, lai rezultāts ir vienāds no Admin API un publiskā
`/products.json`) vai nosaukums atbilst grupas izteiksmei; grupas izņēmumi (`nav_nosaukums`, `tikai_kategorijas`) un
katra vārda nosacījumi (`ja` – visiem jāatbilst, `nav` – neviens) pārbauda nosaukumu + grupu kolekciju nosaukumus.
Kārtība: konkrētā grupa pirms vispārīgās, preces vārds / zīmols pirms lietojuma, nosacītie pirms vispārīgajiem, svarīgums
A–C, meklējumu skaits. Visi produkta varianti saņem tos pašus vārdus. Pārbaudīts pa partijām (94 partijas, 5 966 produkti,
katrs rezultāts salīdzināts ar preci): 5 800 produktiem ir vārdi, 166 tabulā nav atbilstoša vārda (rotaļlietu acis un
deguni, krūštura aizdares, korsešu ribas, etiķetes, bumbuļi u.c. – atskaite projekta failos). Kolekcijas nāk no Admin API
(publiskajā `/products.json` to nav, tāpēc `--storefront` pārbaudē vārdu ir mazāk). Grupas maina tikai ar Edgara ziņu;
vārds, kura nav tabulā, ir kļūda (`adsKeywords` met izņēmumu, fails paliek iepriekšējais).

Saīsināšana līdz 25 zīmēm (`fitText`, `adsPhraseEnd`): teksts beidzas tikai frāzes beigās. Kas ir preces vārds un kas
apzīmētājs, nosaka visa kataloga nosaukumi (`adsWordStats`): "kokvilnas" gandrīz vienmēr stāv pirms cita vārda (apzīmētājs),
"audums", "pogas", "fiksators" – nosaukuma beigās (preces vārds). Teksts nebeidzas ar apzīmētāju (`Ūdensizturīgs`,
`Velūrs ar burzījuma`), prievārdu vai "ar jūsu", neatrauj skaitli no mērvienības vai virknes (`100 g / 120 m`,
`2,0 mm - 5,0 mm`, `ar 2 caurumiem`) un nesadala "X un Y" pusēs. Ja nosaukums neietilpst, sākumā drīkst atmest līdz trim
apzīmētājiem – krāsu (`Sarkana dublēta vilnas trikotāža` → `Dublēta vilnas trikotāža`; "gaiši zils" un "oranži un zili" –
tikai kopā), īpašības vārdu vai "X un" (`Brošu un sprādzīšu izgatavošanai` → `Sprādzīšu izgatavošanai`; sastāvu
"viskozes un kokvilnas" – tikai abus kopā); zīmols sākumā paliek (`SCHMETZ šujmašīnu adatas`). "Mākslīgās", "sintētiskā",
"caurumu" (pirms "veidošanas") netiek atmesti vieni – tikai kopā ar nākamo vārdu, un tad tie ir aprakstā
(`Mākslīgās ādas slīpā diega lenta` → `Slīpā diega lenta` + `Mākslīgās ādas`). Vārds ar lielo burtu nosaukuma vidū ir
nosaukums (`Punto di Roma`), ja vien katalogā tas nav rakstīts arī ar mazo burtu (`Organiskā Kokvilnas trikotāža`). Apraksta secība: dizaina sauklis (tikai vesels teikums), nosaukuma atlikums ("ar", "bez",
"priekš" paliek; "kleitām un blūzēm" – kopā), daļa pēc " - ", atmestie sākuma vārdi (ne viens pats īpašības vārds),
kategorija, daļa aiz komata. Ja vēlamais teksts neietilpst bez pārgriešanas, ņem nākamo; ja nekas neder, apraksts paliek
tukšs (Google to atļauj) – piemēram, ja viss nosaukums jau ietilpst (`Šuvju ārdītājs`).

Lielie burti (Google noraida tekstu tikai ar lielajiem burtiem): ja viss Shopify teksts ir ar lielajiem burtiem, tas kļūst
par teikumu (`BALTA` → `Balta`); ja tikai daļa (`Šķēres … - TEXI TITANIUM CRAFT`) – nosaukuma rakstībā (`Texi Titanium
Craft`). Zīmoli paliek zīmola rakstībā (`DROPS`, `SCHMETZ`, `PRYM` → `Prym`), kodi un izmēri (`XL`, `130/705 H`) – kā ir.
Emocijzīmes visās formās (arī karogi 🇱🇻, ādas toņi, `1️⃣`), `!!` un dekoratīvas zīmes (`★`) tiek noņemtas.

Izslēgtas: kā `google-lv.xml.gz` (defekti/demo/lietotas, bez attēla, metrā ar nezināmu atlikumu, dubulta saite) un
papildus tipi `Dāvanu kartes`, `Digitālie materiāli`, `Meistarklases`, attēls nav JPG/PNG/GIF/WebP (piem. HEIC no iPhone),
nosaukumu nevar saīsināt bez pārgriezta vārda, rinda neiziet rindas pārbaudi, attēls ar augšupielādes ikonu, kam nav cita
foto (`iconImages`, skat. zemāk). Katrs izlaistais variants ar iemeslu ir `izlaistie.csv` (CLI). Atkārtots ID – kļūda.

Google Ads politika (25.11.2026, Display kampaņa noraidīja 19 vienumus):
- **"Bīstams vai aizvainojošs saturs"** – visos tekstā bija "nazis/nazi" (visticamāk lasīts kā angļu "Nazis"). Ads tekstos
  (nosaukums, apakšvirsraksts, apraksts, kategorija) vārds "nazis" visos locījumos tiek aizstāts ar "griezējs"
  (`wordSwap`: `TEXI Diska nazis` → `TEXI Diska griezējs`, `Diskveida nazim` → `Diskveida griezējam`, `Šķēres un naži` →
  `Šķēres un griezēji`); Shopify un saite nemainās. Ja vārds tomēr paliek, rinda neiziet pārbaudi.
- **"Maldinošs reklāmu dizains"** – foto ar augšupielādes bultas ikonu un "TAVS DIZAINS ŠEIT". `iconImages`: Shopify faila
  nosaukums → tās pašas preces foto bez ikonas (džemperi, rozā un pelēkais priekšauts, divi maisiņi – 40 rindas) vai
  `null` – preci Ads plūsmā neliek (T-krekla apdrukas, bērnu T-krekli, paneļi, melnais un zaļais priekšauts, melnais
  maisiņš – 275 rindas), kamēr Shopify nav foto bez ikonas. Jaunu foto pievieno, ierakstot to `iconImages`.

Drošība: katra rinda pirms ierakstīšanas iziet to pašu pārbaudi, ko `validateGoogleAdsCustomCsv` (garumi, cenas, saites,
attēli, HTML, emocijzīmes, `!!`, daudzpunkte, vadības rakstzīmes) – rinda, kas neiziet, tiek izlaista, nevis aptur visu
failu. Ja tomēr gatavajā failā ir kļūda (galvene, BOM, ID), preču ir zem 100 vai uz pusi mazāk nekā iepriekš – paliek
iepriekšējā versija (citādi Google Ads ieplānotā ielāde ielādētu bojātu failu). Brīdinājumi (lielie burti, "bezmaksas") –
`::warning` ar kopskaitu. `verify` darbs pēc izvietošanas pārbauda publisko CSV (arī Shopify attēliem `format=pjpg`).

Pārbaude bez publicēšanas:
```
node check-google-ads-custom.mjs public/google-ads-custom-lv.csv   # gatavs fails vai publiskā adrese
node check-google-ads-custom.mjs --storefront custom-check         # uzbūvē no publiskā /products.json, saglabā CSV,
                                                                   # saisinajumi.csv, izlaistie.csv un summary.json
                                                                   # (iekļautie + izlaistie = visi varianti, citādi kods 1)
```

Pieslēgšana (katrs solis – tikai ar Edgara apstiprinājumu): Google Ads → Rīki → Uzņēmējdarbības dati → + → Dinamisko
reklāmu plūsma → **Pielāgoti** → ieplānotā ielāde no šīs adreses reizi dienā. Shopify pielāgotais pikselis sūta
`view_item` / `add_to_cart` ar `items: [{ id: <varianta ID>, google_business_vertical: 'custom' }]` uz AW-442323683.

## Google LV papildu plūsma (`google-lv-papildu.tsv`, Merchant Center 342375638)

Veikala galvenā Merchant Center konta (342375638) preces sūta Shopify **Google & YouTube** lietotne (avots "Shopify App API",
ID `shopify_ZZ_<produkta ID>_<varianta ID>`). Lietotne nesūta `return_policy_label`, tāpēc metrā grieztajām precēm nevar
piesaistīt atgriešanas izņēmumu. Šis fails to pievieno:

- viena rinda katram metrā tirgoto preču (tags `decimal`) variantam: `shopify_ZZ_<produkts>_<variants>` TAB `cut-to-length`;
- arī izpārdotajiem un tiem, kuru atlikums zem 1 m (lietotne tos Google sūta tik un tā); pārējās preces nav minētas –
  tām paliek parastā atgriešanas politika;
- ja rindu ir mazāk par `minItems` (50) vai to skaits nokritis vairāk nekā uz pusi – paliek iepriekšējā versija.

Merchant Center: **Products → Data sources → Add supplemental source → File URL** (šī adrese), piesaistīts primārajam
avotam "Shopify App API"; atgriešanas politikā izņēmums ar etiķeti `cut-to-length` (griezts pēc klienta mēra – neatgriežams).
Iestatījumi: `CONFIG.googleShopifyAppSupplemental` (`feed-core.mjs`).

## Piegādes dati (`piegade.html`, `piegade.json`, `piegade.csv`)

Katrā palaišanas reizē (kopā ar plūsmām) skripts nolasa Shopify **Settings → Shipping and delivery** (`shipping.mjs`,
lietotnes atļauja `read_shipping`, pievienota 04.12.2026): katrai valstij katru piegādes veidu, cenu, svara un pasūtījuma
summas robežas, "bez maksas no …" un **paredzamo piegādes laiku dienās – "no" un "līdz" atsevišķi** (Edgars 04.12.2026).
Ja Shopify cenas vai dienas maina – faili un Google plūsmas mainās paši nākamajā palaišanas reizē.

| Fails | Kam |
|---|---|
| `piegade.html` | informācijas panelis: tabula ar meklēšanu un valsts izvēli; kolonnas "Dienas no" un "Dienas līdz" |
| `piegade.json` | citām sistēmām: `rows` (katra cena: `country`, `method`, `type` courier/locker, `price`, `weightMin`/`weightMax` kg, `cartMin`/`cartMax`, `free`, `daysMin`, `daysMax`, `active`, `technical`, `profile`) un `countries` (lētākā cena, dienas no–līdz) |
| `piegade.csv` | tabula latviešu Excel formātā (UTF-8 ar BOM, semikols, decimālkomats) – atveras ar dubultklikšķi; Google Sheets: `=IMPORTDATA("…/piegade.csv"; ";"; "lv_LV")` |

- Dienas Shopify dod tikai jaunajā piegādes API (versija `unstable`). Ja tā nestrādā – cenas no stabilās versijas, dienas –
  pēdējās zināmās (iepriekšējais `piegade.json`); kad Shopify dienas ieliks stabilā versijā – `SHOPIFY_SHIPPING_API_VERSION`.
- Kurjers vai pakomāts – pēc veida nosaukuma (valstu valodās); tehniskie nosaukumi (`dpd_lv_pickuppoint` – pakomātu
  lietotnes dublikāti ar tādu pašu cenu) panelī netiek rādīti, datos ir (`technical: true`).
- **Google EE, LT un .com plūsmām** piegāde tiek ņemta no šiem datiem (General profile, aktīvie veidi, EUR): katrai precei
  lētākais pakomāts (ja der pēc svara un nav "tikai kurjers") un lētākais kurjers, kas der pēc svara un cenas – kā Shopify
  kasē, pērkot tikai šo preci (arī "bez maksas no …"). Laiks: apstrāde 0–1 darba diena + ceļā = Shopify dienas (piem.
  Shopify 3–5 → ceļā 3–4), lai Google rādītu to pašu, ko kase. Ja valstij Shopify piegādes nav – `CONFIG` rezerve.
  Latvijas plūsma (`google-lv.xml.gz`) – kā līdz šim (konta piegādes politika).
- Drošība: ja Shopify neatbild, cenu aizdomīgi maz (zem 10, mazāk par 3 valstīm) vai uz pusi mazāk nekā iepriekš –
  paliek iepriekšējie faili (un plūsmām to dati). Pārbaudes darbs pēc izvietošanas salīdzina rindu skaitu ar `stats.json`
  (lauks `piegade`) un brīdina, ja kādai plūsmas valstij (LV, EE, LT, .com) Shopify piegādes nav.

## Piegādes kartiņa mājaslapā (robots)

Mājaslapas piegādes bloks (lapa "Piegāde" un preces cilne) rāda Shopify ierakstus **Content → Metaobjects →
Sidekick Delivery Method** (viens ieraksts = viens piegādes veids vienai valstij). Robots (`delivery-card.mjs`, GitHub darbs
**Piegādes kartiņa**) tos salīdzina ar **Settings → Shipping and delivery** un atjauno – lai kartiņā vienmēr būtu tas pats,
ko pircējs redz kasē (Edgars 05.12.2026).

Vienkārši: **Shopify ir "galvenā tabula"**. Tu maini cenu Shopify → robots nākamajā rītā (vai uzreiz ar pogu) to ieraksta
kartiņā. Kartiņu ar roku labot nevajag.

| Kad | Kas notiek |
|---|---|
| katru rītu ~7:41 (ziemā; vasarā ~8:41) | atjauno pats |
| **Actions → Piegādes kartiņa → Run workflow** → "atjaunot kartiņu" | atjauno uzreiz (poga) |
| tas pats ar "tikai parādīt (sausais tests)" | tikai parāda, ko mainītu – nekas netiek mainīts |
| koda izmaiņas (pull request) | vienmēr tikai sausais tests |

Rezultāts – darba lapā, sadaļā **Summary**: tabula "Valsts · Piegādes veids · Kas mainās (bija → būs)".

**Ko robots maina** (tikai šos laukus):
- **cena** (`customer_price_amount`, valūta);
- **bez maksas no …** (`free_shipping_*`, piem. Omniva Latvijā no 70 €); ja slieksnis mainās, vecais teksts
  (`free_shipping_badge_text`, piem. "bezmaksas no 70,00 €") tiek notīrīts, lai nerādītu nepareizu summu;
- **svars** (`customer_method_note`) valodai neitrāli: `0–3 kg`, `> 3 kg`, pakomātiem `0–20 kg` / `0–30 kg` / `0–10 kg`;
- **dienas** (`delivery_time_text`, piem. `2-3`) – tēma pieliek "darba dienas" apmeklētāja valodā;
- ieraksts, kura piegādes veida Shopify **vairs nav** (piem. Austrijas un Bulgārijas pakomāti) – tiek **paslēpts**
  (`visible_to_customer` = nē), nevis izdzēsts; piezīmē (`internal_note`) – `[robots paslēpa]` un datums. Ja veids
  Shopify atgriežas – robots to parāda atpakaļ. **Ar roku paslēptus ierakstus robots neatver.**
- jaunam Shopify piegādes veidam (kam kartiņā vēl nav ieraksta) izveido ierakstu ar Shopify nosaukumu
  (`[robots pievienoja]`). Pakomātu lietotnes tehniskos kodus (`dpd_lv_pickuppoint` …) nepievieno – tie ir dublikāti.

**Ko robots nemaina:** nosaukumus (`customer_method_name` – tos vari pārsaukt adminā, robots tos nepārrakstīs), kārtību,
valstis, kasi (checkout) un pašu Shopify piegādi – to tikai lasa.

Kā atrod pāri: ieraksta handle beigās ir Shopify veida ID (piem. `…-1312324288846-0kg`). Ja pakomātu lietotne veidu
izveidoja no jauna (cits ID) – pēc valsts + kurjers/pakomāts + DPD/Omniva + svara sākuma (0 vai 3 kg).

Drošība: neko neraksta, ja Shopify atdod mazāk par 20 valstīm vai 40 cenām, ja būtu jāpaslēpj vairāk par 15 % ierakstu
(vismaz 6), jāmaina vairāk par pusi cenu (vismaz 10), jāpievieno vairāk par 10 ierakstiem vai cena izskatās nesaprātīga –
tad darbs ir sarkans ar paskaidrojumu. Ja izmaiņas tiešām pareizas – palaiž ar `FORCE=1`.

Lietotnei "Salidzini XML" vajag atļaujas `read_metaobjects`, `write_metaobjects` (pievienotas 05.12.2026, versija
salidzini-xml-3). Uz sava datora: `node delivery-card.mjs` (sausais tests) vai `APPLY=1 node delivery-card.mjs`
(ar `SHOPIFY_CLIENT_ID` un `SHOPIFY_CLIENT_SECRET`).

## Vienreizēja iestatīšana

### 1. GitHub
1. Izveido bezmaksas kontu github.com (ja vēl nav).
2. Izveido jaunu **publisku** repozitoriju, piem. `sarlotes-feeds`.
3. Augšupielādē visus šīs mapes failus (arī `.github/workflows/salidzini.yml`).
4. Repozitorijā: **Settings → Pages → Source: GitHub Actions**.

### 2. Shopify lietotne
1. Atver https://dev.shopify.com → **Apps → Create app** → nosaukums "Salidzini XML".
2. Versijā izvēlas piekļuvi: `read_products`, `read_inventory`, `read_shipping` (piegādes dati), `read_metaobjects`,
   `write_metaobjects` (piegādes kartiņas robots – raksta tikai kartiņas ierakstus) → **Release**.
3. **Install** uz veikala sarlotesaudumi. Ja atļaujas maina vēlāk: jauna versija → **Release** → adminā lietotnes lapā
   **Open app** → **Update** (atļauju apstiprināšana).
4. **Settings**: nokopē **Client ID** un **Client secret**.

### 3. Atslēgas GitHub (ievadi pats)
Repozitorijā: **Settings → Secrets and variables → Actions → New repository secret**:
- `SHOPIFY_CLIENT_ID` – Client ID
- `SHOPIFY_CLIENT_SECRET` – Client secret

> Bez šīm atslēgām skripts arī strādā, bet ņem datus no publiskā `/products.json`
> (bez atlikuma skaita, kategorijām un EAN).

### 4. Pirmā palaišana
**Actions → Salidzini XML → Run workflow**. Pēc ~2–5 min fails būs:
`https://<lietotājvārds>.github.io/sarlotes-feeds/salidzini.xml`

Šo saiti pārbauda Salidzini XML pārbaudes rīkā un ieraksta Salidzini profilā → "Nomainīt XML failu".

## Pārbaude uz sava datora
```
node test/test-core.mjs   # Salidzini/Kurpirkt noteikumu pārbaude
node test/test-ceno.mjs   # Ceno: metri, atlikumi, piegāde, kategorijas saite, akcijas
node test/test-cenueksperts.mjs  # Cenueksperts: formāts, apraksts, piegāde
node test/test-hindee.mjs # Hind.ee: oficiālā struktūra, igauņu teksti, Igaunijas cena, metri, piegāde uz Igauniju
node test/test-kaina24.mjs # Kaina24: oficiālā struktūra, lietuviešu teksti, metri, piegāde uz Lietuvu
node test/test-google.mjs # Google: RSS/g: lauki, ID, cena par 10 cm + vienības cena, varianti, attēli, piegāde; EE/LT angliski
node test/test-google-ads-custom.mjs # Google Ads Custom CSV: kolonnas, ID, 25 zīmes, cena par 1 m, akcijas, attēli, izslēgtās
node test/test-shipping.mjs # Piegāde: Shopify dati → rindas, Google piegāde (svars, cena, dienas), CSV, panelis
node test/test-delivery-card.mjs # Piegādes kartiņas robots: pāri pēc ID / valsts un veida, paslēpšana, jauni, drošība
node generate.mjs         # uzbūvē visus failus mapē public/ (vajag Shopify atslēgas)
```
