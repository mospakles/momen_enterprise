export {
  bespoke, bespokeSlug, campaignPhoto, campaignPrice, campaignRange, campaignSizes, findCampaignStyle, offeredColours, readyToWear,
  type CampaignColour, type CampaignStyle,
} from "./campaign-range";

import { bespokeSlug, campaignPhoto, findCampaignStyle, readyToWear, type CampaignStyle } from "./campaign-range";
import type { Product } from "./types";
import { effectivePrice, isMadeToMeasure, sizingModeOf } from "./product-utils";
import { normalise } from "./search";

export function matchesCampaignStyle(style: CampaignStyle, query: string) {
  const terms = normalise(query)
    .replace(/\basooke\b/g, "aso oke")
    .replace(/\b2\b/g, "two")
    .replace(/\btrousers?\b/g, "pants")
    .split(/\s+/).filter(Boolean);
  const searchable = normalise([style.name, style.description, style.collection, ...style.colours.map((colour) => colour.name)].join(" "));
  return terms.every((term) => searchable.includes(term));
}

export function campaignProductSlug(style: CampaignStyle, madeToMeasure = false) {
  return madeToMeasure ? bespokeSlug(style) : style.slug;
}

export function isCampaignProduct(product: Product) {
  const style = findCampaignStyle(product.slug);
  // A catalogue record may still be configured for the previous bespoke offering.
  if (style?.collection === "casuals" && (isMadeToMeasure(product) || sizingModeOf(product) === "made-to-measure")) return false;
  return product.publishStatus === "published" && effectivePrice(product) > 0;
}

export function findCampaignProduct(products: readonly Product[], slug: string) {
  return products.find((product) => product.slug === slug && isCampaignProduct(product));
}

export const casuals = readyToWear.filter((style) => style.collection === "casuals");

export const campaignCollections = [
  { slug: "ready-to-wear", name: "Ready-to-Wear", href: "/shop", image: campaignPhoto("cobalt-trousers-duo-side"), description: "Ankara pants, aso-oke patchwork, jalabia, two-piece sets, vintage shirts, linen tees and fila." },
  { slug: "bespoke", name: "Bespoke", href: "/made-to-measure", image: campaignPhoto("blue-geometric-set-seated"), description: "Agbada, senator, kaftans, isiagu, etibo and wrapper sets, jalabia and two-piece sets made to your measurements." },
] as const;
