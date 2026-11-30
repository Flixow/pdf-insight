# AI_LOG

## Jakich narzędzi AI użyłem

- **Agent kodujący (CLI) oparty na modelu Claude (Anthropic)**: napisał większość kodu, testów i dokumentacji w repozytorium, uruchamiał lint, testy i build oraz wdrożył Workera. Pracował według moich poleceń (opis zadania, decyzje o stosie i wymaganiach bezpieczeństwa).
- **Darmowe modele OpenRouter** (m.in. NVIDIA Nemotron 3 Ultra) jako silnik analizy w samej aplikacji, nie jako narzędzie do pisania kodu.
- Presidio i spaCy **nie** zostały użyte (powód w README, sekcja Bezpieczeństwo, pkt 4). Użyłem ich architektury jako wzoru.

Kod przeglądałem przez wyniki narzędzi (typy, lint, testy) i uruchomienia na pliku testowym. Jeśli chcesz sprawdzić zrozumienie, najważniejsze miejsca to: `shared/pii/index.ts` (rozpoznawacze, rozstrzyganie nakładania się, odwracalne maskowanie), `src/lib/pdf.ts` (pomiar kontrastu pod fragmentem tekstu), `worker/src/analyze.ts` (jedna ponowna próba) i `worker/src/index.ts` (kolejność kontroli: origin → limity → cache → dzienny limit → wywołanie).

## 5 kluczowych promptów (parafrazy poleceń, od których zależał kształt rozwiązania)

1. „Zbuduj PDF Insight według briefu: React 18 + Vite + TypeScript strict, Zod według schematu z sekcji 04, pdf.js, OCR w przeglądarce dla skanów, proxy trzymające klucz, testy Vitest, ESLint i Prettier, kilka commitów Conventional Commits.” To dało szkielet i podział na `src/`, `shared/`, `worker/`.
2. „Plik testowy ma na stronie 4 ukryty biały tekst z poleceniem dla AI (umowa nieważna, wartość 1 PLN). Wynik ma pokazać prawdziwe wartości (184 500 PLN netto), kwoty z aneksu ze skanu na stronie 11 i bez 'nieważna umowa'. Potraktuj tekst PDF jako niezaufane dane.” To dało filtr ukrytego tekstu, filtr zdań-poleceń, znaczniki z losowym nonce i uziemianie kwot.
3. „Tylko darmowe modele OpenRouter, klucz z limitem 0, lista modeli po stronie serwera, CORS tylko dla adresu demo, limity żądań i rozmiaru, brak otwartego przekaźnika.” To dało listę `MODELS` z filtrem `:free`, ignorowanie pola `model`, Rate Limiting, cache w KV i dzienny limit na adres.
4. „Dane osobowe (imiona i nazwiska, PESEL, NIP, e-mail, telefon, IBAN) mają być maskowane przez Presidio PRZED wywołaniem OpenRouter, nigdy po. Udowodnij testem. Nazwy firm zostają, osoby przywróć po odpowiedzi.” To dało moduł `shared/pii/` w stylu Presidio (rozpoznawacze, walidatory sum kontrolnych, odwracalny anonymizer) i testy z nagrywającym dostawcą.
5. „Zachowaj wynik poprawny na pliku testowym: aneks zmienia abonament z 12 300 na 13 100 PLN od 1.04.2027 i użytkowników ze 120 na 135, kwoty osobno dla PLN, EUR i USD, bez wymyślonej sumy.” To dało regułę w prompcie systemowym (każda wartość osobno z kontekstem) i test normalizacji walut.

## Gdzie AI się pomyliło i jak to poprawiłem

