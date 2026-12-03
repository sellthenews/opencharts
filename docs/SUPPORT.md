# Pasek wsparcia

Kwoty na pasku w stopce biorą się wyłącznie z `src/config/support.ts`.
Nic nie jest liczone z sieci i nic nie jest dopisywane w kodzie strony.

Żeby zmienić cel albo zebraną kwotę, edytuj ten plik i wdróż stronę:

- `month` — miesiąc, którego dotyczą liczby, w postaci `YYYY-MM` (na przykład `2026-12`).
- `goalUsd` — miesięczny koszt w dolarach. Domyślnie `20`.
- `raisedUsd` — ile już wpłynęło w tym miesiącu, w dolarach. Domyślnie `0`.
  Na początku każdego miesiąca ustaw to z powrotem na `0` i zmień `month`.

Pasek pokazuje `raisedUsd / goalUsd`. Powyżej 100% pasek jest pełny, a procent w tekście
zostaje prawdziwy.

Płatność:

- `xrpAddress` — klasyczny adres XRPL. Puste pole ukrywa przycisk Xaman i pokazuje
  informację, że adres nie jest jeszcze ustawiony.
- `destinationTag` — liczba albo `null`, gdy konto nie używa tagu.
- `kofiUrl` i `githubSponsorsUrl` — pełne adresy `https://`. Puste pole ukrywa link.
