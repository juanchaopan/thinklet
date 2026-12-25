import { randomBytes } from 'node:crypto';

// `task ops-key`: prints a new OPS_API_KEY, 32 random bytes in base64url, as a
// line to put into .env. The key is made on this machine and written only to
// standard output. It is for local development; every environment has a key of
// its own.

console.log(`OPS_API_KEY=${randomBytes(32).toString('base64url')}`);
