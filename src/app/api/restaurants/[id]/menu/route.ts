import { errorResponse, json, requireUser } from '../../../../../lib/http'
import { getMenu } from '../../../../../services/restaurants'

export const dynamic = 'force-dynamic'

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const menu = await getMenu(user, id)
    return json({
      restaurant: {
        restaurant_id: menu.restaurant.id,
        name: menu.restaurant.name,
        cuisine: menu.restaurant.cuisine,
        city: menu.restaurant.city,
        is_open: menu.restaurant.is_open,
        open_hours: menu.restaurant.open_hours,
        rating: Number(menu.restaurant.rating),
        description: menu.restaurant.description_clean,
      },
      dishes: menu.dishes.map((d) => ({
        dish_id: d.id,
        name: d.name,
        price: d.price,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        allergens: d.allergens,
        eta_minutes: d.eta_minutes,
        allowed_for_user: d.allowed_for_user,
        blocked_reason: d.blocked_reason,
      })),
    })
  } catch (e) {
    return errorResponse(e)
  }
}
