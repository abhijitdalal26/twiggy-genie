/** @type {import('next').NextConfig} */
const nextConfig = {
  // PGlite (embedded Postgres, local development only) resolves its wasm files
  // from import.meta.url, which breaks when webpack bundles it. Keeping it
  // external means Node requires it at runtime, as it expects.
  serverExternalPackages: ['@electric-sql/pglite'],
  // The SQL schema and the catalogue JSON are read at runtime, so they must be
  // traced into the serverless bundle instead of being dropped by the bundler.
  outputFileTracingIncludes: {
    '/api/**': ['./db/schema.sql', './data/*.json'],
  },
  async rewrites() {
    // The competition contract requires the MCP endpoint at /mcp.
    // The implementation lives in the /api/mcp route handler.
    return [{ source: '/mcp', destination: '/api/mcp' }]
  },
}

export default nextConfig
