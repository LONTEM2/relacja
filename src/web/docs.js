// Dokumentacja SQL. Wpis: [nazwa, składnia, opis, przykład, opcje]. Przykłady działają na DEMO i są sprawdzane w testach.
// opcje: x = podgląd nie wykonuje, a = dodatkowe słowa wyszukiwania, d = dialekty
export const DEMO = `CREATE TABLE klienci (
  id INT PRIMARY KEY,
  imie VARCHAR(50) NOT NULL,
  miasto VARCHAR(50),
  email VARCHAR(100) UNIQUE
);
CREATE TABLE produkty (
  id INT PRIMARY KEY,
  nazwa VARCHAR(80) NOT NULL,
  cena DECIMAL(10,2) NOT NULL,
  stan INT NOT NULL DEFAULT 0
);
CREATE TABLE zamowienia (
  id INT PRIMARY KEY,
  klient_id INT NOT NULL REFERENCES klienci(id),
  data DATE NOT NULL,
  kwota DECIMAL(10,2) NOT NULL
);
CREATE TABLE pracownicy (
  id INT PRIMARY KEY,
  imie VARCHAR(50) NOT NULL,
  dzial VARCHAR(30) NOT NULL,
  pensja DECIMAL(10,2) NOT NULL,
  szef_id INT REFERENCES pracownicy(id)
);
INSERT INTO klienci VALUES (1, 'Anna', 'Kraków', 'anna@example.com'), (2, 'Piotr', 'Gdańsk', NULL), (3, 'Ewa', 'Kraków', 'ewa@example.com');
INSERT INTO produkty VALUES (1, 'Kubek', 25.00, 40), (2, 'Talerz', 32.50, 0), (3, 'Miska', 41.90, 12);
INSERT INTO zamowienia VALUES (1, 1, '2026-03-02', 120.00), (2, 1, '2026-04-15', 80.50), (3, 2, '2026-04-20', 210.00);
INSERT INTO pracownicy VALUES (1, 'Marta', 'zarząd', 15000, NULL), (2, 'Jan', 'sprzedaż', 8000, 1), (3, 'Ola', 'sprzedaż', 7200, 2), (4, 'Adam', 'magazyn', 6100, 1);
`;
const C = {
  'Pobieranie danych': [
    ['SELECT', 'SELECT kolumny FROM tabela [WHERE …] [GROUP BY …] [HAVING …] [ORDER BY …] [LIMIT n];', 'Pobiera wiersze z tabel. Gwiazdka oznacza wszystkie kolumny.', "SELECT imie, miasto FROM klienci;", { a: 'pobierz wybierz odczyt zapytanie' }],
    ['SELECT DISTINCT', 'SELECT DISTINCT kolumny FROM tabela;', 'Usuwa powtórzenia z wyniku.', 'SELECT DISTINCT miasto FROM klienci;', { a: 'unikalne bez powtórzeń duplikaty różne' }],
    ['FROM', 'FROM tabela [alias]', 'Wskazuje tabelę, widok lub podzapytanie, z którego pochodzą dane.', 'SELECT k.imie FROM klienci k;', { a: 'skąd źródło' }],
    ['WHERE', 'WHERE warunek', 'Zostawia tylko wiersze spełniające warunek. Działa przed grupowaniem.', "SELECT * FROM klienci WHERE miasto = 'Kraków';", { a: 'filtr filtrowanie gdzie' }],
    ['GROUP BY', 'GROUP BY kolumna [, …]', 'Łączy wiersze o tych samych wartościach w grupy, zwykle razem z funkcją agregującą.', 'SELECT miasto, COUNT(*) AS ile FROM klienci GROUP BY miasto;', { a: 'grupowanie' }],
    ['HAVING', 'HAVING warunek', 'Filtruje gotowe grupy. W odróżnieniu od WHERE może używać COUNT, SUM itd.', 'SELECT klient_id, SUM(kwota) AS razem FROM zamowienia GROUP BY klient_id HAVING SUM(kwota) > 205;', { a: 'filtr grup' }],
    ['ORDER BY', 'ORDER BY kolumna [ASC | DESC] [, …]', 'Sortuje wynik: ASC rosnąco (domyślnie), DESC malejąco.', 'SELECT nazwa, cena FROM produkty ORDER BY cena DESC;', { a: 'sortowanie kolejność asc desc' }],
    ['LIMIT', 'LIMIT ile [OFFSET pomiń]', 'Ogranicza liczbę wierszy. OFFSET pomija początkowe. MySQL, PostgreSQL, SQLite.', 'SELECT * FROM produkty ORDER BY id LIMIT 2 OFFSET 1;', { a: 'offset stronicowanie ograniczenie pierwsze pierwszych 10' }],
    ['TOP', 'SELECT TOP n kolumny FROM tabela;', 'Odpowiednik LIMIT w SQL Server.', 'SELECT TOP 2 nazwa, cena FROM produkty ORDER BY cena DESC;', { d: 'T-SQL', a: 'limit' }],
    ['FETCH FIRST', 'OFFSET n ROWS FETCH NEXT m ROWS ONLY', 'Standardowy zapis ograniczenia liczby wierszy.', 'SELECT nazwa FROM produkty ORDER BY id OFFSET 1 ROWS FETCH NEXT 1 ROWS ONLY;', { d: 'T-SQL, PostgreSQL, Oracle', a: 'limit offset next rows only' }],
    ['AS', 'wyrażenie AS nazwa', 'Nadaje kolumnie lub tabeli alias.', 'SELECT cena * 1.23 AS cena_brutto FROM produkty;', { a: 'alias nazwa' }],
    ['WITH', 'WITH nazwa AS (SELECT …) SELECT … FROM nazwa;', 'Nazywa podzapytanie (CTE), żeby użyć go dalej jak tabeli.', 'WITH sumy AS (SELECT klient_id, SUM(kwota) AS razem FROM zamowienia GROUP BY klient_id)\nSELECT k.imie, s.razem FROM sumy s JOIN klienci k ON k.id = s.klient_id;', { a: 'cte wspólne wyrażenie' }],
    ['WITH RECURSIVE', 'WITH RECURSIVE nazwa AS (start UNION ALL krok) SELECT … FROM nazwa;', 'CTE, które odwołuje się do siebie. Służy do hierarchii i ciągów. Krok musi mieć warunek końca.', 'WITH RECURSIVE podlegli AS (\n  SELECT id, imie, 0 AS poziom FROM pracownicy WHERE szef_id IS NULL\n  UNION ALL\n  SELECT p.id, p.imie, d.poziom + 1 FROM pracownicy p JOIN podlegli d ON p.szef_id = d.id\n)\nSELECT * FROM podlegli;', { a: 'rekurencja hierarchia drzewo' }],
    ['Podzapytanie', '(SELECT …)', 'Zapytanie w nawiasie użyte jako wartość, lista lub tabela.', 'SELECT nazwa FROM produkty WHERE cena > (SELECT AVG(cena) FROM produkty);', { a: 'subquery zagnieżdżone' }],
    ['UNION', 'SELECT … UNION [ALL] SELECT …;', 'Skleja wyniki dwóch zapytań o tej samej liczbie kolumn. UNION usuwa powtórzenia, UNION ALL je zostawia.', "SELECT imie FROM klienci UNION SELECT imie FROM pracownicy;", { a: 'łączenie wyników all' }],
    ['INTERSECT', 'SELECT … INTERSECT SELECT …;', 'Zwraca wiersze obecne w obu wynikach.', 'SELECT id FROM klienci INTERSECT SELECT klient_id FROM zamowienia;', { a: 'część wspólna' }],
    ['EXCEPT', 'SELECT … EXCEPT SELECT …;', 'Zwraca wiersze pierwszego wyniku, których nie ma w drugim. W Oracle: MINUS.', 'SELECT id FROM klienci EXCEPT SELECT klient_id FROM zamowienia;', { a: 'różnica minus' }],
    ['VALUES', 'VALUES (w1, w2), (w3, w4)', 'Lista wierszy podana wprost.', "VALUES (1, 'a'), (2, 'b');", { a: 'wartości' }],
  ],
  'Złączenia': [
    ['JOIN', 'FROM a JOIN b ON a.klucz = b.klucz', 'Łączy pasujące wiersze dwóch tabel. To samo co INNER JOIN.', 'SELECT k.imie, z.kwota FROM klienci k JOIN zamowienia z ON z.klient_id = k.id;', { a: 'inner join złączenie wewnętrzne' }],
    ['LEFT JOIN', 'FROM a LEFT JOIN b ON warunek', 'Zwraca wszystkie wiersze z lewej tabeli. Brakujące dane z prawej są NULL.', 'SELECT k.imie, z.kwota FROM klienci k LEFT JOIN zamowienia z ON z.klient_id = k.id;', { a: 'outer zewnętrzne lewe' }],
    ['RIGHT JOIN', 'FROM a RIGHT JOIN b ON warunek', 'Zwraca wszystkie wiersze z prawej tabeli.', 'SELECT z.kwota, k.imie FROM zamowienia z RIGHT JOIN klienci k ON z.klient_id = k.id;', { a: 'outer zewnętrzne prawe' }],
    ['FULL JOIN', 'FROM a FULL JOIN b ON warunek', 'Zwraca wszystkie wiersze z obu tabel. MySQL nie ma tego złączenia.', 'SELECT k.imie, p.imie FROM klienci k FULL JOIN pracownicy p ON p.imie = k.imie;', { a: 'full outer pełne' }],
    ['CROSS JOIN', 'FROM a CROSS JOIN b', 'Łączy każdy wiersz z każdym (iloczyn kartezjański).', 'SELECT k.imie, p.nazwa FROM klienci k CROSS JOIN produkty p;', { a: 'kartezjański' }],
    ['ON', 'JOIN b ON warunek', 'Warunek dopasowania wierszy w złączeniu.', 'SELECT * FROM zamowienia z JOIN klienci k ON k.id = z.klient_id;', { a: 'warunek złączenia' }],
    ['USING', 'JOIN b USING (kolumna)', 'Skrót dla ON, gdy kolumna nazywa się tak samo w obu tabelach.', 'SELECT id FROM klienci JOIN produkty USING (id);'],
    ['NATURAL JOIN', 'FROM a NATURAL JOIN b', 'Łączy po wszystkich kolumnach o tych samych nazwach. Łatwo o pomyłkę, lepiej użyć ON.', 'SELECT id FROM klienci NATURAL JOIN produkty;'],
    ['Złączenie z samą sobą', 'FROM t a JOIN t b ON a.x = b.y', 'Ta sama tabela użyta dwa razy pod różnymi aliasami.', 'SELECT p.imie, s.imie AS szef FROM pracownicy p LEFT JOIN pracownicy s ON s.id = p.szef_id;', { a: 'self join' }],
  ],
  'Zmiana danych': [
    ['INSERT INTO', 'INSERT INTO tabela (kolumny) VALUES (wartości) [, (…)];', 'Dodaje wiersze.', "INSERT INTO klienci (id, imie, miasto) VALUES (4, 'Olaf', 'Łódź');", { a: 'dodaj wstaw wiersz' }],
    ['INSERT SELECT', 'INSERT INTO tabela (kolumny) SELECT …;', 'Dodaje wiersze zwrócone przez zapytanie.', 'INSERT INTO klienci (id, imie) SELECT id + 100, imie FROM pracownicy;', { a: 'kopiowanie' }],
    ['UPDATE', 'UPDATE tabela SET kolumna = wartość [, …] WHERE warunek;', 'Zmienia istniejące wiersze. Bez WHERE zmieni wszystkie.', 'UPDATE produkty SET cena = cena * 1.1 WHERE stan > 0;', { a: 'aktualizacja zmień edytuj set' }],
    ['DELETE', 'DELETE FROM tabela WHERE warunek;', 'Usuwa wiersze. Bez WHERE usunie wszystkie.', 'DELETE FROM produkty WHERE stan = 0;', { a: 'usuń usunąć skasuj wiersz rekord from' }],
    ['TRUNCATE TABLE', 'TRUNCATE TABLE tabela;', 'Opróżnia całą tabelę szybciej niż DELETE.', 'TRUNCATE TABLE produkty;', { a: 'wyczyść opróżnij' }],
    ['ON CONFLICT', 'INSERT … ON CONFLICT (kolumna) DO UPDATE SET … | DO NOTHING;', 'Określa, co zrobić, gdy klucz już istnieje (upsert).', "INSERT INTO produkty VALUES (1, 'Kubek', 27, 5) ON CONFLICT (id) DO UPDATE SET cena = excluded.cena;", { d: 'PostgreSQL, SQLite', a: 'upsert' }],
    ['ON DUPLICATE KEY UPDATE', 'INSERT … ON DUPLICATE KEY UPDATE kolumna = wartość;', 'Upsert w MySQL.', "INSERT INTO produkty VALUES (1, 'Kubek', 27, 5) ON DUPLICATE KEY UPDATE cena = 27;", { d: 'MySQL', a: 'upsert' }],
    ['INSERT IGNORE', 'INSERT IGNORE INTO tabela …;', 'Pomija wiersze, które naruszyłyby klucz.', "INSERT IGNORE INTO produkty VALUES (1, 'Kubek', 27, 5);", { d: 'MySQL' }],
    ['REPLACE INTO', 'REPLACE INTO tabela … VALUES …;', 'Usuwa wiersz o tym samym kluczu i wstawia nowy.', "REPLACE INTO produkty VALUES (3, 'Misa', 45, 3);", { d: 'MySQL, SQLite' }],
    ['MERGE', 'MERGE INTO cel USING źródło ON warunek WHEN MATCHED THEN UPDATE … WHEN NOT MATCHED THEN INSERT …;', 'Jednym poleceniem aktualizuje istniejące i dodaje brakujące wiersze.', 'MERGE INTO produkty p USING dostawa d ON (p.id = d.id)\nWHEN MATCHED THEN UPDATE SET stan = p.stan + d.ile;', { d: 'T-SQL, Oracle, PostgreSQL', x: 1, a: 'upsert' }],
    ['RETURNING', 'INSERT | UPDATE | DELETE … RETURNING kolumny;', 'Zwraca zmienione wiersze. W T-SQL: OUTPUT.', 'DELETE FROM produkty WHERE stan = 0 RETURNING id, nazwa;', { d: 'PostgreSQL, SQLite, Oracle', a: 'output' }],
  ],
  'Tabele i struktura': [
    ['CREATE DATABASE', 'CREATE DATABASE nazwa;', 'Tworzy bazę danych. W tym programie osobną bazę dodasz przyciskiem Nowa baza.', 'CREATE DATABASE sklep;', { x: 1, a: 'nowa baza' }],
    ['USE', 'USE nazwa;', 'Wybiera bazę, na której pracujesz.', 'USE sklep;', { x: 1, d: 'MySQL, T-SQL' }],
    ['CREATE SCHEMA', 'CREATE SCHEMA nazwa;', 'Tworzy przestrzeń nazw dla tabel.', 'CREATE SCHEMA sprzedaz;', { x: 1, a: 'schemat' }],
    ['CREATE TABLE', 'CREATE TABLE [IF NOT EXISTS] nazwa (\n  kolumna TYP [ograniczenia],\n  …\n);', 'Tworzy tabelę. Komentarz nad poleceniem i na końcu wiersza kolumny trafia na diagram jako opis.', '-- Oceny produktów\nCREATE TABLE opinie (\n  id INT PRIMARY KEY,\n  produkt_id INT NOT NULL REFERENCES produkty(id),\n  ocena INT CHECK (ocena BETWEEN 1 AND 5)  -- od 1 do 5\n);', { a: 'nowa tabela utwórz' }],
    ['CREATE TABLE AS', 'CREATE TABLE nazwa AS SELECT …;', 'Tworzy tabelę z wyniku zapytania.', 'CREATE TABLE krakow AS SELECT id, imie FROM klienci WHERE miasto = \'Kraków\';', { a: 'ctas kopia kopiuj tabeli tabelę' }],
    ['CREATE TEMPORARY TABLE', 'CREATE TEMPORARY TABLE nazwa (…);', 'Tabela istniejąca tylko do końca połączenia.', 'CREATE TEMPORARY TABLE robocza (id INT PRIMARY KEY);', { a: 'tymczasowa temp' }],
    ['ALTER TABLE', 'ALTER TABLE tabela akcja;', 'Zmienia istniejącą tabelę.', 'ALTER TABLE klienci ADD telefon VARCHAR(20);', { a: 'zmień strukturę modyfikuj' }],
    ['ADD COLUMN', 'ALTER TABLE tabela ADD [COLUMN] nazwa TYP;', 'Dodaje kolumnę.', 'ALTER TABLE produkty ADD COLUMN opis TEXT;', { a: 'nowa kolumna alter' }],
    ['DROP COLUMN', 'ALTER TABLE tabela DROP COLUMN nazwa;', 'Usuwa kolumnę razem z danymi.', 'ALTER TABLE klienci DROP COLUMN miasto;', { a: 'usuń kolumnę alter' }],
    ['RENAME COLUMN', 'ALTER TABLE tabela RENAME COLUMN stara TO nowa;', 'Zmienia nazwę kolumny.', 'ALTER TABLE klienci RENAME COLUMN imie TO nazwa;', { a: 'zmień zmiana nazwy nazwę kolumny alter' }],
    ['RENAME TO', 'ALTER TABLE tabela RENAME TO nowa;', 'Zmienia nazwę tabeli.', 'ALTER TABLE produkty RENAME TO towary;', { a: 'zmień zmiana nazwy nazwę tabeli alter' }],
    ['MODIFY COLUMN', 'ALTER TABLE tabela MODIFY COLUMN nazwa NOWY_TYP;', 'Zmienia typ kolumny w MySQL. W Oracle pisze się samo MODIFY, bez COLUMN.', 'ALTER TABLE klienci MODIFY COLUMN miasto VARCHAR(120);', { d: 'MySQL', a: 'typ change' }],
    ['ALTER COLUMN', 'ALTER TABLE tabela ALTER COLUMN nazwa TYPE typ | SET DEFAULT w | SET NOT NULL;', 'Zmienia typ, wartość domyślną lub wymagalność kolumny.', "ALTER TABLE klienci ALTER COLUMN miasto SET DEFAULT 'brak';", { d: 'PostgreSQL, T-SQL', a: 'typ domyślna' }],
    ['ADD CONSTRAINT', 'ALTER TABLE tabela ADD CONSTRAINT nazwa ograniczenie;', 'Dodaje klucz lub inne ograniczenie do istniejącej tabeli.', 'ALTER TABLE produkty ADD CONSTRAINT uq_nazwa UNIQUE (nazwa);', { a: 'dodaj klucz alter' }],
    ['DROP CONSTRAINT', 'ALTER TABLE tabela DROP CONSTRAINT nazwa;', 'Usuwa ograniczenie o podanej nazwie.', 'ALTER TABLE produkty ADD CONSTRAINT dodatnia CHECK (cena > 0);\nALTER TABLE produkty DROP CONSTRAINT dodatnia;', { a: 'usuń klucz alter' }],
    ['DROP TABLE', 'DROP TABLE [IF EXISTS] tabela;', 'Usuwa tabelę z danymi. Najpierw usuń tabele, które wskazują na nią kluczem obcym.', 'DROP TABLE zamowienia;', { a: 'usuń tabelę' }],
    ['DROP DATABASE', 'DROP DATABASE nazwa;', 'Usuwa całą bazę.', 'DROP DATABASE sklep;', { x: 1, a: 'usuń bazę' }],
    ['COMMENT ON', "COMMENT ON TABLE tabela IS 'opis';", 'Zapisuje opis tabeli lub kolumny. Opis widać na diagramie.', "COMMENT ON TABLE klienci IS 'Osoby z kontem';\nCOMMENT ON COLUMN klienci.miasto IS 'miejsce dostawy';", { d: 'PostgreSQL, Oracle', a: 'opis komentarz' }],
    ['COMMENT', "kolumna TYP COMMENT 'opis'", 'Opis kolumny w MySQL.', "CREATE TABLE marki (id INT PRIMARY KEY AUTO_INCREMENT, nazwa VARCHAR(50) COMMENT 'pełna nazwa');", { d: 'MySQL', a: 'opis' }],
    ['Komentarze', '-- do końca wiersza\n/* kilka wierszy */', 'Tekst pomijany przez bazę.', '-- to jest komentarz\nSELECT 1; /* a to drugi */', { a: 'komentarz opis --' }],
  ],
  'Klucze i ograniczenia': [
    ['PRIMARY KEY', 'kolumna TYP PRIMARY KEY\nPRIMARY KEY (a, b)', 'Klucz główny: jednoznacznie wskazuje wiersz, jest unikalny i nie może być NULL. Druga postać to klucz złożony.', 'CREATE TABLE pozycje (\n  zamowienie_id INT REFERENCES zamowienia(id),\n  produkt_id INT REFERENCES produkty(id),\n  PRIMARY KEY (zamowienie_id, produkt_id)\n);', { a: 'klucz główny pk złożony' }],
    ['FOREIGN KEY', 'FOREIGN KEY (kolumna) REFERENCES tabela(kolumna) [ON DELETE …]', 'Klucz obcy: wartość musi istnieć w innej tabeli. Tworzy relację na diagramie.', 'CREATE TABLE faktury (\n  id INT PRIMARY KEY,\n  klient_id INT NOT NULL,\n  FOREIGN KEY (klient_id) REFERENCES klienci(id)\n);', { a: 'klucz obcy fk relacja' }],
    ['REFERENCES', 'kolumna TYP REFERENCES tabela(kolumna)', 'Krótki zapis klucza obcego przy kolumnie.', 'CREATE TABLE faktury (id INT PRIMARY KEY, klient_id INT REFERENCES klienci(id));', { a: 'klucz obcy fk relacja' }],
    ['ON DELETE', 'REFERENCES t(id) ON DELETE CASCADE | SET NULL | RESTRICT | NO ACTION', 'Co zrobić z wierszami podrzędnymi, gdy znika wiersz nadrzędny. CASCADE usuwa je razem z nim.', 'CREATE TABLE adresy (id INT PRIMARY KEY, klient_id INT REFERENCES klienci(id) ON DELETE CASCADE);', { a: 'cascade set null restrict kaskada' }],
    ['ON UPDATE', 'REFERENCES t(id) ON UPDATE CASCADE', 'Co zrobić, gdy zmieni się wartość klucza nadrzędnego.', 'CREATE TABLE adresy (id INT PRIMARY KEY, klient_id INT REFERENCES klienci(id) ON UPDATE CASCADE);', { a: 'cascade' }],
    ['UNIQUE', 'kolumna TYP UNIQUE\nUNIQUE (a, b)', 'Wartości nie mogą się powtarzać.', 'CREATE TABLE konta (id INT PRIMARY KEY, login VARCHAR(30) NOT NULL UNIQUE);', { a: 'unikalny' }],
    ['NOT NULL', 'kolumna TYP NOT NULL', 'Kolumna musi mieć wartość.', 'CREATE TABLE kraje (kod CHAR(2) PRIMARY KEY, nazwa VARCHAR(60) NOT NULL);', { a: 'wymagane' }],
    ['DEFAULT', 'kolumna TYP DEFAULT wartość', 'Wartość wstawiana, gdy jej nie podasz.', "CREATE TABLE zadania (id INT PRIMARY KEY, stan VARCHAR(20) DEFAULT 'nowe');", { a: 'domyślna' }],
    ['CHECK', 'CHECK (warunek)', 'Dopuszcza tylko wartości spełniające warunek.', 'CREATE TABLE oceny (id INT PRIMARY KEY, ocena INT CHECK (ocena BETWEEN 1 AND 6));', { a: 'warunek walidacja' }],
    ['CONSTRAINT', 'CONSTRAINT nazwa PRIMARY KEY | FOREIGN KEY | UNIQUE | CHECK …', 'Nadaje ograniczeniu nazwę, po której możesz je potem usunąć.', 'CREATE TABLE sale (id INT, miejsca INT, CONSTRAINT pk_sale PRIMARY KEY (id), CONSTRAINT miejsca_ok CHECK (miejsca > 0));', { a: 'ograniczenie nazwa' }],
    ['AUTO_INCREMENT', 'id INT PRIMARY KEY AUTO_INCREMENT', 'Numeruje wiersze automatycznie w MySQL.', "CREATE TABLE tagi (id INT PRIMARY KEY AUTO_INCREMENT, nazwa VARCHAR(30));\nINSERT INTO tagi (nazwa) VALUES ('nowość');", { d: 'MySQL', a: 'autonumer automatyczny numer numeracja' }],
    ['IDENTITY', 'Id INT IDENTITY(1,1) PRIMARY KEY', 'Automatyczna numeracja w SQL Server: start i krok.', "CREATE TABLE tagi (id INT IDENTITY(1,1) PRIMARY KEY, nazwa NVARCHAR(30));", { d: 'T-SQL', a: 'autonumer' }],
    ['SERIAL', 'id SERIAL PRIMARY KEY', 'Automatyczna numeracja w PostgreSQL.', 'CREATE TABLE tagi (id SERIAL PRIMARY KEY, nazwa TEXT);', { d: 'PostgreSQL', a: 'autonumer bigserial' }],
    ['GENERATED AS IDENTITY', 'id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY', 'Standardowa automatyczna numeracja.', 'CREATE TABLE tagi (id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, nazwa TEXT);', { d: 'PostgreSQL, Oracle', a: 'autonumer' }],
    ['AUTOINCREMENT', 'id INTEGER PRIMARY KEY AUTOINCREMENT', 'Automatyczna numeracja w SQLite.', 'CREATE TABLE tagi (id INTEGER PRIMARY KEY AUTOINCREMENT, nazwa TEXT);', { d: 'SQLite', a: 'autonumer' }],
    ['GENERATED ALWAYS AS', 'kolumna TYP GENERATED ALWAYS AS (wyrażenie) [STORED]', 'Kolumna wyliczana z innych kolumn.', 'CREATE TABLE linie (id INT PRIMARY KEY, cena INT, ile INT, razem INT GENERATED ALWAYS AS (cena * ile) STORED);', { a: 'wyliczana obliczana' }],
  ],
  'Widoki i indeksy': [
    ['CREATE VIEW', 'CREATE VIEW nazwa AS SELECT …;', 'Zapisuje zapytanie pod nazwą, której używasz jak tabeli.', "CREATE VIEW krakowianie AS SELECT id, imie FROM klienci WHERE miasto = 'Kraków';\nSELECT * FROM krakowianie;", { a: 'widok perspektywa' }],
    ['DROP VIEW', 'DROP VIEW [IF EXISTS] nazwa;', 'Usuwa widok. Dane w tabelach zostają.', 'DROP VIEW IF EXISTS krakowianie;', { a: 'usuń widok' }],
    ['CREATE INDEX', 'CREATE [UNIQUE] INDEX nazwa ON tabela (kolumny);', 'Przyspiesza wyszukiwanie po kolumnie kosztem wolniejszego zapisu.', 'CREATE INDEX idx_miasto ON klienci (miasto);', { a: 'indeks wydajność unique' }],
    ['DROP INDEX', 'DROP INDEX nazwa;', 'Usuwa indeks.', 'CREATE INDEX idx_miasto ON klienci (miasto);\nDROP INDEX idx_miasto;', { a: 'usuń indeks' }],
    ['EXPLAIN', 'EXPLAIN SELECT …;', 'Pokazuje, jak baza wykona zapytanie. W SQLite czytelniejsze jest EXPLAIN QUERY PLAN.', "EXPLAIN QUERY PLAN SELECT * FROM klienci WHERE email = 'anna@example.com';", { a: 'plan wydajność' }],
  ],
  'Warunki i operatory': [
    ['Porównania', '=  <>  !=  <  >  <=  >=', 'Porównują wartości. Dla NULL używaj IS NULL.', 'SELECT nazwa FROM produkty WHERE cena >= 30;', { a: 'operatory równe różne większe mniejsze' }],
    ['AND', 'warunek AND warunek', 'Oba warunki muszą być spełnione.', "SELECT nazwa FROM produkty WHERE cena > 20 AND stan > 0;", { a: 'i oraz' }],
    ['OR', 'warunek OR warunek', 'Wystarczy jeden warunek. Łącząc z AND, użyj nawiasów.', "SELECT imie FROM klienci WHERE miasto = 'Gdańsk' OR email IS NULL;", { a: 'lub' }],
    ['NOT', 'NOT warunek', 'Odwraca warunek.', "SELECT imie FROM klienci WHERE NOT miasto = 'Gdańsk';", { a: 'nie zaprzeczenie' }],
    ['IN', 'wyrażenie [NOT] IN (lista | SELECT …)', 'Sprawdza, czy wartość jest na liście.', "SELECT imie FROM klienci WHERE miasto IN ('Kraków', 'Łódź');", { a: 'lista zbiór not in' }],
    ['BETWEEN', 'wyrażenie BETWEEN od AND do', 'Sprawdza zakres razem z krańcami.', "SELECT * FROM zamowienia WHERE data BETWEEN '2026-04-01' AND '2026-04-30';", { a: 'zakres przedział' }],
    ['LIKE', "wyrażenie LIKE 'wzorzec'", 'Dopasowuje tekst: % to dowolny ciąg, _ to jeden znak.', "SELECT nazwa FROM produkty WHERE nazwa LIKE 'K%';", { a: 'wzorzec szukanie tekst ilike' }],
    ['IS NULL', 'wyrażenie IS [NOT] NULL', 'Sprawdza brak wartości. Zapis = NULL nigdy nie jest prawdą.', 'SELECT imie FROM klienci WHERE email IS NULL;', { a: 'puste pusta wartość brak is not null' }],
    ['EXISTS', '[NOT] EXISTS (SELECT …)', 'Prawda, gdy podzapytanie zwraca choć jeden wiersz.', 'SELECT imie FROM klienci k WHERE EXISTS (SELECT 1 FROM zamowienia z WHERE z.klient_id = k.id);', { a: 'istnieje not exists' }],
    ['ANY', 'wyrażenie operator ANY (SELECT …)', 'Porównanie prawdziwe dla co najmniej jednego wiersza podzapytania. ALL wymaga wszystkich.', 'SELECT nazwa FROM produkty WHERE cena > ANY (SELECT cena FROM produkty);', { x: 1, d: 'MySQL, PostgreSQL, T-SQL', a: 'all some' }],
    ['||', 'tekst || tekst', 'Skleja teksty. W MySQL użyj CONCAT, w T-SQL znaku +.', "SELECT imie || ' z miasta ' || miasto AS opis FROM klienci;", { a: 'konkatenacja sklejanie' }],
    ['Działania', '+  -  *  /  %', 'Działania arytmetyczne; % to reszta z dzielenia. Dzielenie dwóch liczb całkowitych może obciąć część ułamkową.', 'SELECT 7 / 2 AS calkowite, 7 / 2.0 AS dokladne, 7 % 2 AS reszta;', { a: 'arytmetyka modulo' }],
  ],
  'Funkcje agregujące': [
    ['COUNT', 'COUNT(*) | COUNT(kolumna) | COUNT(DISTINCT kolumna)', 'Liczy wiersze, niepuste wartości lub różne wartości.', 'SELECT COUNT(*) AS wszyscy, COUNT(email) AS z_mailem, COUNT(DISTINCT miasto) AS miast FROM klienci;', { a: 'ile liczba wierszy policz zlicz' }],
    ['SUM', 'SUM(kolumna)', 'Sumuje wartości.', 'SELECT SUM(kwota) FROM zamowienia;', { a: 'suma sumowanie dodaj razem' }],
    ['AVG', 'AVG(kolumna)', 'Liczy średnią, pomijając NULL.', 'SELECT ROUND(AVG(cena), 2) FROM produkty;', { a: 'średnia' }],
    ['MIN', 'MIN(kolumna)', 'Najmniejsza wartość.', 'SELECT MIN(cena) FROM produkty;', { a: 'minimum najmniejszy najniższy' }],
    ['MAX', 'MAX(kolumna)', 'Największa wartość.', 'SELECT MAX(data) FROM zamowienia;', { a: 'maksimum największy najwyższy' }],
    ['GROUP_CONCAT', "GROUP_CONCAT(kolumna SEPARATOR ', ')", 'Skleja wartości grupy w jeden tekst.', "SELECT miasto, GROUP_CONCAT(imie SEPARATOR ', ') AS osoby FROM klienci GROUP BY miasto;", { d: 'MySQL, SQLite', a: 'łączenie tekstu' }],
    ['STRING_AGG', "STRING_AGG(kolumna, ', ')", 'Skleja wartości grupy w PostgreSQL i T-SQL.', "SELECT dzial, STRING_AGG(imie, ', ') AS osoby FROM pracownicy GROUP BY dzial;", { d: 'PostgreSQL, T-SQL', a: 'łączenie tekstu listagg' }],
  ],
  'Funkcje okna': [
    ['OVER', 'funkcja() OVER ([PARTITION BY …] [ORDER BY …])', 'Liczy wartość na tle innych wierszy, nie zwijając ich w grupy.', 'SELECT imie, dzial, pensja, AVG(pensja) OVER (PARTITION BY dzial) AS srednia_dzialu FROM pracownicy;', { a: 'okno window' }],
    ['PARTITION BY', 'OVER (PARTITION BY kolumna)', 'Dzieli wiersze na części, w których funkcja okna liczy osobno.', 'SELECT imie, COUNT(*) OVER (PARTITION BY dzial) AS w_dziale FROM pracownicy;', { a: 'okno podział' }],
    ['ROW_NUMBER', 'ROW_NUMBER() OVER (ORDER BY kolumna)', 'Numeruje wiersze od 1.', 'SELECT ROW_NUMBER() OVER (ORDER BY cena DESC) AS nr, nazwa FROM produkty;', { a: 'numer wiersza' }],
    ['RANK', 'RANK() OVER (ORDER BY kolumna)', 'Miejsce w rankingu. Remisy mają to samo miejsce, potem jest przerwa.', 'SELECT imie, RANK() OVER (ORDER BY pensja DESC) AS miejsce FROM pracownicy;', { a: 'ranking' }],
    ['DENSE_RANK', 'DENSE_RANK() OVER (ORDER BY kolumna)', 'Ranking bez przerw po remisach.', 'SELECT imie, DENSE_RANK() OVER (ORDER BY dzial) AS nr_dzialu FROM pracownicy;', { a: 'ranking' }],
    ['NTILE', 'NTILE(n) OVER (ORDER BY kolumna)', 'Dzieli wiersze na n możliwie równych części.', 'SELECT imie, NTILE(2) OVER (ORDER BY pensja) AS polowa FROM pracownicy;', { a: 'kwartyl' }],
    ['LAG', 'LAG(kolumna [, n]) OVER (ORDER BY …)', 'Wartość z poprzedniego wiersza.', 'SELECT data, kwota, kwota - LAG(kwota) OVER (ORDER BY data) AS zmiana FROM zamowienia;', { a: 'poprzedni' }],
    ['LEAD', 'LEAD(kolumna [, n]) OVER (ORDER BY …)', 'Wartość z następnego wiersza.', 'SELECT data, LEAD(data) OVER (ORDER BY data) AS nastepne FROM zamowienia;', { a: 'następny' }],
    ['FIRST_VALUE', 'FIRST_VALUE(kolumna) OVER (…)', 'Pierwsza wartość w oknie. LAST_VALUE zwraca ostatnią.', 'SELECT imie, FIRST_VALUE(imie) OVER (PARTITION BY dzial ORDER BY pensja DESC) AS najlepiej_platny FROM pracownicy;', { a: 'last_value pierwsza ostatnia' }],
  ],
  'Funkcje tekstowe': [
    ['CONCAT', 'CONCAT(a, b, …)', 'Skleja teksty w jeden.', "SELECT CONCAT(imie, ' (', miasto, ')') FROM klienci;", { a: 'łączenie połącz sklej teksty napisy' }],
    ['UPPER', 'UPPER(tekst)', 'Zamienia na wielkie litery.', 'SELECT UPPER(imie) FROM klienci;', { a: 'wielkie litery' }],
    ['LOWER', 'LOWER(tekst)', 'Zamienia na małe litery.', 'SELECT LOWER(imie) FROM klienci;', { a: 'małe litery' }],
    ['LENGTH', 'LENGTH(tekst)', 'Długość tekstu. W T-SQL: LEN. W MySQL liczbę znaków podaje CHAR_LENGTH.', 'SELECT imie, LENGTH(imie) FROM klienci;', { a: 'długość len char_length' }],
    ['SUBSTRING', 'SUBSTRING(tekst, od, ile)', 'Wycina fragment; numeracja od 1.', 'SELECT SUBSTRING(nazwa, 1, 3) FROM produkty;', { a: 'substr wycinek' }],
    ['LEFT', 'LEFT(tekst, ile)', 'Początkowe znaki tekstu. RIGHT zwraca końcowe.', 'SELECT LEFT(imie, 1), RIGHT(imie, 1) FROM klienci;', { d: 'MySQL, PostgreSQL, T-SQL', a: 'right początek koniec' }],
    ['TRIM', 'TRIM(tekst)', 'Usuwa spacje z obu stron. LTRIM i RTRIM z jednej.', "SELECT TRIM('  Anna  ');", { a: 'spacje ltrim rtrim' }],
    ['REPLACE', 'REPLACE(tekst, co, na_co)', 'Zamienia każde wystąpienie fragmentu.', "SELECT REPLACE(nazwa, 'Kubek', 'Kubki') FROM produkty;", { a: 'zamień' }],
    ['LPAD', 'LPAD(tekst, długość, znak)', 'Dopełnia tekst z lewej. RPAD z prawej.', "SELECT LPAD('7', 3, '0');", { d: 'MySQL, PostgreSQL, Oracle', a: 'rpad dopełnij zera' }],
    ['INSTR', 'INSTR(tekst, szukany)', 'Pozycja fragmentu albo 0. W T-SQL: CHARINDEX, w PostgreSQL: POSITION.', "SELECT INSTR(email, '@') FROM klienci;", { a: 'charindex position szukaj' }],
    ['REVERSE', 'REVERSE(tekst)', 'Odwraca kolejność znaków.', 'SELECT REVERSE(imie) FROM klienci;', { a: 'odwróć' }],
  ],
  'Funkcje liczbowe': [
    ['ROUND', 'ROUND(liczba, miejsca)', 'Zaokrągla.', 'SELECT ROUND(cena * 1.23, 2) FROM produkty;', { a: 'zaokrąglenie zaokrąglij' }],
    ['CEIL', 'CEIL(liczba)', 'Zaokrągla w górę. W T-SQL: CEILING.', 'SELECT CEIL(4.1);', { a: 'ceiling góra' }],
    ['FLOOR', 'FLOOR(liczba)', 'Zaokrągla w dół.', 'SELECT FLOOR(4.9);', { a: 'dół' }],
    ['ABS', 'ABS(liczba)', 'Wartość bezwzględna.', 'SELECT ABS(-5);', { a: 'moduł bezwzględna' }],
    ['MOD', 'MOD(a, b)', 'Reszta z dzielenia. W T-SQL: a % b.', 'SELECT MOD(10, 3);', { a: 'reszta modulo' }],
    ['POWER', 'POWER(podstawa, wykładnik)', 'Potęgowanie.', 'SELECT POWER(2, 10);', { a: 'potęga pow' }],
    ['SQRT', 'SQRT(liczba)', 'Pierwiastek kwadratowy.', 'SELECT SQRT(144);', { a: 'pierwiastek' }],
    ['RAND', 'RAND()', 'Liczba losowa od 0 do 1. W PostgreSQL i SQLite: RANDOM().', 'SELECT RAND();', { d: 'MySQL, T-SQL', a: 'losowa random' }],
  ],
  'Funkcje daty i czasu': [
    ['NOW', 'NOW()', 'Bieżąca data i godzina. W T-SQL: GETDATE().', 'SELECT NOW();', { a: 'teraz getdate sysdate' }],
    ['CURRENT_DATE', 'CURRENT_DATE', 'Dzisiejsza data.', 'SELECT CURRENT_DATE;', { a: 'dziś dzisiaj dzisiejsza data curdate' }],
    ['CURRENT_TIMESTAMP', 'CURRENT_TIMESTAMP', 'Bieżąca data i godzina, często jako wartość domyślna.', 'CREATE TABLE wpisy (id INT PRIMARY KEY, dodano TIMESTAMP DEFAULT CURRENT_TIMESTAMP);', { a: 'teraz' }],
    ['YEAR', 'YEAR(data)', 'Rok z daty. Tak samo działają MONTH, DAY, HOUR, MINUTE, SECOND.', 'SELECT YEAR(data), MONTH(data), SUM(kwota) FROM zamowienia GROUP BY YEAR(data), MONTH(data);', { d: 'MySQL, T-SQL', a: 'month day rok miesiąc dzień hour minute second' }],
    ['EXTRACT', 'EXTRACT(część FROM data)', 'Standardowy sposób pobrania części daty.', 'SELECT EXTRACT(MONTH FROM data) FROM zamowienia;', { d: 'MySQL, PostgreSQL, Oracle', a: 'miesiąc rok' }],
    ['DATEDIFF', 'DATEDIFF(późniejsza, wcześniejsza)\nDATEDIFF(day, wcześniejsza, późniejsza)', 'Różnica dat w dniach. Pierwsza postać to MySQL, druga T-SQL.', "SELECT DATEDIFF('2026-12-24', '2026-12-01');", { d: 'MySQL, T-SQL', a: 'różnica dni' }],
    ['DATE_ADD', 'DATE_ADD(data, INTERVAL n DAY | MONTH | YEAR)', 'Dodaje okres do daty. DATE_SUB odejmuje.', 'SELECT data, DATE_ADD(data, INTERVAL 14 DAY) AS termin FROM zamowienia;', { d: 'MySQL', a: 'date_sub interval dodaj' }],
    ['DATEADD', 'DATEADD(day, n, data)', 'Dodaje okres do daty w SQL Server.', "SELECT DATEADD(month, 1, '2026-01-31');", { d: 'T-SQL', a: 'dodaj' }],
    ['DATE_FORMAT', "DATE_FORMAT(data, '%d.%m.%Y')", 'Zapisuje datę w wybranym formacie. W PostgreSQL i Oracle: TO_CHAR.', "SELECT DATE_FORMAT(data, '%d.%m.%Y') FROM zamowienia;", { d: 'MySQL', a: 'to_char format' }],
    ['STRFTIME', "STRFTIME('%Y-%m', data)", 'Formatuje datę w SQLite.', "SELECT STRFTIME('%Y-%m', data) AS miesiac, SUM(kwota) FROM zamowienia GROUP BY miesiac;", { d: 'SQLite', a: 'format' }],
  ],
  'Wartości puste i warunki': [
    ['CASE', 'CASE WHEN warunek THEN wartość [WHEN …] [ELSE wartość] END', 'Zwraca wartość zależnie od warunku.', "SELECT nazwa, CASE WHEN stan = 0 THEN 'brak' WHEN stan < 20 THEN 'mało' ELSE 'dużo' END AS dostepnosc FROM produkty;", { a: 'jeżeli warunek when then else end' }],
    ['COALESCE', 'COALESCE(a, b, …)', 'Pierwsza wartość, która nie jest NULL.', "SELECT imie, COALESCE(email, 'brak adresu') FROM klienci;", { a: 'puste ifnull isnull nvl' }],
    ['NULLIF', 'NULLIF(a, b)', 'Zwraca NULL, gdy wartości są równe. Chroni przed dzieleniem przez zero.', 'SELECT nazwa, cena / NULLIF(stan, 0) FROM produkty;', { a: 'zero' }],
    ['IF', 'IF(warunek, tak, nie)', 'Krótki warunek w MySQL. W T-SQL i SQLite: IIF.', "SELECT nazwa, IF(stan > 0, 'jest', 'brak') FROM produkty;", { d: 'MySQL', a: 'iif jeżeli' }],
    ['CAST', 'CAST(wartość AS TYP)', 'Zmienia typ wartości.', "SELECT CAST('12' AS INTEGER) + 1;", { a: 'convert konwersja typ' }],
  ],
  'Typy danych': [
    ['INT', 'INT | INTEGER', 'Liczba całkowita do ok. 2,1 mld. Mniejsze: TINYINT, SMALLINT. Większa: BIGINT.', 'CREATE TABLE liczniki (id INT PRIMARY KEY, odsłony BIGINT);', { a: 'integer liczba całkowita tinyint smallint bigint' }],
    ['DECIMAL', 'DECIMAL(cyfry, po_przecinku)', 'Dokładna liczba dziesiętna, dobra do pieniędzy. To samo co NUMERIC.', 'CREATE TABLE ceny (id INT PRIMARY KEY, netto DECIMAL(10,2));', { a: 'numeric pieniądze number money' }],
    ['FLOAT', 'FLOAT | REAL | DOUBLE', 'Liczba przybliżona. Nie używaj jej do pieniędzy.', 'CREATE TABLE pomiary (id INT PRIMARY KEY, temperatura FLOAT);', { a: 'real double zmiennoprzecinkowa' }],
    ['CHAR', 'CHAR(n)', 'Tekst o stałej długości, np. kod kraju.', 'CREATE TABLE waluty (kod CHAR(3) PRIMARY KEY);', { a: 'tekst stały nchar' }],
    ['VARCHAR', 'VARCHAR(n)', 'Tekst do n znaków. W T-SQL NVARCHAR przechowuje polskie znaki, w Oracle używa się VARCHAR2.', 'CREATE TABLE miasta (id INT PRIMARY KEY, nazwa VARCHAR(80));', { a: 'tekst napis nvarchar varchar2 string' }],
    ['TEXT', 'TEXT', 'Długi tekst. W Oracle: CLOB.', 'CREATE TABLE notatki (id INT PRIMARY KEY, tresc TEXT);', { a: 'tekst długi clob longtext' }],
    ['DATE', 'DATE', 'Data bez godziny, zapis RRRR-MM-DD.', 'CREATE TABLE swieta (dzien DATE PRIMARY KEY);', { a: 'data' }],
    ['TIME', 'TIME', 'Sama godzina.', 'CREATE TABLE lekcje (id INT PRIMARY KEY, start TIME);', { a: 'godzina czas' }],
    ['DATETIME', 'DATETIME', 'Data z godziną. W T-SQL zalecany DATETIME2.', 'CREATE TABLE wizyty (id INT PRIMARY KEY, kiedy DATETIME);', { d: 'MySQL, T-SQL', a: 'data godzina datetime2' }],
    ['TIMESTAMP', 'TIMESTAMP [WITH TIME ZONE]', 'Data z godziną, opcjonalnie ze strefą czasową.', 'CREATE TABLE logi (id INT PRIMARY KEY, kiedy TIMESTAMP WITH TIME ZONE);', { a: 'data godzina strefa timestamptz' }],
    ['BOOLEAN', 'BOOLEAN', 'Prawda lub fałsz. W T-SQL: BIT.', 'CREATE TABLE zgody (id INT PRIMARY KEY, aktywna BOOLEAN DEFAULT TRUE);', { a: 'bool bit prawda fałsz true false' }],
    ['ENUM', "ENUM('a', 'b')", 'Jedna wartość z podanej listy.', "CREATE TABLE bilety (id INT PRIMARY KEY, rodzaj ENUM('normalny', 'ulgowy'));", { d: 'MySQL', a: 'lista wyliczeniowy' }],
    ['BLOB', 'BLOB', 'Dane binarne. W PostgreSQL: BYTEA, w T-SQL: VARBINARY(MAX).', 'CREATE TABLE pliki (id INT PRIMARY KEY, dane BLOB);', { a: 'plik binarne bytea varbinary' }],
    ['JSON', 'JSON', 'Dokument JSON. PostgreSQL ma też szybszy JSONB.', "CREATE TABLE ustawienia (id INT PRIMARY KEY, dane JSON);", { d: 'MySQL, PostgreSQL', a: 'jsonb' }],
    ['UUID', 'UUID', 'Globalnie unikalny identyfikator. W T-SQL: UNIQUEIDENTIFIER.', 'CREATE TABLE sesje (id UUID PRIMARY KEY);', { d: 'PostgreSQL', a: 'guid uniqueidentifier' }],
  ],
  'Transakcje': [
    ['BEGIN', 'BEGIN; … COMMIT;', 'Zaczyna transakcję: kilka zmian, które wejdą razem albo wcale. W MySQL: START TRANSACTION.', 'BEGIN;\nUPDATE produkty SET stan = stan - 1 WHERE id = 1;\nCOMMIT;', { a: 'start transaction transakcja' }],
    ['COMMIT', 'COMMIT;', 'Zatwierdza zmiany z transakcji.', "BEGIN;\nDELETE FROM produkty WHERE id = 2;\nCOMMIT;", { a: 'zatwierdź' }],
    ['ROLLBACK', 'ROLLBACK;', 'Cofa zmiany z transakcji.', 'BEGIN;\nDELETE FROM produkty;\nROLLBACK;\nSELECT COUNT(*) FROM produkty;', { a: 'cofnij wycofaj' }],
    ['SAVEPOINT', 'SAVEPOINT nazwa; … ROLLBACK TO nazwa;', 'Punkt w transakcji, do którego możesz wrócić.', 'BEGIN;\nSAVEPOINT p1;\nDELETE FROM produkty;\nROLLBACK TO p1;\nCOMMIT;', { a: 'punkt zapisu' }],
    ['SET TRANSACTION', 'SET TRANSACTION ISOLATION LEVEL READ COMMITTED;', 'Ustala, jak transakcje widzą nawzajem swoje zmiany.', 'SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;', { x: 1, a: 'izolacja' }],
  ],
  'Uprawnienia': [
    ['CREATE USER', "CREATE USER 'nazwa'@'host' IDENTIFIED BY 'hasło';", 'Tworzy użytkownika. Zapis zależy od bazy.', "CREATE USER 'ola'@'localhost' IDENTIFIED BY 'hasło';", { x: 1, a: 'użytkownik login' }],
    ['CREATE ROLE', 'CREATE ROLE nazwa;', 'Tworzy rolę, czyli zestaw uprawnień.', 'CREATE ROLE analityk;', { x: 1, a: 'rola' }],
    ['GRANT', 'GRANT uprawnienia ON tabela TO kto;', 'Nadaje uprawnienia.', 'GRANT SELECT, INSERT ON klienci TO analityk;', { x: 1, a: 'uprawnienia nadaj' }],
    ['REVOKE', 'REVOKE uprawnienia ON tabela FROM kto;', 'Odbiera uprawnienia.', 'REVOKE INSERT ON klienci FROM analityk;', { x: 1, a: 'odbierz' }],
  ],
  'Programowanie': [
    ['CREATE PROCEDURE', 'CREATE PROCEDURE nazwa(parametry)\nBEGIN\n  …\nEND', 'Zapisuje zestaw poleceń pod nazwą. W MySQL potrzebna jest też zmiana DELIMITER.', 'DELIMITER //\nCREATE PROCEDURE podwyzka(IN procent INT)\nBEGIN\n  UPDATE pracownicy SET pensja = pensja * (1 + procent / 100);\nEND//\nDELIMITER ;', { x: 1, a: 'procedura składowana delimiter' }],
    ['CREATE FUNCTION', 'CREATE FUNCTION nazwa(parametry) RETURNS typ …', 'Tworzy własną funkcję.', 'CREATE FUNCTION brutto(netto NUMERIC) RETURNS NUMERIC AS $$ SELECT netto * 1.23; $$ LANGUAGE sql;', { x: 1, a: 'funkcja' }],
    ['CALL', 'CALL procedura(argumenty);', 'Uruchamia procedurę. W T-SQL: EXEC.', 'CALL podwyzka(5);', { x: 1, a: 'exec execute wywołaj' }],
    ['CREATE TRIGGER', 'CREATE TRIGGER nazwa AFTER INSERT ON tabela\nBEGIN\n  …\nEND;', 'Wykonuje polecenia samoczynnie po zmianie danych. Podgląd uruchamia wyzwalacze w składni SQLite.', 'CREATE TRIGGER zdejmij_stan AFTER INSERT ON zamowienia\nBEGIN\n  UPDATE produkty SET stan = stan - 1 WHERE id = 1;\nEND;', { a: 'wyzwalacz' }],
    ['DECLARE', 'DECLARE @nazwa TYP = wartość;', 'Deklaruje zmienną w kodzie proceduralnym.', 'DECLARE @limit INT = 10;', { x: 1, d: 'T-SQL', a: 'zmienna' }],
  ],
  'Podgląd bazy': [
    ['SHOW TABLES', 'SHOW TABLES;', 'Lista tabel.', 'SHOW TABLES;', { d: 'MySQL', a: 'lista tabel' }],
    ['DESCRIBE', 'DESCRIBE tabela;', 'Kolumny tabeli z typami i kluczami.', 'DESCRIBE klienci;', { d: 'MySQL, Oracle', a: 'opis kolumn desc show columns' }],
    ['PRAGMA', 'PRAGMA nazwa;', 'Ustawienia i informacje SQLite.', "PRAGMA table_info('klienci');", { d: 'SQLite', a: 'ustawienia' }],
  ],
};
export const norm = s => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const DOCS = Object.entries(C).flatMap(([cat, l]) => l.map(([name, syntax, desc, ex, o = {}]) => ({ name, syntax, desc, ex, cat, x: !!o.x, d: o.d || '', n: norm(name), al: norm(o.a || '').split(' '), all: norm([name, o.a, cat, desc, syntax, o.d].join(' ')) })));
const byName = new Map(DOCS.map(d => [d.name.toUpperCase(), d]));
for (const d of DOCS) for (const a of d.al) if (/^[a-z_0-9]{2,}$/.test(a) && !byName.has(a.toUpperCase())) byName.set(a.toUpperCase(), d);
export const docOf = n => byName.get(String(n).toUpperCase());
export function searchDocs(q) {
  const w = norm(q).trim().split(/\s+/).filter(Boolean); if (!w.length) return DOCS; const f = w.join(' ');
  const pick = w => DOCS.map((d, i) => { if (!w.every(x => d.all.includes(x))) return null; const s = d.n === f ? 0 : d.n.startsWith(f) ? 1 : d.al.includes(f) ? 1.5 : w.every(x => d.n.includes(x)) ? 2 : w.every(x => d.n.includes(x) || d.al.some(a => a.startsWith(x))) ? 3 : 4; return { d, s, i }; }).filter(Boolean).sort((a, b) => a.s - b.s || a.i - b.i).map(x => x.d);
  // odmiana słów: gdy brak trafień, szukaj po rdzeniach, a potem po najdłuższym słowie
  const r = pick(w); if (r.length > 2) return r; const stem = w.map(x => /^(usu[nw]|doda|wsta|zmi[ae]|utw|twor)/.test(x) ? { usu: 'usu', dod: 'doda', wst: 'wsta', zmi: 'zmi', utw: 'tw', two: 'tw' }[x.slice(0, 3)] : x.length > 3 && !/\d/.test(x) ? x.slice(0, Math.max(3, x.length > 4 ? Math.max(4, x.length - 3) : 3)) : x); const r2 = [...new Set([...r, ...pick(stem)])]; if (r2.length || w.length < 2) return r2; return pick([[...stem].sort((a, b) => b.length - a.length)[0]]);
}
