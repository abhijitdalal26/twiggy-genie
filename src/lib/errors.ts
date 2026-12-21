/** Errors the API and the MCP tools both translate into a clean response. */

export class AppError extends Error {
  status: number
  code: string
  details?: Record<string, unknown>

  constructor(code: string, message: string, status = 400, details?: Record<string, unknown>) {
    super(message)
    this.code = code
    this.status = status
    this.details = details
  }
}

/**
 * A guardrail refused an action. This is a normal, expected outcome: the agent
 * is told exactly what was refused and why, so it can explain it to the user or
 * ask the question that unblocks it.
 */
export class GuardrailError extends AppError {
  constructor(code: string, message: string, details?: Record<string, unknown>) {
    super(code, message, 409, details)
  }
}

export function isGuardrail(e: unknown): e is GuardrailError {
  return e instanceof GuardrailError
}
