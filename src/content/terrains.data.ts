export const TERRAIN_DATA = {
  "plain": {
    "id": "plain",
    "name": "Równina",
    "icon": "🌾",
    "desc": "Jeśli masz co najmniej 2 jednostki w Walce Wręcz, wynik Walki Wręcz +3.",
    "histNote": "Brak dodatkowych premii kart historycznych."
  },
  "forest": {
    "id": "forest",
    "name": "Las",
    "icon": "🌲",
    "desc": "Jednostki Dystansu otrzymują o 1 obrażenie mniej (łączy się z Osłoną strzelców); jednostki Oblężenia nie dają Ognia.",
    "histNote": "Premia historyczna: Kozacy zaporoscy +2 siły."
  },
  "river": {
    "id": "river",
    "name": "Rzeka",
    "icon": "🌊",
    "desc": "Pierwsza nie-bohaterska jednostka Walki Wręcz każdej strony w rundzie ma -2 siły; nie-bohaterskie jednostki Dystansu dają +1 do wyniku Dystansu (maks. +3).",
    "histNote": "Premia historyczna: Kozacy zaporoscy +2 siły."
  },
  "fortress": {
    "id": "fortress",
    "name": "Twierdza",
    "icon": "🏰",
    "desc": "Nie-bohaterskie jednostki Dystansu dają +1 do wyniku Dystansu (maks. +3); pierwsza jednostka Oblężenia każdej strony w rundzie zadaje o 1 obrażenie mniej ze swojego efektu.",
    "histNote": "Premia historyczna: Augustyn Kordecki (+1 Dystansowi), Vauban (+1 Oblężeniu)."
  },
  "port": {
    "id": "port",
    "name": "Port",
    "icon": "⚓",
    "desc": "Każda strona zaczyna bitwę z +1 Prochem (2/3) i może wymienić 1 dodatkową kartę przed Rundą 1 (3 zamiast 2).",
    "histNote": "Premia historyczna: Galeon ze srebrem daje wybór +1 Proch albo wymianę 1 karty."
  }
} as const;
