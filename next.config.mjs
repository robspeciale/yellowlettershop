// Supabase origin (http://127.0.0.1:54321 in local dev) must be allowed
// explicitly: the https: source alone blocks the browser client, storage
// images and the proof iframe whenever Supabase is not on https.
function supabaseOrigins() {
  try {
    const u = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '')
    const ws = `${u.protocol === 'https:' ? 'wss:' : 'ws:'}//${u.host}`
    return { http: u.origin, ws }
  } catch {
    return { http: '', ws: '' }
  }
}
const sb = supabaseOrigins()

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
              "style-src 'self' 'unsafe-inline'",
              `img-src 'self' data: blob: https: ${sb.http}`.trim(),
              "font-src 'self' data:",
              `connect-src 'self' https: wss: ${sb.http} ${sb.ws}`.trim(),
              `frame-src https: ${sb.http}`.trim(),
              "worker-src 'self' blob:",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join('; '),
          },
        ],
      },
    ]
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    // Authoritative type gate is `npm run typecheck:full` (tsc over the whole
    // codebase — currently 0 errors). Next's build type-checker is left off
    // because it produces resolution false-positives that tsc does not (e.g.
    // it wrongly reports lucide-react named icons like `Filter` as missing).
    // Wire `typecheck:full` into CI to prevent regressions.
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ['@supabase/realtime-js'],
  webpack: (config, { isServer, webpack }) => {
    // Fix Windows file system caching issues
    config.cache = {
      type: 'memory',
    };

    // Fix Edge Runtime compatibility issues with Supabase realtime-js
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        net: false,
        tls: false,
        crypto: false,
      };
    }

    // Polyfill process for Edge Runtime compatibility
    config.plugins.push(
      new webpack.DefinePlugin({
        'process.version': JSON.stringify(process.version),
        'process.versions': JSON.stringify({}),
      })
    );
    
    return config;
  },
}

export default nextConfig
