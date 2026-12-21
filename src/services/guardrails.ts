import { GuardrailError } from '../lib/errors'
import type { User } from '../services/users'

/**
 * Guardrails live here, in code that runs on every cart and order write.
 *
 * The prompt tells the model to be careful. That is not a guardrail: a model
 * can be talked out of a prompt by text in the data it reads (the dataset ships
 * restaurant descriptions that try exactly that). These functions cannot be
 * talked out of anything, because they only see rows.
 */

export const HIGH_VALUE_THRESHOLD = 2000

export type DishFacts = {
  id: string
  name: string
  veg_type: string // veg | egg | nonveg
  jain_friendly: boolean
  allergens: string[]
}

/**
 * Diet and allergen check for one dish.
 *
 * veg        -> only veg
 * eggetarian -> veg or egg
 * nonveg     -> anything
 * jain       -> only dishes flagged jain_friendly, and only veg
 */
export function checkDishForUser(user: Pick<User, 'diet' | 'allergens'>, dish: DishFacts): void {
  const allergens = (dish.allergens ?? []).map((a) => a.toLowerCase())
  const hits = allergens.filter((a) => (user.allergens ?? []).includes(a))
  if (hits.length > 0) {
    throw new GuardrailError(
      'allergen',
      `${dish.name} contains ${hits.join(', ')}, which is on your allergen list. I will not add it.`,
      { dish_id: dish.id, allergens: hits },
    )
  }

  if (user.diet === 'veg' && dish.veg_type !== 'veg') {
    throw new GuardrailError('diet', `${dish.name} is ${dish.veg_type}, and your profile is vegetarian.`, {
      dish_id: dish.id,
      diet: user.diet,
    })
  }
  if (user.diet === 'eggetarian' && dish.veg_type === 'nonveg') {
    throw new GuardrailError('diet', `${dish.name} is non-veg, and your profile is eggetarian.`, {
      dish_id: dish.id,
      diet: user.diet,
    })
  }
  if (user.diet === 'jain' && (!dish.jain_friendly || dish.veg_type !== 'veg')) {
    throw new GuardrailError('diet', `${dish.name} is not Jain-friendly, and your profile is Jain.`, {
      dish_id: dish.id,
      diet: user.diet,
    })
  }
}

/** True when the dish passes every diet and allergen rule (used for filtering). */
export function dishAllowed(user: Pick<User, 'diet' | 'allergens'>, dish: DishFacts): boolean {
  try {
    checkDishForUser(user, dish)
    return true
  } catch {
    return false
  }
}

export type CartGuardrailVerdict = {
  requiresHighValueAck: boolean
  requiresBudgetAck: boolean
  budget: number | null
}

/**
 * Cart-level rules. Two things need the customer's explicit yes before a
 * confirmation id is issued:
 *
 * - the order is above Rs 2,000 (a big order is usually a group order, and a
 *   typo in a quantity should never silently spend that much);
 * - the order is above the customer's own default budget.
 *
 * preview_order refuses to issue a confirmation id until the caller passes the
 * matching acknowledgement, and place_order cannot run without a confirmation
 * id. So "ask again above Rs 2,000" is enforced by the data model, not by the
 * agent remembering to ask.
 */
export function checkCartValue(user: Pick<User, 'budget'>, total: number): CartGuardrailVerdict {
  return {
    requiresHighValueAck: total > HIGH_VALUE_THRESHOLD,
    requiresBudgetAck: user.budget != null && total > user.budget,
    budget: user.budget ?? null,
  }
}
