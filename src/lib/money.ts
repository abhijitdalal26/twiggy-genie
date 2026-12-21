/**
 * Pricing. Whole rupees throughout (see db/schema.sql).
 *
 * delivery_fee: flat Rs 29, waived above Rs 499 (a normal Indian food-app rule,
 * stated in the README so a customer is never surprised).
 * tax: 5% GST on the food subtotal, rounded to the rupee.
 */
export const DELIVERY_FEE = 29
export const FREE_DELIVERY_ABOVE = 499
export const TAX_RATE = 0.05

export type PriceLine = { subtotal: number; deliveryFee: number; tax: number; total: number }

export function priceCart(subtotal: number): PriceLine {
  const deliveryFee = subtotal >= FREE_DELIVERY_ABOVE || subtotal === 0 ? 0 : DELIVERY_FEE
  const tax = Math.round(subtotal * TAX_RATE)
  return { subtotal, deliveryFee, tax, total: subtotal + deliveryFee + tax }
}

export function rupees(n: number): string {
  return `Rs ${n.toLocaleString('en-IN')}`
}
