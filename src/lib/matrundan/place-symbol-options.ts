/**
 * Gruppens egna val av symbol. Värdet är det som sparas i databasen, motivet
 * slås upp i `place-symbol.ts`. Databasen godtar fler äldre värden som delar
 * motiv med något av dessa, till exempel soppa och gryta.
 */
export const PLACE_SYMBOL_OPTIONS = [
  { symbol: "🍽️", label: "Bestick" },
  { symbol: "🍕", label: "Pizza" },
  { symbol: "🍝", label: "Pasta" },
  { symbol: "🍔", label: "Hamburgare" },
  { symbol: "🌮", label: "Taco" },
  { symbol: "🥙", label: "Kebab och wrap" },
  { symbol: "🧆", label: "Falafel" },
  { symbol: "🌭", label: "Korv" },
  { symbol: "🍣", label: "Sushi" },
  { symbol: "🍜", label: "Nudlar" },
  { symbol: "🥟", label: "Dumplings" },
  { symbol: "🍛", label: "Curry" },
  { symbol: "🐟", label: "Fisk och skaldjur" },
  { symbol: "🥩", label: "Kött och grill" },
  { symbol: "🥘", label: "Gryta och soppa" },
  { symbol: "🫒", label: "Smårätter" },
  { symbol: "🥗", label: "Sallad" },
  { symbol: "🌿", label: "Vegetariskt" },
  { symbol: "☕", label: "Kaffe" },
  { symbol: "🥐", label: "Bakverk" },
  { symbol: "🍞", label: "Bröd" },
  { symbol: "🍦", label: "Glass" },
] as const;
