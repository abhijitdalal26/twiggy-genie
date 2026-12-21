import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // The SQL schema is read at runtime by src/lib/db.ts, so it must be traced into
  // the serverless bundle instead of being dropped by the bundler.
  outputFileTracingIncludes: {
    '/api/**': ['./db/schema.sql'],
  },
  async rewrites() {
    // The competition contract requires the MCP endpoint at /mcp.
    // The implementation lives in the /api/mcp route handler.
    return [{ source: '/mcp', destination: '/api/mcp' }]
  },
}

export default nextConfig
