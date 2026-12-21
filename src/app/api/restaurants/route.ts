import { errorResponse, json, requireUser } from '../../../lib/http'
import { searchRestaurants } from '../../../services/restaurants'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const user = await requireUser(req)
    const url = new URL(req.url)
    const hits = await searchRestaurants(user, {
      query: url.searchParams.get('query') ?? undefined,
      cuisine: url.searchParams.get('cuisine') ?? undefined,
      city: url.searchParams.get('city') ?? undefined,
      maxPrice: url.searchParams.get('max_price') ? Number(url.searchParams.get('max_price')) : undefined,
      minRating: url.searchParams.get('min_rating') ? Number(url.searchParams.get('min_rating')) : undefined,
      maxEtaMinutes: url.searchParams.get('max_eta') ? Number(url.searchParams.get('max_eta')) : undefined,
      limit: url.searchParams.get('limit') ? Number(url.searchParams.get('limit')) : 12,
    })
    return json({ count: hits.length, restaurants: hits })
  } catch (e) {
    return errorResponse(e)
  }
}
