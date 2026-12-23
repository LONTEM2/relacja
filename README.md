# Relacja

Piszesz SQL po lewej, a po prawej od razu powstaje diagram UML bazy: tabele, opisy, klucze i relacje. Program na Windows w jednym pliku `.exe`, po polsku.

![Edytor SQL i diagram bazy sklepu](docs/relacja.png)

## Pobierz

**[Relacja.exe](https://github.com/LONTEM2/relacja/releases/latest/download/Relacja.exe)** (2,3 MB). Nie wymaga instalacji.

Windows może ostrzec, że wydawca jest nieznany, bo plik nie jest podpisany certyfikatem. Potrzebny jest składnik Microsoft WebView2; jeśli go brakuje, program o tym powie.

## Co potrafi

- **Kompiluje w trakcie pisania.** Błędy są po polsku i wskazują miejsce w kodzie, a wyniki zapytań pojawiają się pod edytorem.
- **Rysuje diagram UML.** Pokazuje klucze główne i obce, krotność relacji oraz opisy z komentarzy w SQL. Tabele można przesuwać, a diagram zapisać jako PNG lub SVG.
- **Trzyma kilka baz naraz.** Można je pokazać obok siebie w dzielonych panelach. Praca zapisuje się sama.
- **Podpowiada.** Komendy, tabele, kolumny i gotowy `JOIN` z klucza obcego.
- **Ma dokumentację SQL.** 173 hasła z przykładami do uruchomienia i wyszukiwarką po polsku.
- **Eksportuje bazę** do pliku SQLite `.db`.

![Dokumentacja SQL z wyszukiwarką](docs/dokumentacja.png)

## Skróty

| Klawisze | Działanie |
|---|---|
| <kbd>F1</kbd> | dokumentacja SQL |
| <kbd>Ctrl</kbd>+<kbd>T</kbd> | nowa baza |
| <kbd>Ctrl</kbd>+<kbd>B</kbd> | lista skrótów, w tym dzielenie paneli |
| <kbd>Tab</kbd> | wstawia podpowiedź |

## Ograniczenia

Relacja rozpoznaje składnię MySQL, PostgreSQL, SQL Server, Oracle i SQLite, ale wykonuje kod na wbudowanym SQLite. Procedury składowane i część rzadszej składni (np. `CROSS APPLY`, `LATERAL`) są pomijane. Przed użyciem skryptu w docelowej bazie sprawdź go w niej.

## Budowanie ze źródeł

Potrzebne: Windows, Node.js, .NET SDK i Git Bash.

```sh
cd src
npm ci
sh build.sh
```

Skrypt uruchamia testy i tworzy `Relacja.exe` w katalogu głównym. Testy interfejsu działają na gotowym exe: `node test/ui-a.mjs <katalog tymczasowy>` (tak samo `ui-b` do `ui-e`).

## Z czego powstała

JavaScript, CodeMirror 6, sql.js (SQLite w WebAssembly), elkjs oraz C# z WebView2.

## Licencja

Kod Relacji: [MIT](LICENSE). Wbudowane biblioteki i krój pisma mają własne licencje, zebrane w [LICENCJE.txt](LICENCJE.txt).
