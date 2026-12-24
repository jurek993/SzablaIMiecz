/**
 * Krótka notka historyczna każdej karty — jedno zdanie.
 * Dla kart historycznych z dłuższym opisem w danych notka jest jego
 * streszczeniem; reszta napisana w klimacie XVII wieku.
 */
export const CARD_NOTES: Record<string, string> = {
  // Rzeczpospolita
  pl_jan_iii_sobieski:
    'Król Polski (1674–1696), który pod Wiedniem w 1683 r. poprowadził największą szarżę jazdy w dziejach i złamał potęgę osmańską.',
  pl_hetman:
    'Buława hetmańska była najwyższą władzą wojskową Rzeczypospolitej — hetman mógł prowadzić wojnę niemal jak suwerenny władca.',
  pl_husaria:
    'Skrzydlata jazda kopijnicza, elita wojsk Rzeczypospolitej, której szarże rozstrzygały bitwy od Kircholmu po Wiedeń.',
  pl_szlachcic:
    'Szlachcic służył w pospolitym ruszeniu i chorągwiach zaciężnych, broniąc wolności szlacheckich szabla w dłoni.',
  pl_kozak:
    'Kozacy znad Dniepru byli mistrzami wojny podjazdowej i rejestrów wojskowych, a ich czajki siały postrach na Morzu Czarnym.',
  pl_rycerz_ziemi:
    'Ziemianin z chorągwi powiatowej stawał pod sztandarem własnej ziemi, gdy sejm uchwalał pospolite ruszenie.',
  pl_tatarzy:
    'Tatarzy litewscy służyli Rzeczypospolitej jako lekka jazda zwiadowcza, osiedlani na ziemiach królewskich od czasów Witolda.',
  pl_ksiadz:
    'Kapelan obozowy niósł pociechę duchową, a kazania ks. Piotra Skargi poruszały sumienia całej Rzeczypospolitej.',
  pl_krolowa_bona:
    'Bona Sforza, żona Zygmunta Starego, zbudowała potęgę ekonomiczną Jagiellonów i sprowadziła do Polski włoską kuchnię.',
  pl_armaty_rzeczypospolitej:
    'Artyleria koronna pod dowództwem Krzysztofa Arciszewskiego należała w XVII w. do najnowocześniejszych w Europie.',
  pl_janusz_radziwill:
    'Hetman wielki litewski, który w 1655 r. podpisał ugodę w Kiejdanach i oddał Litwę pod protekcję Szwecji.',
  pl_liberum_veto:
    'Zasada jednomyślności sejmowej: jedno „nie pozwalam” mogło zerwać cały sejm — po raz pierwszy w 1652 r.',
  // Francja
  fr_ludwik_xiii:
    'Król Francji (1610–1643), który z Richelieu złamał potęgę hugenotów i wprowadził Francję do wojny trzydziestoletniej.',
  fr_dartagnan:
    'Charles de Batz-Castelmore, kapitan muszkieterów Ludwika XIV, pierwowzór bohatera powieści Dumasa, poległ pod Maastricht w 1673 r.',
  fr_muszkieter_krolewski:
    'Muszkieterowie gwardii królewskiej, utworzeni w 1622 r., byli elitą dworu i pola bitwy zarazem.',
  fr_richelieu:
    'Kardynał i pierwszy minister Francji (1624–1642), twórca nowoczesnej dyplomacji i zasady raison d’État.',
  fr_dobosz_gwardii:
    'Dobosz wybijał rytm marszu i sygnały bojowe — jego bęben był głosem dowódcy w hałasie bitwy.',
  fr_dragon_gwardii:
    'Dragoni poruszali się konno, a walczyli pieszo, łącząc szybkość jazdy z ogniem muszkietów.',
  fr_halabardnik_kardynala:
    'Halabardnicy strzegli osoby kardynała Richelieu, którego życie było celem licznych spisków dworskich.',
  fr_medyk_gwardii:
    'Chirurgowie gwardii królewskiej opatrywali rannych jeszcze na polu bitwy, co w XVII w. było rzadkością.',
  fr_krolewska_kolubryna:
    'Długolufowe kolubryny królewskie raziły mury twierdz z odległości, z której obrońcy ledwie widzieli baterię.',
  fr_strzelec_gwardii:
    'Strzelcy gwardii francuskiej słynęli z dyscypliny salw, które łamały szyki hiszpańskich tercios.',
  fr_markiz_de_cinq_mars:
    'Faworyt Ludwika XIII stracony w 1642 r. za spisek z Hiszpanią przeciw Richelieu.',
  fr_biala_flaga:
    'Biała flaga Burbonów była znakiem króla Francji — i sygnałem kapitulacji twierdzy.',
  // Hiszpania
  es_filip_iv:
    'Król Hiszpanii (1621–1665), za którego panowania imperium hiszpańskie zaczęło tracić hegemonię w Europie.',
  es_konny_konkwistador:
    'Konni konkwistadorzy podbili imperia Azteków i Inków, budząc grozę wśród ludów, które nie znały koni.',
  es_arkebuzer_tercio:
    'Arkebuzerzy tercios osłaniali mur pik ogniem, tworząc najgroźniejszą piechotę Europy przez ponad sto lat.',
  es_galeon_dziala:
    'Galeony hiszpańskie, uzbrojone w dziesiątki dział, strzegły srebra płynącego z Ameryki do Europy.',
  es_szermierz_destreza:
    'Destreza, hiszpańska sztuka szermierki oparta na geometrii, uchodziła za najdoskonalszą szkołę fechtunku epoki.',
  es_konkwistador:
    'Konkwistadorzy w morionach i napierśnikach zdobyli dla korony hiszpańskiej kontynent większy od Europy.',
  es_kapelan_misjonarz:
    'Kapelani tercios i misjonarze szli z armią przez Flandrię i Amerykę, niosąc wiarę i pociechę żołnierzom.',
  es_pikinier_tercio:
    'Mur pik tercios był nie do złamania dla jazdy — tak walczyli Hiszpanie od Pawii po Rocroi.',
  es_inkwizytor:
    'Hiszpańska inkwizycja, powołana w 1478 r., przez wieki tropiła herezję i ukrytych wyznawców innych wiar.',
  es_rodelero:
    'Rodelero z mieczem i okrągłą tarczą był hiszpańską odpowiedzią na szwajcarskie czworoboki pik.',
  es_lope_de_aguirre:
    'Buntownik i awanturnik, który w 1561 r. wypowiedział posłuszeństwo królowi Hiszpanii i zginął w Wenezueli.',
  es_azteckie_zloto:
    'Złoto i srebro Azteków oraz Inków finansowały wojny Habsburgów w całej Europie.',
  // Osmanowie
  os_sultan_murad_iv:
    'Sułtan Murad IV (1623–1640) żelazną ręką przywrócił porządek w imperium i odzyskał Bagdad.',
  os_pasza_gwardia:
    'Wielki wezyr był drugą osobą imperium — dowodził armią i rządził w imieniu sułtana.',
  os_artyleria_topczu:
    'Korpus topçu, osmańskich artylerzystów, odlewał działa, które kruszyły mury Konstantynopola i Belgradu.',
  os_lucznik_osmanski:
    'Kanonierzy sułtańscy obsługiwali ciężkie działa oblężnicze, postrach twierdz pogranicza.',
  os_spahis:
    'Baterie polowe Osmanów wspierały jazdę sipahów ogniem kartaczowym w otwartym polu.',
  os_janczar:
    'Janczarzy, elitarna piechota sułtana rekrutowana z chrześcijańskich chłopców, byli sercem osmańskiej armii.',
  os_medyk_hekim:
    'Hekim, lekarz sułtański, łączył medycynę arabską z doświadczeniem obozowym.',
  os_szpieg_porty:
    'Dragomani, tłumacze Wysokiej Porty, byli oczami i uszami imperium na europejskich dworach.',
  os_deli_jezdzcy:
    'Deli, „szalona” lekka jazda osmańska, siała panikę brawurowymi szarżami w pierwszej linii.',
  os_azab:
    'Azabowie i saperzy kopali aprosze i podkopy pod murami obleganych twierdz.',
  os_abaza_mehmed_pasza:
    'Abaza Mehmed Pasza, gubernator Erzurumu, zbuntował się przeciw sułtanowi i przez lata trzymał wschód imperium.',
  os_gemuse_kebab:
    'Kebab z warzywami z kuchni polowej janczarów — żołnierz maszeruje na żołądku.',
  // Zbójcy
  br_watazka:
    'Watażka zbójecki rządził bandą jak hetman armią — dzielił łupy i sądził zdrajców.',
  br_rabus:
    'Rabusiowie gościńcowi czyhali na kupieckie wozy na traktach, z dala od miast i straży.',
  br_najemnik:
    'Zbiegły najemnik sprzedawał szablę temu, kto płacił — czasem własnej bandzie.',
  br_strzelec:
    'Leśni strzelcy znali każdą ścieżkę puszczy i strzelali z zasadzki jak myśliwi do zwierzyny.',
  br_hajduk:
    'Hajducy bałkańscy byli jednocześnie zbójcami i bohaterami ludowymi walczącymi z Osmanami.',
  br_znachor:
    'Obozowy znachor leczył ziołami i zaklęciami, gdy prawdziwy chirurg był za daleko.',
  br_armata:
    'Zdobyczna armata była skarbem bandy — jedna salwa otwierała bramy dworów.',
  br_podpalacz:
    'Podpalacze wozów siali panikę w taborach kupieckich i wojskowych.',
  br_saper:
    'Grabieżca saper podkopywał się pod spichlerze i skarbce bogatych dworów.',
  br_szpicel:
    'Przekupny szpicel sprzedawał wieści każdej stronie — dopóki ktoś nie zapłacił więcej.',
  br_zasadzka:
    'Zasadzka na trakcie była najstarszym rzemiosłem wojny podjazdowej.',
  // Specjalne
  sp_frost:
    'Zimy XVII wieku, w szczycie małej epoki lodowej, zamrażały rzeki i pozwalały armiom przechodzić po lodzie.',
  sp_fog:
    'Gęsta mgła nad polem bitwy potrafiła ukryć cały korpus — tak wygrywano bitwy bez jednego strzału.',
  sp_rain:
    'Ulewny deszcz gasił lonty muszkietów i zamieniał drogi w błoto, w którym grzęzła artyleria.',
  sp_clear:
    'Czyste niebo sprzyjało artylerii i zwiadowcom — dowódcy czekali na nie jak na posiłki.',
  sp_horn:
    'Róg dowódcy zbierał rozproszone oddziały i wzywał odwody w decydującym momencie bitwy.',
  sp_scorch:
    'Taktyka spalonej ziemi głodziła nadciągającą armię — stosowali ją wszyscy, od Czarnieckiego po Turków.',
  sp_decoy:
    'Podstęp i pozorowane odwroty rozstrzygały bitwy od czasów starożytnych po XVII wiek.',
  // Historyczne
  hist_pl_lisowczycy:
    'Lekka jazda Aleksandra Lisowskiego słynęła z błyskawicznych zagonów od Moskwy po Ren.',
  hist_pl_wybraniecka:
    'Piechota chłopska Stefana Batorego osłaniała artylerię i prace saperskie wojsk koronnych.',
  hist_pl_tabor:
    'Ruchoma warownia z wozów bojowych odpierała szarże jazdy na stepach Ukrainy.',
  hist_pl_kordecki:
    'Przeor Augustyn Kordecki w 1655 r. obronił Jasną Górę przed Szwedami, budząc ducha oporu w całej Polsce.',
  hist_pl_pasek:
    'Jan Chryzostom Pasek, żołnierz Czarnieckiego, zostawił najsłynniejsze polskie pamiętniki XVII wieku.',
  hist_fr_conde:
    'Wielki Kondeusz pod Rocroi w 1643 r. złamał hiszpańskie tercios i zakończył ich epokę.',
  hist_fr_gwardia_szw:
    'Szwajcarscy najemnicy byli gwardią królów Francji i symbolem żelaznej dyscypliny.',
  hist_fr_cabinet_noir:
    'Tajna komórka Richelieu przechwytywała i łamała szyfry dyplomatyczne całej Europy.',
  hist_fr_vauban:
    'Vauban, najwybitniejszy inżynier XVII wieku, zbudował pas twierdz gwiaździstych wokół Francji.',
  hist_fr_dragoni:
    'Dragoni królewscy jeździli konno, a walczyli pieszo ogniem muszkietów.',
  hist_es_tercio_flandes:
    'Weterani Armii Flandrii byli trzonem hiszpańskiej potęgi w wojnie osiemdziesięcioletniej.',
  hist_es_herreruelos:
    'Czarna jazda z pistoletami kołowymi stosowała karakol — salwę i odwrót szeregami.',
  hist_es_galeon:
    'Flota Srebrna przewoziła amerykańskie srebro do Sewilli pod osłoną ciężkich dział.',
  hist_es_alba:
    'Żelazny Książę Alba, strateg tercios, zasłynął dyscypliną i okrucieństwem w Niderlandach.',
  hist_es_potosi:
    'Góra Cerro Rico w Potosí dawała Hiszpanii srebro, którym opłacano armie całej Europy.',
  hist_os_sipahowie:
    'Sipahowie, lenna ciężka jazda imperium, rozstrzygali bitwy uderzeniami ze skrzydeł.',
  hist_os_akinci:
    'Akıncı, szybka jazda zagonowa pogranicza, rozpoznawała wroga przed nadejściem głównej armii.',
  hist_os_deliler:
    'Deliler w orlich skrzydłach łamali morale wroga samą brawurą pierwszej szarży.',
  hist_os_humbaraci:
    'Humbaracı rzucali żeliwne granaty i obsługiwali moździerze przy oblężeniach twierdz.',
  hist_os_kociol:
    'Święty kocioł orty janczarskiej był jej sztandarem — jego utrata łamała ducha oddziału.',
  hist_pl_dziala_koronne:
    'Artyleria koronna przygotowywała szarże husarii ogniem z dział polowych.',
  hist_fr_bateria_krolewska:
    'Królewskie baterie Francji były dumą Ludwika XIV i postrachem oblężonych twierdz.',
  hist_es_dziala_mediolanu:
    'Mediolańskie ludwisarnie odlewały działa dla hiszpańskich armii w Italii i Flandrii.',
  hist_os_wielka_bombarda:
    'Wielkie bombardy osmańskie kruszyły mury, których nie ruszyła żadna inna broń.',
  hist_nt_artyl_polowa:
    'Najemni puszkarze sprzedawali swój kunszt każdej armii, która miała proch i złoto.',
  hist_nt_dziala_szw:
    'Lekkie działa regimentowe Gustawa Adolfa towarzyszyły piechocie w szyku bojowym.',
  hist_nt_kontrmarsz:
    'Holenderski kontrmarsz Maurycego Orańskiego utrzymywał ciągły ogień muszkietów.',
  hist_nt_kozacy_zap:
    'Kozacy zaporoscy byli mistrzami wojny podjazdowej i przepraw na czajkach.',
  hist_nt_tatarzy_kr:
    'Jazda Chanatu Krymskiego była najgroźniejszym harcownikiem Europy Wschodniej.',
  hist_nt_markietanka:
    'Markietanki woziły za armią prowiant, proch i wieści z sąsiednich obozów.',
  hist_nt_tyfus:
    'Tyfus obozowy dziesiątkował armie XVII wieku szybciej niż ogień artylerii.',
  hist_nt_chirurg:
    'Chirurg polowy wyciągał ołowiane kule i wracał weteranów pod sztandar.',
  hist_nt_dzik:
    'Odyniec z puszczy potrafił wpaść między szyki, siejąc zamęt jak oddział jazdy.',
  hist_pl_wozy_amunicyjne:
    'Bez wozów amunicyjnych husaria byłaby tylko bardzo szybką piechotą.',
  hist_fr_konwoj_prochowy:
    'Królewska intendentura dbała, by proch docierał na front przed chwałą.',
  hist_es_magazyn_antwerpia:
    'Antwerpia była magazynem i bankiem hiszpańskiej Armii Flandrii.',
  hist_os_cebeci:
    'Cebeci nosili proch i broń janczarów — bez nich korpus był tylko paradą.',
  hist_nt_woz_beczki_prochu:
    'Wóz z beczkami prochu był najniebezpieczniejszym miejscem każdego obozu.',
  hist_pl_jasna_gora:
    'Obrona Jasnej Góry w 1655 r. stała się symbolem oporu przeciw szwedzkiemu Potopowi.',
  hist_fr_linie_vaubana:
    'Linie Vaubana były geometrią, która strzela — systemem twierdz broniących Francji.',
  hist_es_tercio_szyk:
    'Piki w ziemię, muszkiety na ramię — szyk tercios czekał na szarżę jazdy.',
  hist_os_tabor_janczarski:
    'Za wozami taboru janczarzy strzelali dalej, nawet gdy wozy płonęły.',
  hist_nt_tabor_wojenny:
    'Tabor z wozów połączonych łańcuchami był ruchomą twierdzą stepowych wojen.',
  hist_pl_szkoci_koronne:
    'Szkoccy najemnicy służyli w wojskach koronnych przez całe XVII stulecie.',
  hist_fr_pulk_niemiecki:
    'Niemieckie pułki najemne maszerowały za króla Francji i za zaległy żołd.',
  hist_es_landsknechci:
    'Landsknechci z dwuręcznymi mieczami brali podwójny żołd i szli pierwsi do szturmu.',
  hist_os_wolosi_hospodarscy:
    'Wołosi hospodarscy służyli Porcie jako lekka jazda i przewodnicy pogranicza.',
  hist_nt_kompania_najemna:
    'Kapitan kompanii najemnej pytał tylko o dwie rzeczy: ile i kiedy płacą.',
  hist_pl_zasadzka_las:
    'Zasadzka w lesie była bronią słabszych — las milczał zawsze za długo.',
  hist_fr_pajeczyna_richelieu:
    'Richelieu nie wysyłał armii, tylko listy — jego sieć agentów oplatała Europę.',
  hist_es_emboscada:
    'Emboscada, hiszpańska zasadzka, czyhała na drogach Flandrii i Italii.',
  hist_os_rajd_akinci:
    'Rajdy akıncı pustoszyły pogranicze, zostawiając za sobą tylko kurz i zgliszcza.',
  hist_nt_falszywy_odwrot:
    'Pozorowana ucieczka wciągała wroga w pułapkę od czasów stepowych wojen.',
  hist_nt_zwiad_podsluch:
    'Jeden zwiadowca w krzakach wart był całej kompanii jazdy.',
  camp_pl_zagloba: 'Jan Onufry Zagłoba z Trylogii — szlachcic, gaduła i mistrz forteli, który twierdził, że Diabeł Boruta był jego krewniakiem.',
  camp_fr_zelazna_maska: 'Tajemniczy więzień Ludwika XIV, trzymany w masce przez 34 lata; jego tożsamość do dziś budzi spory historyków.',
  camp_es_szkieletor: 'Legenda o konkwistadorze, który nie zaznał spokoju, bo złoto Nowego Świata ciążyło mu bardziej niż zbroja.',
  camp_os_kebab: 'Obrotowy rożen kebaba narodził się w Imperium Osmańskim; dobry kucharz był w obozie cenniejszy niż niejeden pasza.',
};
