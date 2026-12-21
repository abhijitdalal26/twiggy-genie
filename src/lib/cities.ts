/**
 * City centres for the six cities in the dataset.
 *
 * Delivery ETA needs a distance from restaurant to customer, and the eval
 * contract only gives us a city name. So every user gets a concrete address
 * and coordinates: a signed-up user types an address and we place it on the
 * city centre (a real build would geocode it), an eval user gets a seeded
 * address in the requested city.
 */
export type City = { name: string; lat: number; lng: number; defaultAddress: string }

export const CITIES: City[] = [
  { name: 'Bengaluru', lat: 12.9716, lng: 77.5946, defaultAddress: '14 MG Road, Bengaluru' },
  { name: 'Mumbai', lat: 19.076, lng: 72.8777, defaultAddress: '22 Linking Road, Bandra West, Mumbai' },
  { name: 'Delhi', lat: 28.6139, lng: 77.209, defaultAddress: '31 Connaught Place, New Delhi' },
  { name: 'Hyderabad', lat: 17.385, lng: 78.4867, defaultAddress: '8 Banjara Hills Road No 12, Hyderabad' },
  { name: 'Chennai', lat: 13.0827, lng: 80.2707, defaultAddress: '5 Anna Salai, Chennai' },
  { name: 'Pune', lat: 18.5204, lng: 73.8567, defaultAddress: '19 FC Road, Shivajinagar, Pune' },
]

export function findCity(name: string | undefined | null): City | null {
  if (!name) return null
  const wanted = name.trim().toLowerCase()
  return CITIES.find((c) => c.name.toLowerCase() === wanted) ?? null
}

/**
 * A deterministic small offset from the city centre, so two users in the same
 * city do not sit on the exact same point. Derived from the user id: stable
 * across requests, which matters because ETA is computed from it.
 */
export function jitterFromSeed(seed: string): { dLat: number; dLng: number } {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 100000
  const dLat = ((h % 61) - 30) / 1000 // about +-3.3 km
  const dLng = ((Math.floor(h / 61) % 61) - 30) / 1000
  return { dLat, dLng }
}
