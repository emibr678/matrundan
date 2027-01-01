import type { PlaceMotif } from "@/lib/matrundan/place-symbol";
import asiatiskt from "@/assets/place-motifs/asiatiskt.svg?no-inline";
import bageri from "@/assets/place-motifs/bageri.svg?no-inline";
import bulle from "@/assets/place-motifs/bulle.svg?no-inline";
import burgare from "@/assets/place-motifs/burgare.svg?no-inline";
import cafe from "@/assets/place-motifs/cafe.svg?no-inline";
import falafel from "@/assets/place-motifs/falafel.svg?no-inline";
import fisk from "@/assets/place-motifs/fisk.svg?no-inline";
import glass from "@/assets/place-motifs/glass.svg?no-inline";
import grekiskt from "@/assets/place-motifs/grekiskt.svg?no-inline";
import gront from "@/assets/place-motifs/gront.svg?no-inline";
import gryta from "@/assets/place-motifs/gryta.svg?no-inline";
import husman from "@/assets/place-motifs/husman.svg?no-inline";
import indiskt from "@/assets/place-motifs/indiskt.svg?no-inline";
import japanskt from "@/assets/place-motifs/japanskt.svg?no-inline";
import kebab from "@/assets/place-motifs/kebab.svg?no-inline";
import kinesiskt from "@/assets/place-motifs/kinesiskt.svg?no-inline";
import koreanskt from "@/assets/place-motifs/koreanskt.svg?no-inline";
import korv from "@/assets/place-motifs/korv.svg?no-inline";
import kott from "@/assets/place-motifs/kott.svg?no-inline";
import mellanostern from "@/assets/place-motifs/mellanostern.svg?no-inline";
import pasta from "@/assets/place-motifs/pasta.svg?no-inline";
import persiskt from "@/assets/place-motifs/persiskt.svg?no-inline";
import pizza from "@/assets/place-motifs/pizza.svg?no-inline";
import pub from "@/assets/place-motifs/pub.svg?no-inline";
import ramen from "@/assets/place-motifs/ramen.svg?no-inline";
import sallad from "@/assets/place-motifs/sallad.svg?no-inline";
import spanskt from "@/assets/place-motifs/spanskt.svg?no-inline";
import sushi from "@/assets/place-motifs/sushi.svg?no-inline";
import taco from "@/assets/place-motifs/taco.svg?no-inline";
import tapas from "@/assets/place-motifs/tapas.svg?no-inline";
import thai from "@/assets/place-motifs/thai.svg?no-inline";
import vietnamesiskt from "@/assets/place-motifs/vietnamesiskt.svg?no-inline";

/** Motivens bilder. De hämtas som egna filer och sparas i webbläsaren, i stället för att ligga i koden. */
export const PLACE_MOTIF_URL: Record<PlaceMotif, string> = {
  asiatiskt,
  bageri,
  bulle,
  burgare,
  cafe,
  falafel,
  fisk,
  glass,
  grekiskt,
  gront,
  gryta,
  husman,
  indiskt,
  japanskt,
  kebab,
  kinesiskt,
  koreanskt,
  korv,
  kott,
  mellanostern,
  pasta,
  persiskt,
  pizza,
  pub,
  ramen,
  sallad,
  spanskt,
  sushi,
  taco,
  tapas,
  thai,
  vietnamesiskt,
};
