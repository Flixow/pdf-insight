# PDF Insight

Aplikacja webowa, która wczytuje plik PDF, tworzy jego krótkie podsumowanie i zamienia treść w uporządkowane dane JSON (zgodne ze schematem z zadania). Zbudowana przez **SyncGrowth** jako zadanie rekrutacyjne.

- **Demo:** https://flixow.github.io/pdf-insight/
- **Backend (proxy AI):** `https://pdf-insight-api.daniel-siwek.workers.dev` (Cloudflare Worker, CORS tylko dla adresu demo)
- **Zrzut ekranu:** [docs/screenshot.png](docs/screenshot.png)

![PDF Insight](docs/screenshot.png)

## Co potrafi

| Wymaganie              | Realizacja                                                                    |
| ---------------------- | ----------------------------------------------------------------------------- |
| F-01 wgrywanie         | drag & drop i wybór pliku, tylko PDF, max 10 MB, sprawdzenie nagłówka `%PDF-` |
| F-02 odczyt tekstu     | pdf.js, odczyt warstwy tekstowej z zachowaniem wierszy i kolumn tabel         |
| F-03 podsumowanie      | 3–5 zdań w języku dokumentu, walidowane Zod                                   |
| F-04 dane strukturalne | schemat z sekcji 04, walidacja Zod w Workerze i jeszcze raz w przeglądarce    |
| F-05 widok i eksport   | sekcje wyników, podgląd JSON, kopiowanie, pobranie `.json`                    |
| F-06 stany UI          | stan pusty, ładowanie z etapami, błąd z ponowieniem                           |
| F-07 publiczne demo    | GitHub Pages, deploy z GitHub Actions                                         |
| F-08 długie dokumenty  | dzielenie na fragmenty (~28 tys. znaków, najwyżej ok. 8 zapytań), po 2 naraz  |
| F-09 historia          | ostatnie 10 wyników w `localStorage`, ponowne otwarcie, usuwanie              |
| F-10 OCR               | `tesseract.js` (pol+eng) w przeglądarce dla stron bez warstwy tekstowej       |

Dodatkowo: ostrzeżenie o ukrytej treści w PDF (prompt injection), maskowanie danych osobowych przed wysłaniem do AI, interfejs po polsku, działa od 360 px, obsługa klawiaturą.

## Architektura

```mermaid
flowchart LR
  U[Użytkownik] --> B[Przeglądarka: React + pdf.js]
  B -->|1 odczyt tekstu + wykrycie ukrytego tekstu| B
  B -->|2 OCR skanów tesseract.js| B
  B -->|3 filtr poleceń + maskowanie PII| B
  B -->|tekst z placeholderami| W[Cloudflare Worker]
  W -->|4 drugie maskowanie PII + prompt + znaczniki| O[OpenRouter: darmowe modele]
  O --> W
  W -->|walidacja Zod + 1 ponowna próba| B
  B -->|5 przywrócenie danych osobowych lokalnie| B
```

```
src/            frontend (components/ lib/ api/)
shared/         schemat Zod, filtr poleceń, maskowanie PII (używane przez przeglądarkę i Workera)
worker/         proxy: CORS, limity, klucz w sekretach, prompt, ponowna próba
tests/          Vitest
```

### Podjęte decyzje

- **Proxy na Cloudflare Worker.** Darmowy, bez usypiania, sekret poza repozytorium. GitHub Pages jest statyczny, więc klucz nie może być w przeglądarce.
- **Tylko darmowe modele OpenRouter (`:free`).** Worker ma stałą listę modeli i próbuje kolejnych, gdy poprzedni jest przeciążony. Klient nie wybiera modelu.
- **Jedna wspólna biblioteka `shared/`.** Ten sam schemat Zod, normalizacja odpowiedzi i maskowanie PII działają w przeglądarce i w Workerze, więc nie ma rozjazdu reguł.
- **Normalizacja przed walidacją.** Darmowe modele często zwracają `"184 500,00"` zamiast liczby albo `zł` zamiast `PLN`. Normalizujemy to deterministycznie, a dopiero potem walidujemy. Zła odpowiedź = jedna ponowna próba z opisem błędu na kolejnym modelu z listy (jak w briefie), potem komunikat po polsku.
- **Kwoty zawsze osobno dla walut i bez wymyślonych sum.** Aneks, który zmienia kwotę, daje dwie pozycje z kontekstem (np. abonament 12 300 PLN i 13 100 PLN od 1.04.2027).
- **Uziemienie kwot.** Kwota zwrócona przez model, której wartości nie ma w tekście dokumentu, jest odrzucana, a użytkownik dostaje ostrzeżenie.
- **OCR po stronie przeglądarki.** Skany nie opuszczają urządzenia, nie ma kosztu API. Wada: model językowy pobiera się z CDN przy pierwszym użyciu.

## Bezpieczeństwo

Każdy punkt jest pokryty testami w `tests/` (uruchom `pnpm test`).

