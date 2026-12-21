/**
 * The order-status simulator.
 *
 * A real kitchen moves an order through these states; for the demo we move it
 * on a clock. The schedule is one table so the whole behaviour is inspectable
 * and testable, and every transition is written to order_events.
 *
 * PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
 */
export const ORDER_FLOW = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const
export type OrderStatus = (typeof ORDER_FLOW)[number] | 'CANCELLED'

/** Seconds after placed_at at which each status begins. */
export const STATUS_AT_SECONDS: Record<string, number> = {
  PLACED: 0,
  ACCEPTED: 15,
  PREPARING: 45,
  OUT_FOR_DELIVERY: 150,
  DELIVERED: 420,
}

/** Status an order should be in after `elapsedSeconds`. */
export function statusForElapsed(elapsedSeconds: number): (typeof ORDER_FLOW)[number] {
  let current: (typeof ORDER_FLOW)[number] = 'PLACED'
  for (const status of ORDER_FLOW) {
    if (elapsedSeconds >= STATUS_AT_SECONDS[status]) current = status
  }
  return current
}

/** Cancelling is only allowed before the kitchen starts cooking. */
export function canCancel(status: OrderStatus): boolean {
  return status === 'PLACED' || status === 'ACCEPTED'
}

export function flowIndex(status: string): number {
  return (ORDER_FLOW as readonly string[]).indexOf(status)
}
