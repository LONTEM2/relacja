export const EXAMPLES = {
  sklep: {
    name: 'sklep', label: 'Sklep internetowy', sql: `-- Osoby, które złożyły konto w sklepie
CREATE TABLE klienci (
  id         INT PRIMARY KEY AUTO_INCREMENT,
  imie       VARCHAR(50)  NOT NULL,
  nazwisko   VARCHAR(80)  NOT NULL,
  email      VARCHAR(120) NOT NULL UNIQUE,  -- służy do logowania
  utworzono  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Drzewo kategorii, np. Dom / Kuchnia
CREATE TABLE kategorie (
  id         INT PRIMARY KEY AUTO_INCREMENT,
  nazwa      VARCHAR(60) NOT NULL,
  rodzic_id  INT,  -- puste dla kategorii głównej
  FOREIGN KEY (rodzic_id) REFERENCES kategorie(id)
);

-- Oferta sklepu
CREATE TABLE produkty (
  id            INT PRIMARY KEY AUTO_INCREMENT,
  kategoria_id  INT NOT NULL,
  nazwa         VARCHAR(120) NOT NULL,
  cena          DECIMAL(10,2) NOT NULL CHECK (cena > 0),  -- brutto, w zł
  stan          INT NOT NULL DEFAULT 0,  -- sztuki w magazynie
  FOREIGN KEY (kategoria_id) REFERENCES kategorie(id)
);

-- Nagłówek zamówienia
CREATE TABLE zamowienia (
  id          INT PRIMARY KEY AUTO_INCREMENT,
  klient_id   INT NOT NULL,
  status      ENUM('nowe', 'opłacone', 'wysłane') DEFAULT 'nowe',
  zlozono     DATE NOT NULL,
  FOREIGN KEY (klient_id) REFERENCES klienci(id)
);

-- Co i ile zamówiono
CREATE TABLE pozycje (
  zamowienie_id  INT NOT NULL,
  produkt_id     INT NOT NULL,
  ilosc          INT NOT NULL DEFAULT 1,
  cena           DECIMAL(10,2) NOT NULL,  -- z dnia zakupu
  PRIMARY KEY (zamowienie_id, produkt_id),
  FOREIGN KEY (zamowienie_id) REFERENCES zamowienia(id) ON DELETE CASCADE,
  FOREIGN KEY (produkt_id) REFERENCES produkty(id)
);

INSERT INTO klienci (imie, nazwisko, email) VALUES
  ('Anna', 'Zielińska', 'anna@example.com'),
  ('Piotr', 'Maj', 'piotr@example.com');
INSERT INTO kategorie (nazwa, rodzic_id) VALUES ('Dom', NULL), ('Kuchnia', 1);
INSERT INTO produkty (kategoria_id, nazwa, cena, stan) VALUES
  (2, 'Czajnik emaliowany', 129.00, 14),
  (2, 'Deska dębowa', 59.90, 32),
  (1, 'Lampa stołowa', 210.00, 6);
INSERT INTO zamowienia (klient_id, status, zlozono) VALUES
  (1, 'opłacone', '2026-11-04'), (2, 'nowe', '2026-11-06'), (1, 'wysłane', '2026-11-09');
INSERT INTO pozycje VALUES (1, 1, 1, 129.00), (1, 2, 2, 59.90), (2, 3, 1, 210.00), (3, 2, 1, 59.90);

-- Ile wydał każdy klient
SELECT CONCAT(k.imie, ' ', k.nazwisko) AS klient,
       COUNT(DISTINCT z.id) AS zamowien,
       ROUND(SUM(p.ilosc * p.cena), 2) AS razem
FROM klienci k
JOIN zamowienia z ON z.klient_id = k.id
JOIN pozycje p ON p.zamowienie_id = z.id
GROUP BY k.id
ORDER BY razem DESC;
` },
  biblioteka: {
    name: 'biblioteka', label: 'Biblioteka', sql: `CREATE TABLE autorzy (
  id        SERIAL PRIMARY KEY,
  nazwa     TEXT NOT NULL,
  ur_rok    SMALLINT
);

CREATE TABLE ksiazki (
  id        SERIAL PRIMARY KEY,
  tytul     TEXT NOT NULL,
  isbn      VARCHAR(17) UNIQUE,
  wydano    SMALLINT CHECK (wydano > 1450)
);

CREATE TABLE ksiazka_autor (
  ksiazka_id  INT REFERENCES ksiazki(id) ON DELETE CASCADE,
  autor_id    INT REFERENCES autorzy(id),
  PRIMARY KEY (ksiazka_id, autor_id)
);

CREATE TABLE czytelnicy (
  id        SERIAL PRIMARY KEY,
  nazwa     TEXT NOT NULL,
  karta     CHAR(8) NOT NULL UNIQUE
);

CREATE TABLE wypozyczenia (
  id            SERIAL PRIMARY KEY,
  ksiazka_id    INT NOT NULL REFERENCES ksiazki(id),
  czytelnik_id  INT NOT NULL REFERENCES czytelnicy(id),
  od            DATE NOT NULL DEFAULT CURRENT_DATE,
  zwrot         DATE
);

COMMENT ON TABLE autorzy IS 'Autorzy i współautorzy';
COMMENT ON TABLE ksiazki IS 'Tytuły w katalogu';
COMMENT ON TABLE ksiazka_autor IS 'Łączy książki z autorami';
COMMENT ON TABLE czytelnicy IS 'Osoby z kartą biblioteczną';
COMMENT ON TABLE wypozyczenia IS 'Historia wypożyczeń';
COMMENT ON COLUMN wypozyczenia.zwrot IS 'puste, dopóki książka jest u czytelnika';

INSERT INTO autorzy (nazwa, ur_rok) VALUES ('Stanisław Lem', 1921), ('Olga Tokarczuk', 1962);
INSERT INTO ksiazki (tytul, wydano) VALUES ('Solaris', 1961), ('Bieguni', 2007);
INSERT INTO ksiazka_autor VALUES (1, 1), (2, 2);
INSERT INTO czytelnicy (nazwa, karta) VALUES ('Ewa Krawiec', 'BK000147');
INSERT INTO wypozyczenia (ksiazka_id, czytelnik_id, od) VALUES (1, 1, '2026-12-01');

-- Książki, które są teraz u czytelników
CREATE VIEW wypozyczone AS
SELECT k.tytul, c.nazwa AS czytelnik, w.od
FROM wypozyczenia w
JOIN ksiazki k ON k.id = w.ksiazka_id
JOIN czytelnicy c ON c.id = w.czytelnik_id
WHERE w.zwrot IS NULL;

SELECT * FROM wypozyczone;
` },
  uczelnia: {
    name: 'uczelnia', label: 'Uczelnia (T-SQL)', sql: `CREATE TABLE dbo.Wydzialy (
  Id     INT IDENTITY(1,1) PRIMARY KEY,
  Nazwa  NVARCHAR(100) NOT NULL
);
GO
CREATE TABLE dbo.Studenci (
  Id         INT IDENTITY(1,1) PRIMARY KEY,
  WydzialId  INT NOT NULL,
  Imie       NVARCHAR(50) NOT NULL,
  Nazwisko   NVARCHAR(80) NOT NULL,
  Indeks     CHAR(6) NOT NULL
);
GO
CREATE TABLE dbo.Kursy (
  Id     INT IDENTITY(1,1) PRIMARY KEY,
  Nazwa  NVARCHAR(100) NOT NULL,
  Ects   TINYINT NOT NULL DEFAULT 3
);
GO
CREATE TABLE dbo.Zapisy (
  StudentId  INT NOT NULL,
  KursId     INT NOT NULL,
  Ocena      DECIMAL(2,1) NULL,  -- puste do końca semestru
  CONSTRAINT PK_Zapisy PRIMARY KEY (StudentId, KursId)
);
GO
ALTER TABLE dbo.Studenci ADD CONSTRAINT FK_Studenci_Wydzialy FOREIGN KEY (WydzialId) REFERENCES dbo.Wydzialy(Id);
ALTER TABLE dbo.Studenci ADD CONSTRAINT UQ_Studenci_Indeks UNIQUE (Indeks);
ALTER TABLE dbo.Zapisy ADD CONSTRAINT FK_Zapisy_Studenci FOREIGN KEY (StudentId) REFERENCES dbo.Studenci(Id) ON DELETE CASCADE;
ALTER TABLE dbo.Zapisy ADD CONSTRAINT FK_Zapisy_Kursy FOREIGN KEY (KursId) REFERENCES dbo.Kursy(Id);
GO
INSERT INTO dbo.Wydzialy (Nazwa) VALUES (N'Informatyka'), (N'Matematyka');
INSERT INTO dbo.Studenci (WydzialId, Imie, Nazwisko, Indeks) VALUES (1, N'Jan', N'Wrona', '210345'), (2, N'Maria', N'Lis', '210346');
INSERT INTO dbo.Kursy (Nazwa, Ects) VALUES (N'Bazy danych', 5), (N'Analiza', 6);
INSERT INTO dbo.Zapisy VALUES (1, 1, 4.5), (1, 2, 3.0), (2, 2, 5.0);

SELECT TOP 5 s.Imie, s.Nazwisko, AVG(z.Ocena) AS Srednia
FROM dbo.Studenci s
JOIN dbo.Zapisy z ON z.StudentId = s.Id
GROUP BY s.Id, s.Imie, s.Nazwisko
ORDER BY Srednia DESC;
` },
};