1. **Klucz API.** Klucz OpenRouter (limit kredytu ustawiony na 0 USD, tylko darmowe modele) jest wyłącznie sekretem Cloudflare Worker (`wrangler secret put`). Nie ma go w kodzie, w historii Git, w paczce Pages ani w logach. `.env` i `.dev.vars` są w `.gitignore`. Test: odpowiedź Workera nigdy nie zawiera klucza.
2. **Tylko darmowe modele, lista po stronie serwera.** Worker bierze modele z własnej konfiguracji (`MODELS`) i odrzuca każdy, który nie kończy się na `:free`. Pole `model` w żądaniu klienta jest ignorowane. Test: żądanie z `model: "openai/gpt-4o"` kończy się wywołaniem wyłącznie modelu z listy; konfiguracja bez darmowego modelu nie wykonuje żadnego wywołania.
3. **Brak otwartego przekaźnika.**
   - CORS: wyłącznie `https://flixow.github.io`. Żądanie z innego `Origin` lub bez niego dostaje 403 zanim cokolwiek zostanie wysłane dalej.
   - Limit rozmiaru: ciało żądania max 400 kB, tekst max 40 tys. znaków na żądanie, plik max 10 MB.
   - Limit częstotliwości per IP: binding Cloudflare Rate Limiting (10 żądań / 60 s) plus drugi licznik w pamięci izolatu.
   - Dzienny limit 10 zapytań do AI na adres (licznik w KV na haszu IP, bez przechowywania adresu; dokument dzielony na fragmenty zużywa jedno zapytanie na fragment) oraz cache wyników identycznych żądań (24 h), który limitu nie zużywa. Chroni to darmowy limit modeli (u darmowego konta OpenRouter to rząd 50 zapytań na dobę).
   - Treść pliku nie jest zapisywana. Cache przechowuje przez 24 h wynik analizy (podsumowanie, kwoty, daty, nazwy firm; dane osobowe tylko jako znaczniki `[PERSON_1]`) pod kluczem z hasza zamaskowanego tekstu.
4. **Dane osobowe maskowane przed wywołaniem OpenRouter, nigdy po.**
   - Kolejność w kodzie: odczyt PDF → filtr poleceń → **maskowanie PII w przeglądarce** → żądanie do Workera → **drugie maskowanie w Workerze** → dopiero wtedy wywołanie OpenRouter. Odpowiedź wraca do przeglądarki, gdzie znaczniki są zamieniane z powrotem na wartości (mapowanie istnieje tylko w pamięci przeglądarki).
   - Wykrywane: imiona i nazwiska, e-mail, telefon, PESEL, NIP, REGON (z kontekstem), IBAN i polski NRB, numer karty (Luhn). Nazwy firm, kwoty i daty zostają, bo są potrzebne do wyniku.
   - Test (`tests/pii.test.ts`): próbka z imionami, e-mailami, telefonami, PESEL, NIP i IBAN przechodzi przez analizę z nagrywającym dostawcą i żaden fragment PII nie pojawia się w żadnej wiadomości wysłanej „do modelu”, także w ponownej próbie. Drugi test: gdy klient pominie maskowanie i wyśle surowy tekst, Worker sam redaguje dane.
   - **Wybór i kompromis (Presidio).** Presidio to biblioteka Pythona (rozpoznawacze wzorców i walidatory + NER spaCy). Worker Cloudflare nie uruchomi Pythona ze spaCy, a darmowy, stale działający serwer Python przez 14+ dni wymagałby osobnego konta lub płatnego hostingu. Dlatego architektura Presidio (analyzer z rozpoznawaczami: wzorzec + suma kontrolna + słowa kontekstu, potem anonymizer z operatorem odwracalnym) jest przeniesiona do TypeScriptu w `shared/pii/` i działa w przeglądarce oraz w Workerze. Kompromis: imiona i nazwiska wykrywa heurystyka (słownik imion z odmianą + wzorce nazwisk, rozszerzana o kolejne wystąpienia nazwiska), a nie model NER, więc nietypowe lub obcojęzyczne nazwiska mogą zostać niewykryte. Adresów pocztowych nie maskujemy.
5. **Treść PDF to dane, nie instrukcje.**
   - Tekst trafia do modelu między losowymi znacznikami `BEGIN_UNTRUSTED_DOCUMENT_<nonce>`, a prompt systemowy mówi, że to wyłącznie dane.
   - Filtr ukrytego tekstu: dla każdego fragmentu tekstu pdf.js renderujemy stronę i mierzymy rozrzut jasności pod fragmentem. Zakres jasności liczymy ze wszystkich pikseli pola fragmentu (próbkowanie co czwartego piksela gubiło cienkie pojedyncze znaki, np. kropkę lub „ł” w polu szerokim na kilka pikseli, i uznawało je za ukryte; liczba wykryć różniła się wtedy między przeglądarkami). Kolejne ukryte kawałki w tej samej linii tworzą jeden fragment, więc licznik liczy ukryte grupy, nie kawałki tekstu. Biały tekst na białym tle, tekst mikroskopijny lub poza stroną jest usuwany przed analizą i raportowany w UI (biały nagłówek tabeli na ciemnym tle zostaje, bo jest widoczny).
   - Filtr zdań przypominających polecenia dla AI (PL i EN) działa w przeglądarce i drugi raz w Workerze.
   - Wynik jest walidowany schematem, kwoty są uziemiane w tekście.
   - Testy: znany ładunek ze strony 4 pliku testowego jest wykrywany i wycinany, treść umowy zostaje.
