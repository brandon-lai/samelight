import { SITE } from "@/lib/copy"
import { renderSiteCard } from "@/lib/server/card-image"

export const alt = "Same Light: a dark sphere ringed in blue-hour light, with one warm light landing in it."
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default async function Image() {
  return renderSiteCard(SITE.name, "Type one moment from your life and watch it land beside everyone who has lived it too.")
}
