# Caloreo

Prywatny licznik kalorii na iPhone'a. Mówisz, co zjadłeś, albo robisz zdjęcie talerza. Claude (AI od Anthropic) rozpisuje posiłek na składniki z gramami, kaloriami i makroskładnikami. Sprawdzasz wynik, poprawiasz i zapisujesz. Ekran główny pokazuje, ile zjadłeś dziś na tle dziennego celu.

To aplikacja webowa (PWA). Instaluje się z Safari na ekran początkowy, bez App Store i bez Maca.

## Funkcje

- **Dyktowanie po polsku.** Duży mikrofon na ekranie „Dziś”, tekst pojawia się na żywo i można go poprawić.
- **Zdjęcia.** Aparat lub galeria, do 4 zdjęć na posiłek (np. talerz i etykieta). Zdjęcie łączy się z opisem.
- **Analiza AI.** Każdy składnik osobno: porcja, gramy, kcal, białko, tłuszcz, węglowodany. Do tego pewność oszacowania i przyjęte założenia.
- **Weryfikacja przed zapisem.** Zmiana gramów przelicza kalorie i makro. Można dodać lub usunąć składnik albo poprawić wynik głosem („ryżu było pół woreczka”).
- **Ekran „Dziś”.** Zjedzone kalorie wobec celu, ile zostało, makroskładniki w gramach i ich udział w energii. Strzałki przechodzą do poprzednich dni.
- **Edycja i „Zjedz dziś”.** Zapisany posiłek można poprawić, usunąć albo skopiować na dziś bez ponownej analizy. Przy posiłkach z poprzednich dni przycisk „Zjedz dziś” jest od razu na liście.
- **Właściwy dzień.** Na poprzednim dniu dolny pasek mówi „Dodaj do D.MM” i ma link „Wróć do dziś”. Nowy posiłek na inny dzień pokazuje baner „Dodajesz do: …” z przyciskiem „Zmień na dziś” i typową godzinę dla rodzaju posiłku.
- **Historia.** Wykres 7 lub 30 dni, każdy dzień z kreską swojego celu, średnia i liczba dni w granicach celu.
- **Cele dni się nie zmieniają.** Cel zakończonego dnia zapisuje się raz. Późniejsze zmiany planu, ręcznego celu albo źródła celu działają od dziś, a wcześniejsze dni zachowują swoje cele.
- **Realność planu** (zakładka „Waga”). Gdy przez 7 dni średnio jesz ponad 300 kcal powyżej celu (co najmniej 5 dni z wpisami), deficyt urósł ponad 1,5× względem startowego albo ostatnie ważenie jest starsze niż 7 dni, karta proponuje późniejszą datę albo mniejszą zmianę wagi. Zmiana działa od dziś.
- **Moje produkty** (Ustawienia → Analiza AI). Wartości z opakowań i wagi, np. kromka swojego chleba albo plaster sera. AI używa ich zamiast szacować. Po poprawce, która zmieniła kalorie składnika, aplikacja pyta „Zapamiętać na przyszłość?”, a lista podpowiada produkty jedzone osobno co najmniej 3 razy z tymi samymi kaloriami.
- **Liczniki** (osobna zakładka). Licz cokolwiek: kawy, drinki, treningi, minuty. „+1” dodaje do dziś z godziną, a karta „Wpis za wczoraj” pozwala rano wpisać poprzedni dzień (zero też się liczy). Do tego suma roku z jednorazowym stanem na start, średnie na dzień, tydzień i miesiąc, średnie wg dnia tygodnia, miesiące, prognoza na koniec roku (tempo roku i tempo 30 dni), limit na dzień, tydzień lub miesiąc, serie i rekord, kalendarz z historią wpisów oraz wnioski, które AI może opisać słowami.
- **Ustawienia.** Klucz API z przyciskiem „Sprawdź klucz”, wybór modelu, dzienny cel, eksport i import kopii (JSON).
- **Plan wagi** (zakładka „Waga”). Podajesz wagę obecną, docelową i datę; aplikacja liczy dzienny deficyt (albo nadwyżkę) i dzienny cel kalorii, sprawdza plan i proponuje poprawiony, gdy nie mieści się w progach. Po każdym ważeniu plan przelicza się od nowa.
- **Aktywność z Garmina.** Na ekranie „Dziś” wpisujesz kalorie aktywne dnia (wieczorem albo następnego dnia), opcjonalnie kroki. Aplikacja liczy bilans dnia, średni rzeczywisty deficyt i porównuje go z planem.
- **Bilans dnia na ekranie „Dziś”.** W karcie podsumowania, pod paskiem kalorii: spalone, zjedzone i deficyt (albo nadwyżka), porównanie z planem i średnia z 7 dni w wierszu planu. Przed wpisaniem danych z Garmina bilans jest szacunkiem z prognozą na koniec dnia.
- **Częste posiłki.** Aplikacja sama zauważa, co jesz regularnie, i podpowiada całe posiłki (np. kanapki z brie), a pojedynczy produkt tylko wtedy, gdy jadasz go osobno. Dotknięcie otwiera arkusz z wersjami posiłku, ilością i porcją; „Dodaj” zapisuje od razu, bez kosztu API. Pełna lista z ukrywaniem jest pod „Wszystkie”.
- **Tryb ciemny** zgodny z ustawieniem iPhone'a.

