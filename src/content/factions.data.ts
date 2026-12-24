export const FACTION_DATA = {
  "poland": {
    "id": "poland",
    "name": "Rzeczpospolita",
    "fullName": "Rzeczpospolita Obojga Narodów",
    "emblem": "🦅",
    "heroArt": "pl_jan_iii_sobieski",
    "perk": "Pasywka: Impet Szarży (+1 w Walce Wręcz) • Po wygranej rundzie dobierasz 1 kartę.",
    "nativeAbility": {
      "name": "Impet Szarży",
      "icon": "⚔️",
      "shortTag": "⚔️ Impet: +1 Walka Wr.",
      "desc": "Każda Twoja nie-bohaterska jednostka w Walce Wręcz (1. rząd) dostaje +1 siły. Dodatkowo po wygranej rundzie automatycznie dobierasz 1 kartę z talii."
    },
    "drumDesc": "Rytm Husarii (95 BPM)",
    "leaders": [
      {
        "id": "pl_l1",
        "name": "Jan III Sobieski — Szarża spod Wiednia",
        "desc": "Aktywuje Róg Dowódcy w Twojej Walce Wręcz (+2 siły każdej nie-bohaterskiej jednostce; nie działa przy Panice -2 i gdy Róg już jest aktywny).",
        "art": "pl_jan_iii_sobieski"
      },
      {
        "id": "pl_l2",
        "name": "Stefan Czarniecki — Przełamanie",
        "desc": "Usuwa całą pogodę ze stołu i daje +2 siły wszystkim Twoim nie-bohaterskim jednostkom w Walce Wręcz.",
        "art": "pl_hetman"
      },
      {
        "id": "pl_l3",
        "name": "Stanisław Koniecpolski — Zagon na Tyły",
        "desc": "Daje +2 siły wszystkim Twoim nie-bohaterskim jednostkom w Dystansie i zadaje 2 obrażenia najsilniejszemu nie-bohaterskiemu wrogowi. Hetman wielki koronny, pogromca Tatarów pod Martynowem i Szwedów pod Trzcianą.",
        "art": "leader_pl_koniecpolski"
      }
    ]
  },
  "france": {
    "id": "france",
    "name": "Francja",
    "fullName": "Królestwo Francji",
    "emblem": "⚜️",
    "heroArt": "fr_ludwik_xiii",
    "perk": "Pasywka: Sieć Intryg (Szpieg daje +2 losowemu sojusznikowi; wrogi Szpieg -1) • Wygrywasz remisy.",
    "nativeAbility": {
      "name": "Sieć Intryg",
      "icon": "👁️",
      "shortTag": "👁️ Intryga: Szpieg +2",
      "desc": "Wygrywasz remisy punktowe (o ile rywal nie jest Francją). Każdy Twój zagrany Szpieg daje +2 siły losowemu nie-bohaterskiemu sojusznikowi na stole, a wrogi Szpieg na Twoim stole ma -1 siły (min. 1)."
    },
    "drumDesc": "Werble Gwardii (110 BPM)",
    "leaders": [
      {
        "id": "fr_l1",
        "name": "Kardynał Richelieu — Sieć Szpiegów",
        "desc": "Dobierasz 1 kartę z talii i zadajesz po 2 obrażenia dwóm najsilniejszym nie-bohaterskim wrogom (działają Osłona strzelców, Las i Bastion Vaubana).",
        "art": "fr_richelieu"
      },
      {
        "id": "fr_l2",
        "name": "Ludwik XIII — Król Muszkieterów",
        "desc": "Aktywuje Róg Dowódcy w Twoim Dystansie (+2 siły każdej nie-bohaterskiej jednostce; nie działa przy Panice -2 i gdy Róg już jest aktywny).",
        "art": "fr_ludwik_xiii"
      },
      {
        "id": "fr_l3",
        "name": "Henri de Turenne — Marsz nad Ren",
        "desc": "Usuwa całą pogodę ze stołu i daje +2 siły wszystkim Twoim nie-bohaterskim jednostkom w Dystansie. Marszałek Francji, mistrz manewru i wojny podjazdowej nad Renem.",
        "art": "leader_fr_turenne"
      }
    ]
  },
  "spain": {
    "id": "spain",
    "name": "Hiszpania",
    "fullName": "Imperium Hiszpańskie",
    "emblem": "✝️",
    "heroArt": "es_konny_konkwistador",
    "perk": "Pasywka: Żelazny Szyk Tercio (+1 w Dystansie przy ≥2 jedn.) • 1 losowa jednostka zostaje na kolejną rundę.",
    "nativeAbility": {
      "name": "Żelazny Szyk Tercio",
      "icon": "🏹",
      "shortTag": "🏹 Tercio: +1 (≥2)",
      "desc": "Gdy w Twoim Dystansie (2. rząd) stoją co najmniej 2 jednostki, każda nie-bohaterska jednostka w tym rzędzie dostaje +1 siły. Między rundami 1 losowa nie-bohaterska jednostka (nie-szpieg; priorytet: Dystans) zostaje na stole."
    },
    "drumDesc": "Marsz Tercio (80 BPM)",
    "leaders": [
      {
        "id": "es_l1",
        "name": "Król Filip IV — Salwa Tercio",
        "desc": "Aktywuje Róg Dowódcy w Twoim Dystansie (+2 siły każdej nie-bohaterskiej jednostce; nie działa przy Panice -2 i gdy Róg już jest aktywny).",
        "art": "es_filip_iv"
      },
      {
        "id": "es_l2",
        "name": "Książę Alba — Ogień Zaporowy",
        "desc": "Rzuca Front Syberyjski (Walka Wręcz) i zadaje po 2 obrażenia dwóm najsilniejszym nie-bohaterskim wrogom (działają Osłona strzelców, Las i Bastion Vaubana).",
        "art": "hist_es_alba"
      },
      {
        "id": "es_l3",
        "name": "Ambrogio Spinola — Oblężenie Bredy",
        "desc": "Zdejmuje Ulewny Deszcz i daje +2 siły wszystkim Twoim nie-bohaterskim jednostkom w Oblężeniu. Genueński generał Hiszpanii, zdobywca Bredy w 1625 r.",
        "art": "leader_es_spinola"
      }
    ]
  },
  "ottoman": {
    "id": "ottoman",
    "name": "Osmanowie",
    "fullName": "Imperium Osmańskie",
    "emblem": "☪️",
    "heroArt": "os_pasza_gwardia",
    "perk": "Pasywka: Huk Wielkich Dział (1. Oblężenie w rundzie zadaje 2 obr.) • Losowe wskrzeszenie w R2 i R3.",
    "nativeAbility": {
      "name": "Huk Wielkich Dział",
      "icon": "💣",
      "shortTag": "💣 Kanonada: 2 obr.",
      "desc": "Pierwsza jednostka Oblężenia (3. rząd) zagrana w każdej rundzie zadaje dodatkowo 2 obrażenia najsilniejszemu nie-bohaterskiemu wrogowi (działają Osłona strzelców, Las i Bastion Vaubana; omija redukcję Twierdzy). Na starcie R2 i R3 1 losowa nie-bohaterska jednostka (nie-szpieg, poza Dzikiem) wraca z cmentarza na stół."
    },
    "drumDesc": "Mehter Sułtański (90 BPM)",
    "leaders": [
      {
        "id": "os_l1",
        "name": "Sułtan Murad IV — Wielkie Działa",
        "desc": "Aktywuje Róg Dowódcy w Twoim Oblężeniu (+2 siły każdej nie-bohaterskiej jednostce; nie działa przy Panice -2 i gdy Róg już jest aktywny).",
        "art": "os_sultan_murad_iv"
      },
      {
        "id": "os_l2",
        "name": "Kara Mustafa — Nawała Artyleryjska",
        "desc": "Zdejmuje Ulewny Deszcz i zadaje po 3 obrażenia dwóm najsilniejszym nie-bohaterskim wrogom (działają Osłona strzelców, Las i Bastion Vaubana).",
        "art": "os_pasza_gwardia"
      },
      {
        "id": "os_l3",
        "name": "Köprülü Mehmed Pasza — Reforma Korpusu",
        "desc": "Dobierasz 1 kartę z talii i dajesz +2 siły wszystkim Twoim nie-bohaterskim jednostkom w Walce Wręcz. Wielki wezyr, który żelazną ręką odbudował potęgę imperium.",
        "art": "leader_os_koprulu"
      }
    ]
  },
  "barbarian": {
    "id": "barbarian",
    "name": "Barbarzyńcy",
    "fullName": "Hordy Barbarzyńców i Rozbójników",
    "emblem": "🪓",
    "heroArt": "br_l1",
    "playable": false,
    "perk": "Pasywka: Bandycki Łup (+1 dla losowego zbója po śmierci wroga) • Równe 3 linie (~20% słabsza).",
    "nativeAbility": {
      "name": "Bandycki Łup",
      "icon": "🪓",
      "shortTag": "🪓 Łup: +1 po zabiciu",
      "desc": "Gdy na polu bitwy ginie wroga nie-bohaterska jednostka (od obrażeń lub Pożogi), losowy nie-bohaterski rozbójnik Barbarzyńców na stole dostaje +1 siły."
    },
    "drumDesc": "Bębny Watahy (102 BPM)",
    "leaders": [
      {
        "id": "br_l1",
        "name": "Harnaś Czarny Kruk — Rzeź na Trakcie",
        "desc": "Daje +2 siły wszystkim Twoim nie-bohaterskim jednostkom w Walce Wręcz i zadaje 2 obr. najsilniejszemu nie-bohaterskiemu wrogowi w Walce Wręcz."
      },
      {
        "id": "br_l2",
        "name": "Jednooki Błażej — Salwa z Zasadzki",
        "desc": "Daje +2 siły wszystkim Twoim nie-bohaterskim jednostkom w Dystansie i zadaje 2 obr. najsilniejszemu nie-bohaterskiemu wrogowi."
      },
      {
        "id": "br_l3",
        "name": "Puszkarz Zbiegły — Płonąca Bateria",
        "desc": "Zdejmuje Ulewny Deszcz i daje +2 siły wszystkim Twoim nie-bohaterskim jednostkom w Oblężeniu."
      },
      {
        "id": "br_l4",
        "name": "Czarna Klara — Zatruty Sztylet",
        "desc": "Zadaje po 2 obrażenia dwóm najsilniejszym nie-bohaterskim wrogom i dobiera 1 kartę z talii."
      },
      {
        "id": "br_l5",
        "name": "Wilk z Karpat — Okrutny Najazd",
        "desc": "Rzuca Gęstą Mgłę (Dystans) i daje +2 siły po 1 losowej nie-bohaterskiej jednostce w każdym Twoim rzędzie."
      }
    ]
  }
};
