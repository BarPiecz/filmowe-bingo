# Bingo filmowe

Bingo z tropami z komedii akcji. Każdy gracz ma swoją planszę, a wyniki z kolejnych filmów składają się na turniej.

Statyczna strona bez budowania: wystarczy włączyć GitHub Pages dla głównego katalogu.

## Jak łączą się telefony

Kto zakłada pokój, dostaje link i kod QR z losowym kluczem. Każdy telefon trzyma całą grę w `localStorage` i wysyła ją innym przez trzy publiczne brokery MQTT (EMQX, HiveMQ, Mosquitto). Dane są szyfrowane kluczem z linku (AES-GCM), więc brokery ich nie odczytają. Kto ma link, ten może grać i zmieniać wszystko w pokoju. Publiczne brokery nie dają gwarancji działania. Gdy nie ma łączności, gra działa dalej i wyrównuje się po powrocie sieci. Listę brokerów zmienia się w `sync.js` (`BROKERS`).

## Pliki


- `game.js`: zasady, losowanie i punktacja (bez DOM)
- `sync.js`: łączenie zmian, szyfrowanie i sieć
- `app.js`: widoki i obsługa dotyku
- `npm test`: testy zasad i łączenia zmian
- `npm start`: podgląd lokalny

## Licencje

W `vendor/` są mqtt.js 5.18.1 i qrcode-generator 2.0.4 (obie MIT). Kroje Titan One i Barlow Condensed są na licencji SIL Open Font License 1.1.