Domyślne ustawienia:

- **Model:** Claude Haiku 5.5. W ustawieniach można przełączyć na Sonnet 5.5 albo Opus 5.5.
- **Cel:** 2100 kcal. To wzór Mifflin-St Jeor dla 80 kg, 183 cm, 36 lat (ok. 1770 kcal w spoczynku) razy 1,2 przy siedzącym trybie życia.

## Plan wagi: jak liczę

1. **Podstawa** = przemiana spoczynkowa (wzór Mifflin-St Jeor) × 1,2, czyli dzień bez treningów.
2. **Spalone dnia** = podstawa + kalorie aktywne z Garmina.
3. **Bilans dnia** = spalone − zjedzone (dodatni to deficyt).
4. **Potrzebny deficyt** = (waga teraz − docelowa) × 7 700 kcal ÷ dni do celu (przy przybieraniu to nadwyżka).
5. **Dzienny cel jedzenia** = podstawa + średnia aktywność − potrzebny deficyt.
   - Średnia aktywność pochodzi z wpisów z ostatnich 14 dni, gdy jest ich co najmniej 7.
   - Wcześniej szacuję ją z poziomu aktywności podanego w profilu.
6. **Bilans na teraz** (dzień bez wpisu z Garmina):
   - kalorie aktywne to średnia z ostatnich 7 dni, gdy są w nich co najmniej 3 wpisy, a wcześniej poziom aktywności z profilu;
   - prognoza na koniec dnia zakłada, że zjesz resztę dziennego celu.

Progi sprawdzania planu:

| Reguła | Redukcja | Przybieranie |
|---|---|---|
| Tempo | maks. 1% masy ciała z początku planu na tydzień | maks. 0,5% na tydzień |
| Dzienny cel | min. 1 500 kcal (M), 1 200 kcal (K) | bez dolnego progu |
| Deficyt lub nadwyżka | maks. 1 000 kcal dziennie | maks. 500 kcal dziennie |
| Waga docelowa | BMI co najmniej 18,5 | BMI poniżej 30 |
| Data celu | co najmniej 7 dni od dziś | co najmniej 7 dni od dziś |

Gdy plan nie mieści się w progach, aplikacja proponuje późniejszą datę albo mniejszą zmianę wagi. Własny plan można zapisać po potwierdzeniu.

- Jeśli po ważeniu plan wymaga zbyt szybkiego tempa, dzienny cel zostaje w progach, a aplikacja proponuje przesunięcie daty.
- Wyjątkiem jest plan zapisany mimo ostrzeżenia: wtedy cel nie jest ograniczany.

[Unverified] 7 700 kcal na kilogram i progi to ogólne, często podawane przybliżenia, nie porada medyczna.

## Częste posiłki: jak wybieram

- Źródło: posiłki z ostatnich 60 dni zapisane na tym telefonie. Nic nie trafia na serwer.
- To samo jedzenie to ta sama nazwa po ujednoliceniu (małe litery, bez kropek, nadmiarowych spacji i dopisków w nawiasach).
- Podobne posiłki łączą się w jedną podpowiedź z wersjami, gdy co najmniej 60% nazw składników się pokrywa (np. kanapki z camembertem i z brie). Wersji jest najwyżej 3, pierwsza to ostatnia.
- Składniki większych posiłków nie są podpowiadane osobno. Pojedynczy produkt pojawia się tylko wtedy, gdy był jedzony sam.
- Podpowiedź pojawia się po co najmniej 3 wystąpieniach w 60 dniach. Porcja i kalorie są z ostatniego razu. Przy tej samej porze całe posiłki są przed pojedynczymi produktami.
- Ocena: świeże wystąpienia ważą więcej (waga spada o połowę co 14 dni), a te o tej porze dnia (±2 godziny) albo przy tym samym rodzaju posiłku liczą się podwójnie.
- „Szybko dodaj” i „Częste przy …” pokazują tylko to, co jadłeś już o tej porze albo przy tym rodzaju posiłku. To, co dziś już zjedzone, spada na koniec.
- Przy analizie AI aplikacja dołącza do 30 Twoich częstych nazw produktów z prośbą, żeby użyć tej samej nazwy dla tego samego jedzenia. [Inference] To powinno ograniczać rozbijanie podpowiedzi na kilka nazw, ale model nie zawsze musi się do tego zastosować.
- Ukryte podpowiedzi są zapisane w ustawieniach i w kopii zapasowej.

