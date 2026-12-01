import fs from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

function loadRootPublicEnv(): Record<string, string> {
  const envPath = path.resolve(process.cwd(), '../../.env');
  const vars: Record<string, string> = {};
  if (!fs.existsSync(envPath)) return vars;
  for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (key.startsWith('NEXT_PUBLIC_')) {
      vars[key] = val;
    }
  }
  return vars;
}

const nextConfig: NextConfig = {
  env: loadRootPublicEnv(),
  async rewrites() {
    const apiTarget = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000';
    return [
      {
        source: '/api/:path*',
        destination: `${apiTarget}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
