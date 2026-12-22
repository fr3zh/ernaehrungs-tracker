// Bilder für Makros und Mahlzeiten. Nur feste Vorlagen, nie Nutzertext.
const svg = (box, body) => `<svg viewBox="0 0 ${box} ${box}" fill="none" stroke="#3b2a20" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;

export const MACRO_ICONS = {
  p: svg(64, `<path d="M4 47c10 7 34 7 46 0l-3 6c-10 5-30 5-40 0z" fill="#dfe6ea"/>
    <path d="M44 24l8-9m-2-3a3.4 3.4 0 1 1 5 4 3.4 3.4 0 1 1-4 4" fill="#fff"/><path d="M32 20l3-9m-3-2a3 3 0 1 1 5 1 3 3 0 1 1-1 5" fill="#fff"/>
    <path d="M7 41c0-13 11-22 24-21 6 0 9 3 14 2 6-1 9 4 7 10-3 11-13 17-26 17C15 49 7 48 7 41z" fill="#c8764a"/>
    <path d="M27 42c-3-7 2-14 9-14 6 0 10-3 12-1" /><path d="M13 36c2-6 7-10 13-11" stroke="#e9a57c" stroke-width="3"/>
    <ellipse cx="42" cy="48" rx="7" ry="9" fill="#f3c9a4"/><ellipse cx="54" cy="49" rx="7" ry="9" fill="#f8dabd"/>`),
  c: svg(64, `<path d="M24 14c0-6 28-7 28 2 0 3-2 4-2 4v16H26V20s-2-2-2-6z" fill="#a8683a"/>
    <path d="M5 18c0-8 28-9 28 1 0 3-2 5-2 5v17H8V24s-3-2-3-6z" fill="#f6d9a6"/>
    <path d="M32 36c1-10 26-11 28 0z" fill="#fff"/><path d="M39 32h.1M45 30h.1M51 32h.1" stroke="#9aa7b0" stroke-width="2.5"/>
    <path d="M30 36h32c0 11-7 17-16 17s-16-6-16-17z" fill="#6fb3ea"/>
    <ellipse cx="20" cy="49" rx="17" ry="9" fill="#cf8c4c"/><path d="M12 45l4 6M19 43l4 7M26 44l4 6"/>`),
  f: svg(64, `<rect x="16" y="4" width="10" height="9" rx="2" fill="#8a5630"/>
    <path d="M17 13h8v9c7 4 9 9 9 16v14c0 5-3 7-7 7H14c-4 0-7-2-7-7V38c0-7 3-12 10-16z" fill="#f2f6e8"/>
    <path d="M9 34h23c2 3 2 6 2 9v9c0 5-3 7-7 7H14c-4 0-7-2-7-7v-9c0-3 0-6 2-9z" fill="#f0c52e"/><path d="M25 17c7-3 11 3 7 9" />
    <path d="M52 21c8 6 11 19 5 28-6 8-19 9-25 2-6-8-1-17 6-22 6-4 8-12 14-8z" fill="#4f7d35"/>
    <path d="M50 27c6 5 8 14 4 20-5 6-13 6-17 1-4-6 0-12 5-15 4-3 5-8 8-6z" fill="#dbe89a" stroke="none"/><circle cx="46" cy="42" r="6" fill="#8a5630"/>`),
};

const PACK = {
  stick: svg(48, `<g transform="rotate(-42 24 24)"><rect x="17" y="3" width="14" height="42" rx="1.5" fill="#1f1f22" stroke="none"/><rect x="17" y="24" width="14" height="8" fill="#f2cd3a" stroke="none"/><rect x="17" y="32" width="14" height="13" rx="1.5" fill="#c22b4a" stroke="none"/><path d="M21 9v10M25 9v10" stroke="#fff"/></g>`),
  bottle: svg(48, `<rect x="18" y="3" width="12" height="6" rx="1.5" fill="#7a3b2a" stroke="none"/><path d="M18 10h12l3 7-2 6 2 6-2 14c0 2-14 2-14 0l-2-14 2-6-2-6z" fill="#2c3142" stroke="none"/><path d="M16 18h16v11H16z" fill="#4a5470" stroke="none"/><path d="M17 33h14l-1 8H18z" fill="#c99a74" stroke="none"/><path d="M20 23h8" stroke="#fff"/>`),
  shaker: svg(48, `<path d="M15 14h18l-2 28c0 2-14 2-14 0z" fill="#f3a5b5" stroke="none"/><path d="M15 14h18l-1 9H16z" fill="#fbe1e6" stroke="none"/><rect x="13" y="7" width="22" height="8" rx="2" fill="#33363f" stroke="none"/><path d="M28 27h3M28 32h3M28 37h2" stroke="#fff" stroke-width="1.6"/>`),
  tub: svg(48, `<rect x="11" y="14" width="26" height="29" rx="4" fill="#e6f1f8" stroke="none"/><rect x="9" y="7" width="30" height="8" rx="2.5" fill="#2f6f9f" stroke="none"/><path d="M11 23h26v12H11z" fill="#7fb2d4" stroke="none"/><path d="M17 29h14" stroke="#fff"/>`),
};
// Reihenfolge zählt: das erste passende Stichwort im Namen gewinnt.
const RULES = [
  [/kreatin|creatin|stick/, PACK.stick], [/kollagen|collagen|pulver|vitamin|supplement|tablette|kapsel/, PACK.tub],
  [/shake|whey|isolate|smoothie/, PACK.shaker], [/kaffeegetränk|eiskaffee|proteindrink|milchgetränk/, PACK.bottle],
  [/frühstück/, "🍳"], [/curry|gulasch|chili|eintopf|ramen/, "🍛"], [/suppe|brühe/, "🍲"], [/pizza/, "🍕"], [/burger/, "🍔"], [/döner|wrap|burrito|kebab/, "🌯"], [/pommes|fritten/, "🍟"],
  [/salat/, "🥗"], [/nudel|pasta|spaghetti|lasagne/, "🍝"], [/sushi/, "🍣"], [/bowl/, "🥗"], [/pfannkuchen|pancake/, "🥞"], [/müsli|hafer|porridge|granola|cornflakes/, "🥣"],
  [/lachs|fisch|thunfisch/, "🐟"], [/garnele|shrimp/, "🍤"], [/hähnchen|huhn|hühnchen|chicken|pute/, "🍗"], [/steak|rind|hack|schwein|schnitzel|fleisch/, "🥩"], [/speck|bacon|schinken|salami|wurst/, "🥓"],
  [/reis(?!e)/, "🍚"], [/sandwich|toast/, "🥪"], [/croissant/, "🥐"], [/brot|brötchen|semmel/, "🍞"], [/kartoffel/, "🥔"], [/(?:^|[^\p{L}])(?:ei|eier|rührei|spiegelei|omelett)(?!\p{L})/u, "🥚"],
  [/käse|mozzarella|feta/, "🧀"], [/joghurt|skyr|quark|pudding/, "🥛"], [/avocado/, "🥑"], [/banane/, "🍌"], [/apfel/, "🍎"], [/beere|erdbeer/, "🍓"], [/traube/, "🍇"], [/orange|mandarine/, "🍊"], [/obst|frucht|kiwi|mango/, "🥝"],
  [/nuss|nüsse|mandel|cashew|erdnuss/, "🥜"], [/schoko|riegel/, "🍫"], [/keks|plätzchen|cookie/, "🍪"], [/kuchen|torte|muffin/, "🍰"], [/eis(?!en|en)(?!\p{L})/u, "🍨"], [/brokkoli|gemüse|spinat/, "🥦"], [/tofu|linse|bohne|kichererbse/, "🫘"],
  [/kaffee|espresso|cappuccino|latte/, "☕"], [/tee(?!\p{L})/u, "🍵"], [/milch|kakao/, "🥛"], [/bier/, "🍺"], [/wein(?!\p{L})/u, "🍷"], [/saft|cola|limo|drink/, "🥤"], [/öl(?!\p{L})/u, "🫒"], [/wasser(?!\p{L})/u, "💧"],
];
// Liefert { svg } oder { emoji }. Der Name zählt vor der Marke oder Info.
export function mealIcon(meal) {
  for (const t of [meal.name, meal.info]) {
    const s = String(t || "").toLowerCase();
    const hit = RULES.find(([rx]) => rx.test(s));
    if (hit) return hit[1].startsWith("<svg") ? { svg: hit[1] } : { emoji: hit[1] };
  }
  return { emoji: "🍽️" };
}