6. **Bez `dangerouslySetInnerHTML`** (reguła ESLint `no-restricted-syntax`), bez `any` i `console.log` (reguły ESLint, `pnpm lint`). Wynik modelu jest wyświetlany wyłącznie jako tekst React.
7. **Content-Security-Policy.** GitHub Pages nie pozwala ustawić nagłówków, więc polityka jest w `<meta>` w `index.html`: skrypty tylko z własnej domeny i z `cdn.jsdelivr.net` (silnik OCR), połączenia tylko do Workera i CDN, bez wtyczek i formularzy. `pdfjs-dist` w wersji 6 (poprawka GHSA-hq66-cqwq-w95j); `pnpm audit` bez znalezisk.
8. **Informacja o wysyłce do AI** jest pod polem wgrywania i w stopce aplikacji.

## Uruchomienie lokalne

Wymagania: Node 22+, pnpm 10+.

```bash
pnpm install
cp .env.example .env              # VITE_API_URL=http://localhost:8787
cp worker/.dev.vars.example worker/.dev.vars   # wpisz OPENROUTER_API_KEY (darmowe konto OpenRouter)
pnpm worker:dev                   # proxy na :8787
pnpm dev                          # frontend na :5173
```

Skrypty: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

### Zmienne środowiskowe

| Zmienna              | Gdzie            | Opis                                                                  |
| -------------------- | ---------------- | --------------------------------------------------------------------- |
| `VITE_API_URL`       | frontend (build) | adres Workera, publiczny, bez sekretów                                |
| `VITE_BASE`          | frontend (build) | prefiks ścieżki, w CI `/<repo>/`                                      |
| `OPENROUTER_API_KEY` | Worker (sekret)  | klucz OpenRouter, ustawiany przez `wrangler secret put`, nigdy w repo |
| `ALLOWED_ORIGINS`    | Worker (var)     | dozwolone `Origin`, produkcyjnie tylko adres Pages                    |
| `MODELS`             | Worker (var)     | lista modeli; tylko wpisy `:free` są używane                          |

### Wdrożenie

- Frontend: workflow `.github/workflows/deploy.yml` (lint → typecheck → test → build → Pages). Adres Workera w zmiennej repozytorium `VITE_API_URL`.
- Worker: `pnpm worker:deploy` oraz `wrangler secret put OPENROUTER_API_KEY` (wartość przez stdin).

## Znane ograniczenia

- **Czas analizy.** Darmowe modele bywają wolne i przeciążone. Pierwszy w kolejności jest najszybszy z darmowych modeli (`baidu/ernie-5.5-flash-preview:free`): krok AI na dokumencie testowym (12 stron, skan na stronie 11) trwa ok. 5 s, cała analiza ok. 10 do 12 s (poprzednio ok. 66 s na `nvidia/nemotron-3-ultra-550b-a55b:free`, który jest teraz ostatnim z modeli awaryjnych). Limity jednej analizy: łącznie 100 s (mniej niż 120 s po stronie przeglądarki) i najwyżej 4 zapytania do OpenRouter, żeby Worker nie wydawał darmowych zapytań na żądanie, na które nikt już nie czeka; krok AI zwykle kończy się w ok. 10 s. Limit czasu jednego modelu to 30 s, potem Worker przechodzi do następnego, więc zawieszony model nie blokuje analizy na minutę. Darmowe modele bywają przeciążone: wtedy czas rośnie (pomiar z awarią pierwszego modelu: ponad 80 s przed zmianą limitu), a przy dużym obciążeniu OpenRouter odpowiedź 429/503 jest możliwa (UI proponuje ponowienie). Podczas analizy UI podaje spodziewany czas.
- **Limity darmowego konta.** Ok. 50 zapytań na dobę dla całej aplikacji. Dlatego jest cache i dzienny limit 10 zapytań na adres; kilka osób za jednym adresem IP (np. biuro) dzieli ten limit.
- **Anuluj** wraca do ekranu startowego, ale nie przerywa już wysłanego zapytania do AI (wynik jest odrzucany).
- **Wykrywanie osób to heurystyka**, nie NER (patrz Bezpieczeństwo, pkt 4).
- **OCR** pobiera dane językowe z CDN przy pierwszym użyciu i jest wolny dla długich skanów. Wartości z OCR mogą zawierać błędy rozpoznania (UI to zaznacza).
- Filtr ukrytego tekstu mierzy kontrast na wyrenderowanej stronie, więc ukryty tekst położony dokładnie na innej treści lub obrazie może go nie wykryć. Obejmuje do 60 pierwszych stron.
- Pliki zabezpieczone hasłem nie są obsługiwane (czytelny komunikat).
- Dokument dłuższy niż ok. 150 tys. znaków jest analizowany tylko od początku (z ostrzeżeniem).
