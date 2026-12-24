# ADR 0003: Trójwymiarowa mapa kampanii

- Status: propozycja do oceny w Pull Requeście
- Kontekst: kampania korzystała z płaskiej mapy; celem jest realistyczny
  relief geograficzny Europy i Azji Mniejszej w stylistyce kartografii
  XVII wieku, bez zmiany reguł kampanii.

## Decyzja

Ekran kampanii renderuje domyślnie reliefowy stół wojenny w WebGL
(`src/ui/campaign-map-3d.ts`), bez nowej zależności zewnętrznej:

- teksturą jest istniejąca pergaminowa mapa `bg_camp_europe`,
- wysokość terenu wynika z maski lądu siatki prowincji oraz pasm górskich
  umieszczonych w rzeczywistych położeniach (m.in. Pireneje, Alpy,
  Karpaty, Apeniny, Bałkany i góry Skandynawskie),
- morze leży poniżej lądu, a mapa stoi na drewnianym cokole,
- wpływy frakcji, podświetlenia ruchów i granice są teksturą nakładaną
  na relief; pinezki prowincji, szlaki i łacińskie nazwy mórz są
  rzutowane z przestrzeni 3D do DOM, więc pozostają klikalne i dostępne,
- kamerę obraca się przeciąganiem, przybliża kółkiem lub szczypaniem,
  a widok można zresetować,
- płaska mapa 2D pozostaje trybem awaryjnym (przełącznik 3D/2D,
  zapamiętywany lokalnie) i włącza się automatycznie, gdy WebGL jest
  niedostępny.

Silnik kampanii, dane prowincji, zapisy i reguły ruchu nie zmieniają się.

## Konsekwencje

- Znaczniki miast na reliefie używają pozycji geograficznych, podczas gdy
  współrzędne rozgrywki pozostają schematyczne dla czytelności etykiet 2D.
- Zmiany wyglądu mapy wymagają weryfikacji na komputerze i telefonie
  (`styles.css` oraz `styles-mobile.css`).
