# Monster napló

Fotós napló a megivott Monsterekről. Telefonra telepíthető webapp (PWA): Androidon és iPhone-on
is a kezdőképernyőről indul, és internet nélkül is működik.

- A zöld gomb a kamerát nyitja meg, a kép az aznapi dátumhoz kerül. Kép nélkül nem lehet menteni.
- A beírt ízeket megjegyzi, legközelebb egy koppintással választhatók.
- Egy naphoz több doboz is tartozhat, és korábbi naphoz utólag is adható kép a galériából.
- Statisztika: havi darabszám, heti átlag, sorozat és szünet, a hét napjai, napszakok, kedvenc ízek.
- Havi recap: a hónap végén magától elkészül, és a következő hónap első megnyitásakor felugrik.
- A képek csak a telefonon vannak, sehova nem töltődnek fel. Mentés és visszatöltés: Ízek → jobb felső ikon.

## Telefonra telepítés

Az app címe: **https://cybersamurai64.github.io/MonsterTracker/**
(GitHub Pages; a `main` ágra feltöltött módosítás pár percen belül kikerül, build lépés nincs.)

- **Android (Chrome):** nyisd meg a címet → ⋮ menü → *Hozzáadás a kezdőképernyőhöz* / *Telepítés*.
- **iPhone (Safari):** nyisd meg a címet → Megosztás → *Főképernyőhöz adás*.

Előbb telepítsd, és csak utána kezdd el használni: iPhone-on a telepített app nem látja a Safariban
felvett képeket.

## Kipróbálás gépen

```powershell
node tools/dev-server.mjs
```

Ezután: http://localhost:5173

## Módosítás után

Tesztek:

```powershell
node --test tests/*.test.mjs
```

Növeld a `VERSION` értékét az `sw.js` elején, különben a telefon a régi változatot futtatja tovább.
A frissítés az app teljes bezárása és újranyitása után jelenik meg.
