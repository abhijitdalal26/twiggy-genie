/** Distance and delivery-time maths. Kept separate so it is easy to unit test. */

const EARTH_RADIUS_KM = 6371
const AVG_CITY_SPEED_KPH = 18 // dense Indian city traffic, door to door

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180
}

/** Great-circle distance in kilometres. */
export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dLat = toRadians(bLat - aLat)
  const dLng = toRadians(bLng - aLng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(aLat)) * Math.cos(toRadians(bLat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h))
}

/** Travel minutes at a fixed average speed, rounded up: never promise early. */
export function travelMinutes(fromLat: number, fromLng: number, toLat: number, toLng: number): number {
  const km = haversineKm(fromLat, fromLng, toLat, toLng)
  return Math.max(1, Math.ceil((km / AVG_CITY_SPEED_KPH) * 60))
}

/**
 * The contract: ETA = prep time + distance-based travel.
 * prepMinutes is the slowest dish in the order (kitchens cook in parallel).
 */
export function etaMinutes(prepMinutes: number, travel: number): number {
  return Math.max(prepMinutes, 1) + Math.max(travel, 1)
}