## Instalacja na iPhonie

1. **Klucz API.**
   - Na [console.anthropic.com](https://console.anthropic.com) utwórz klucz w sekcji API Keys i doładuj konto.
   - API rozlicza się osobno od subskrypcji Claude.
   - Warto ustawić miesięczny limit wydatków.
2. **Otwórz aplikację.** Wejdź w Safari na <https://zephyr1990.github.io/caloreo/> (po włączeniu GitHub Pages, patrz niżej).
3. **Dodaj do ekranu początkowego.** Dotknij Udostępnij, potem „Do ekranu początkowego”.
4. **Wklej klucz.** Otwórz Caloreo z ikony, przejdź do Ustawień, wklej klucz i dotknij „Sprawdź klucz”.

### Jednorazowe włączenie GitHub Pages

1. Scal gałąź z kodem do `main`.
2. W repozytorium wejdź w **Settings → Pages → Build and deployment → Source** i wybierz **GitHub Actions**.
3. Workflow **Deploy to GitHub Pages** zbuduje i opublikuje aplikację po każdym pushu do `main`. Można go też uruchomić ręcznie w zakładce Actions.

Adres jest publiczny, ale w kodzie nie ma żadnego klucza. Bez własnego klucza aplikacja nic nie analizuje.

## Koszty AI

[Inference] Poniższe kwoty to szacunek z typowego rozmiaru zdjęcia i odpowiedzi, nie pomiar. Ceny za 1 mln tokenów (wejście / wyjście) pochodzą z cennika Anthropic.

| Model | Cena | Posiłek ze zdjęciem | Miesiąc (4 posiłki dziennie) |
|---|---|---|---|
| Haiku 5.5 (domyślny) | $0,10 / $0,50 | poniżej $0,002 | poniżej $0,50 |
| Sonnet 5.5 | $2 / $10 | ok. $0,015-0,03 | ok. $2-4 |
| Opus 5.5 | $4 / $20 | ok. $0,03-0,06 | ok. $4-7 |

Zdjęcia są pomniejszane do 1568 px przed wysłaniem. Opis bez zdjęcia kosztuje mniej.

## Liczniki: jak liczę

- Wpis to wartość licznika dla dnia. Zapisane 0 oznacza „uzupełniony, nic”, a brak wpisu oznacza „nie uzupełniony”.
- Suma roku = wpisy dzienne z danego roku + stan na start, jeśli jego data jest w tym roku. Stan na start nie ma podziału na dni, więc nie wchodzi do średnich wg dnia tygodnia ani do miesięcy.
- Domyślnie lista liczy od 1 stycznia bieżącego roku. W Ustawieniach (sekcja „Liczniki”) można wybrać dowolny zakres dat, np. cały poprzedni rok albo stan na wybrany dzień. Zakres zostaje do zmiany, a „+1” zawsze dodaje do dziś. Stan na start wchodzi do sumy tylko wtedy, gdy zakres obejmuje wszystkie dni od 1 stycznia do jego daty.
- Średnia na dzień = suma wpisów ÷ liczba uzupełnionych dni. Ze stanem na start średnia roku dzieli całą sumę przez dni od 1 stycznia. Tydzień to 7 dni, miesiąc to 30,4 dnia.
- Ostatni liczony dzień to dziś, gdy ma już wpis, a w przeciwnym razie wczoraj.
- Prognoza „tempo roku” = suma + (suma ÷ dni od początku liczenia) × dni do końca roku. „Tempo 30 dni” używa średniej z uzupełnionych dni ostatnich 30 dni. Przy mniej niż 14 dniach danych aplikacja pokazuje „za mało danych”.
- Limit liczy bieżący okres: dzień, tydzień od poniedziałku albo miesiąc kalendarzowy.
- Seria: przy limicie maksymalnym to dni z rzędu z zerem, przy minimalnym dni z rzędu z czymkolwiek. Dzień bez wpisu przerywa serię.
- „Opisz słowami (AI)” wysyła do Claude tylko policzone liczby jednego licznika (bez dat wpisów i notatek). [Inference] Model ma używać wyłącznie tych liczb, ale nie jest to gwarantowane.

## Prywatność

- **Dziennik i klucz API** są zapisane tylko w pamięci przeglądarki na telefonie (IndexedDB i localStorage). Nie ma własnego serwera.
- **Opis i zdjęcia** trafiają bezpośrednio do API Anthropic, wyłącznie w chwili analizy. W dzienniku zostaje mała miniatura pierwszego zdjęcia.
- **Kopia zapasowa** (Ustawienia → Eksportuj kopię) obejmuje posiłki, pomiary wagi, aktywność, plan, zapisane cele dni, Moje produkty i liczniki z wpisami i notatkami, ale nie zawiera klucza API. Import tylko dodaje i nadpisuje rekordy o tych samych identyfikatorach, niczego nie usuwa.
- **Praca bez internetu.** Po pierwszym otwarciu z siecią pliki aplikacji (też czcionka) są zapisane na telefonie. Bez internetu nie działa tylko analiza AI i pobieranie nowej wersji. Stan widać w Ustawieniach w sekcji „Praca bez internetu”, a brakujące pliki aplikacja pobiera ponownie, gdy jest sieć.
- **Nowe wersje** podmieniają tylko kod aplikacji. Dane w pamięci telefonu zostają, a zmiany bazy tylko dodają nowe zbiory.

## Znane ograniczenia i rzeczy do sprawdzenia

- **Mikrofon w trybie aplikacji.** [Unverified] Rozpoznawanie mowy z przeglądarki (Web Speech API) na iOS może być niedostępne po dodaniu do ekranu początkowego. Wtedy aplikacja pokaże komunikat, a zapasem jest mikrofon na klawiaturze iOS (dyktowanie), jeśli jest włączone w ustawieniach.
- **Testy.** Automatyczne testy działają w Chromium w rozmiarze iPhone'a, z symulowanym API i symulowanym rozpoznawaniem mowy. Na prawdziwym iPhonie i z prawdziwym API aplikacja nie była jeszcze testowana.
- **Dokładność.** [Inference] Szacunki ze zdjęć mogą odbiegać od rzeczywistości, szczególnie przy porcjach i ukrytym tłuszczu. Do tego służą ekran weryfikacji i podawanie gramów.
- **Trwałość danych.** [Unverified] Safari w pewnych warunkach może usunąć dane stron. Aplikacja prosi o trwałe przechowywanie, a status widać w Ustawieniach. Warto co jakiś czas eksportować kopię.
- **Apple Health i Garmin Connect.** Aplikacja webowa nie ma do nich dostępu, dlatego kalorie aktywne i kroki wpisuje się ręcznie.
- **Edycja planu.** Zapisanie planu na nowo zaczyna go od dzisiejszej wagi, więc postęp liczy się od nowa. Pomiary i bilans zostają.

## Rozwój

Wymagany Node.js 22.

```bash
npm install
npm run dev          # serwer deweloperski
npm run typecheck    # TypeScript
npm test             # testy jednostkowe (Vitest)
npm run test:e2e     # testy przeglądarkowe (Playwright, Chromium)
npm run build        # wersja produkcyjna w dist/
```

- **Chromium spoza Playwrighta:** `CHROMIUM_PATH=/ścieżka/do/chromium npm run test:e2e`.
- **Ikony:** `node scripts/generate-icons.mjs` generuje PNG z plików SVG w `public/`.

### Struktura

```
src/
  app.tsx              routing między ekranami
  views/               ekrany: Dziś, Nowy posiłek, Posiłek, Historia, Liczniki, Waga, Cel wagi, Moje produkty, Ustawienia
  components/          edytor posiłku, podsumowanie dnia, arkusz szybkiego dodawania, karta realności planu, mikrofon, ikony
  lib/
    analyze.ts         zapytanie do Claude (SDK Anthropic, odpowiedź JSON wg schematu, prompt)
    speech.ts          rozpoznawanie mowy (pl-PL)
    image.ts           pomniejszanie zdjęć i miniatury
    db.ts              zapis posiłków w IndexedDB
    nutrition.ts       sumy, przeliczanie gramów, udział makro
    weightPlan.ts      plan wagi: zapotrzebowanie, progi, propozycje, bilans, sprawdzenie realności
    dayGoals.ts        zapisane cele zakończonych dni
    frequent.ts        częste posiłki i ich wersje
    products.ts        Moje produkty: fakty dla AI, podpowiedzi, „Zapamiętać?”
    counters.ts        liczniki: sumy, średnie, prognozy, limity, serie
    counterAi.ts       opis statystyk licznika słowami (Claude)
    body.ts            profil, plan i źródło celu kalorii
    history.ts         statystyki do historii
    backup.ts          eksport i import kopii
    offline.ts         pliki aplikacji zapisane na telefonie (używa ich sw.ts)
    fileBackup.ts      druga kopia plików aplikacji w IndexedDB
    pwa.ts             rejestracja service workera i nowe wersje
tests/                 testy jednostkowe
e2e/                   testy Playwright
```

Technologie: Vite, Preact, TypeScript, vite-plugin-pwa (lista plików dla service workera i manifest), idb, zod, @anthropic-ai/sdk.
