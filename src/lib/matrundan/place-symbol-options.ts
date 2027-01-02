import { motifForSavedSymbol } from "./place-symbol";

type PlaceSymbolOption = { symbol: string; label: string };

/**
 * Gruppens egna val av symbol, ett per motiv. Värdet är det som sparas i
 * databasen, motivet slås upp i `place-symbol.ts`. Databasen godtar fler äldre
 * värden som delar motiv med något av dessa, till exempel soppa och gryta.
 */
export const PLACE_SYMBOL_GROUPS: readonly {
  title: string;
  options: readonly PlaceSymbolOption[];
}[] = [
  {
    title: "Mat",
    options: [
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
    ],
  },
  {
    title: "Kök",
    options: [
      { symbol: "husman", label: "Husmanskost" },
      { symbol: "thai", label: "Thailändskt" },
      { symbol: "vietnamesiskt", label: "Vietnamesiskt" },
      { symbol: "koreanskt", label: "Koreanskt" },
      { symbol: "japanskt", label: "Japanskt" },
      { symbol: "asiatiskt", label: "Asiatiskt" },
      { symbol: "mellanostern", label: "Mellanöstern" },
      { symbol: "persiskt", label: "Persiskt" },
      { symbol: "grekiskt", label: "Grekiskt" },
      { symbol: "spanskt", label: "Spanskt" },
    ],
  },
  {
    title: "Fika och dryck",
    options: [
      { symbol: "☕", label: "Kaffe" },
      { symbol: "🥐", label: "Bakverk" },
      { symbol: "🍞", label: "Bröd" },
      { symbol: "🍦", label: "Glass" },
      { symbol: "pub", label: "Öl och pub" },
    ],
  },
  {
    // Bestick säger inget om maten och hör därför inte till någon av grupperna ovan.
    title: "Övrigt",
    options: [{ symbol: "🍽️", label: "Bestick" }],
  },
];

export const PLACE_SYMBOL_OPTIONS = PLACE_SYMBOL_GROUPS.flatMap((group) => group.options);

/** Namnet på ett sparat val, även för äldre värden som delar motiv med ett nyare. */
export function placeSymbolLabel(value: string): string {
  const motif = motifForSavedSymbol(value);
  const option = PLACE_SYMBOL_OPTIONS.find(
    (candidate) => motifForSavedSymbol(candidate.symbol) === motif,
  );
  return motif !== undefined && option ? option.label : value;
}