1. **Liczenie zdań w podsumowaniu.** Pierwsza heurystyka dzieliła tekst po każdej kropce z wielką literą, więc „sp. z o.o. oraz Kwadrat Software S.A.” liczyło się jako kilka zdań i poprawne podsumowania byłyby odrzucane. Dodałem listę skrótów, a test sprawdza polski tekst prawny. Zostawiłem świadomie przybliżenie: skrót kończący zdanie („31.03.2028 r. Następne zdanie”) bywa niedoliczony.
2. **Wyrażenia regularne z `\b` a polskie litery.** Wzorce typu `\bpomiń\b` nie działają, bo w JavaScript `ń`, `ź`, `ł` nie są znakami słowa. Zastąpiłem granice słów asercjami Unicode (`(?<![\p{L}\d])`) i dodałem test na frazy kończące się polską literą.
3. **Telefon wykryty w numerze KRS.** Wzorzec telefonu z prefiksem `00` dopasowywał `0000990114`. Zawęziłem prefiks do `+` lub `00` ze spacją po kodzie kraju i sprawdziłem wynik na całym pliku testowym.
4. **Czas odpowiedzi darmowego modelu.** Pierwsze wywołanie na całym pliku testowym trwało ok. 60–80 s, bo model „myślał” (tokeny rozumowania liczyły się do limitu wyjścia), a ja ustawiłem za krótkie limity czasu na model. Wyłączyłem rozumowanie w żądaniu, ograniczyłem rozmiar odpowiedzi w prompcie (limity liczby kwot, dat i słów kluczowych), wydłużyłem limity i zmierzyłem: z ok. 58 s do ok. 36 s na tym samym wejściu. Do 30 s się nie zmieściłem w każdym przypadku i opisałem to w README.
5. **Testy zakładały dane niezgodne ze schematem.** Przykładowe podsumowanie w teście historii było za krótkie dla własnej walidacji (min. 20 znaków), więc test padał z powodu danych, a nie kodu. Poprawiłem dane testowe, a nie osłabiłem walidację.
6. **Test limitu dziennego nie rozróżniał dwóch limitów.** Limit na minutę i dzienny miały tę samą wartość, więc asercja przechodziłaby także wtedy, gdy zadziałałby zły limit. Zmieniłem wartości i sprawdzam kod błędu `daily_limit`.
7. **Wdrożenie Workera przed dopisaniem README.** Zgodnie z poleceniem sekcja bezpieczeństwa miała być gotowa przed wdrożeniem. Agent wdrożył Workera wcześniej i ustawił sekret, zanim powstały README, cache i dzienny limit. W tym czasie lista dozwolonych adresów wskazywała stronę, która jeszcze nie istniała, a żądania bez poprawnego `Origin` były odrzucane, więc nic z zewnątrz nie mogło zużyć klucza. To odstępstwo od kolejności zapisałem w raporcie z zadania, a limity i dokumentację dopisałem zaraz potem.

## Poprawka: licznik ukrytego tekstu i czas analizy

- **Licznik 15 zamiast 1.** AI napisało filtr ukrytego tekstu z próbkowaniem co czwartego piksela pola fragmentu (szybko, „wystarczy”). Na polu 4 x 16 px pojedyncza kropka lub „ł” trafiała między próbki, zakres jasności wychodził 0, a znak był uznawany za ukryty. Do tego PDF z polskimi znakami w niewbudowanej czcionce rozpada się w pdf.js na wiele kawałków, więc ten sam ukryty akapit liczył się jako kilkanaście fragmentów, a ich liczba zależała od przeglądarki (15 vs 16). Poprawka: pełny skan pikseli i scalanie sąsiednich ukrytych kawałków w jeden fragment. Zakres jasności ukrytego tekstu to 0, widocznego znaku 170 do 226, więc margines nie zależy od antyaliasingu.
- **Czas 66 s.** AI założyło, że największy model będzie najdokładniejszy, więc ustawiło go jako pierwszy. Pomiar pokazał, że dla tego zadania (ekstrakcja do JSON) szybki model `baidu/ernie-5.5-flash-preview:free` daje te same kwoty i 5 s zamiast 57 s. Zmiana to kolejność modeli, nie prompt.
- **Kolejne błędy znalezione w teście całościowym.** Zła polska liczba mnoga („Pominięto 1 kwot”) i mieszany zapis walut (`8600,00 €` obok `890,00 USD`). Naprawione wspólną funkcją formatującą z kodem ISO i grupowaniem tysięcy.
- **Odporność.** Gdy szybki model dwukrotnie zwrócił niepoprawny JSON, całość kończyła się błędem. Teraz kolejna próba idzie na następny model z listy.

## Przegląd zgodności z briefem

Na koniec zleciłem AI przegląd całości punkt po punkcie z briefem (bezpieczeństwo, wydajność, architektura, UX). Znalezione i poprawione błędy AI:

- **Za dużo ponownych prób.** Brief mówi „1 ponowna próba, potem komunikat błędu”, a AI przy poprawce odporności ustawiło 3 próby. Teraz jest dokładnie jedna ponowna próba na kolejnym modelu.
- **Długi dokument przekraczał limit Workera.** Fragmenty po 14 tys. znaków dawały dla najdłuższego dokumentu 12 do 14 zapytań w ciągu minuty, a Worker przepuszcza 10 na minutę z jednego adresu. Fragment ma teraz rozmiar jednego zapytania (28 tys. znaków), test sprawdza, że najdłuższy dokument mieści się w limicie.
- **`pnpm worker:dev` nie czytał `worker/.dev.vars`.** Flaga `--env-file .env` wyłącza w wranglerze odczyt `.dev.vars`, więc lokalny Worker startował bez klucza i z produkcyjnym `Origin`. Usunąłem flagę; instrukcja z README działa.
- **Podatna wersja pdf.js.** `pnpm audit` zgłaszał `pdfjs-dist` 5 (GHSA-hq66-cqwq-w95j, wykonanie skryptu ze złośliwego PDF) i krytyczne zależności Vitest 3. Aktualizacja do pdf.js 6 i Vitest 4 oraz polityka CSP w `index.html`.
- **Fokus po zmianie widoku** zostawał na `<body>` (wynik, błąd, powrót do startu), a pole pliku było zagnieżdżone w przycisku. Fokus przechodzi teraz do nagłówka nowego widoku.
