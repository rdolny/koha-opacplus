# OPAC+ — tryb dodatkowych narzędzi (Koha 25.11)

## Wdrożenie
1. Koha → Administracja → Preferencje systemowe → szukaj `OPACUserJS`.
   Wklej na końcu całą zawartość `opacplus.js` i zapisz.
2. Preferencja `OPACUserCSS`: wklej na końcu `opacplus.css` i zapisz.
3. Odśwież OPAC. W prawym dolnym rogu pojawi się przełącznik **Narzędzia** oraz przycisk ⚙.

Bez włączenia przełącznika żaden dodatek się nie uruchamia, więc OPAC działa standardowo.
Stan zapamiętuje przeglądarka czytelnika (localStorage), osobno na każdym komputerze.
Przycisk ⚙ pozwala wyłączyć pojedyncze narzędzia z pakietu.

## Dodatki w pakiecie
| id | Nazwa | Gdzie działa |
|---|---|---|
| `facetwidth` | Szerokość panelu faset: strzałki ◀ ▶ przy nagłówku „Dostosuj wyszukiwanie” zmieniają klasy siatki (fasety `col-lg-N`, wyniki `col-lg-(12-N)`), N od 2 do 10, domyślnie 2. Ustawienie zostaje na kolejnych stronach wyników. Strzałki widać od 992 px szerokości ekranu. | lista wyników (`body#results`) |
| `facetcollapse` | Linki „Rozwiń wszystkie \| Zwiń wszystkie” na górze listy faset (przełączają `.facet-collapse` i `.facet-toggle`). | lista wyników (`body#results`) |
| `facetactivefirst` | Aktywne fasety na górze: grupy faset z wybraną, wykluczoną lub alternatywną wartością (oraz „Dostępność”, gdy zawężono do dostępnych) idą na początek listy, pod linkami rozwiń/zwiń i dodatkowymi filtrami (`#search-filters`). Reszta zachowuje kolejność administratora. | lista wyników (`body#results`) |
| `facetexclude` | Fasety wykluczające (tylko Elasticsearch): przycisk „−” przy wartości fasety dokłada `limit=-pole:wartość`, co Koha zamienia na `-pole:("wartość")`. Aktywne wykluczenia są w sekcji „Wykluczone” (z przyciskiem usunięcia) pod dodatkowymi filtrami. Zapis `limit=pole:-wartość` nie działa, bo Koha ujmuje wartość w cudzysłów. | lista wyników (`body#results`) |
| `facetor` | Fasety łączone przez LUB (tylko Elasticsearch): zielone pole przed wartością fasety; zaznacz kilka i kliknij „Zastosuj wybrane (LUB)”. Dodaje `limit=mc-pole:wartość`, a Koha łączy limity `mc-` tego samego pola przez OR (różne pola przez AND). Aktywne alternatywy są w sekcji „Dowolna z (LUB)”. | lista wyników (`body#results`) |
| `compactresults` | Zwięzła lista wyników: przełącznik „Widok: Pełny \| Zwięzły” na pasku nad wynikami, na lewo od sortowania. Zwięzły pokazuje tylko tytuł z odpowiedzialnością (245$c) i szczegóły wydania (260 / RDA 264) oraz menu akcji; ukrywa okładki i pozostałe pola. Wybór zapamiętywany. | lista wyników (`body#results`) |
| (zawsze) | Komunikat nad wynikami o wykluczeniach („Wyniki nie zawierają: …”) i alternatywach („Wyniki zawężone do dowolnej z wartości: …”) z linkami usuwającymi. Pojawia się, gdy w adresie są takie limity, a odpowiednia sekcja w fasetach nie jest widoczna (przełącznik lub dodatek wyłączony); ma też przycisk włączenia narzędzi. | lista wyników |

Wyłączenie przełącznika przywraca oryginalne klasy kolumn. Szerokość jest zapisana pod kluczem `koha_opac_facet_width`, tym samym co we wcześniejszym skrypcie, więc dotychczasowe ustawienia czytelników zostają. Stare skrypty (szerokość faset, rozwiń/zwiń wszystkie) trzeba usunąć z OPACUserJS, bo inaczej oba będą działać naraz.

## Jak dodać własne narzędzie
Dopisz na końcu `OPACUserJS` blok:

```js
OpacPlus.register({
    id: 'moje-narzedzie',
    name: 'Nazwa w panelu',
    description: 'Krótki opis',
    pages: ['results'],          // id <body>, np. opac-main, results, opac-detail, opac-user; albo '*'
    enable: function () { /* dodaj elementy / nasłuchy */ },
    disable: function () { /* usuń wszystko, co dodało enable */ }
});
```

Zasada: `disable()` musi cofnąć wszystko, co zrobiło `enable()`, bo przełącznik działa bez przeładowania strony.
Style dodatku najlepiej uzależniać od klas, które dodatek dokłada (jak `opacplus-fw-h2`),
albo od klasy `html.opacplus-on`, która jest obecna zawsze, gdy tryb jest włączony.

## API (konsola przeglądarki)
`OpacPlus.isOn()`, `OpacPlus.setOn(true|false)`, `OpacPlus.toggle()`, `OpacPlus.setAddon(id, true|false)`, `OpacPlus.list()`, `OpacPlus.store.get/set(klucz, wartość)`.

## Uwagi
- Przełącznik jest pływający (prawy dolny róg), bo działa niezależnie od motywu i nagłówka. Można go przenieść do paska nawigacji, jeśli wolisz.
- Kod jest czystym JavaScriptem, nie wymaga jQuery ani pluginu Koha.
- Przy kolejnej aktualizacji Koha warto sprawdzić selektory w dodatkach (`#facetcontainer`, `#search-facets h2`, `.maincontent`).
