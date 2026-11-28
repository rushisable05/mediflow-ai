import { doubleCsrf } from 'csrf-csrf';
import { env } from '../config/env';

const isCrossSiteProd =
  env.NODE_ENV === 'production' && env.FRONTEND_URL.startsWith('https://');

const { generateToken, doubleCsrfProtection } = doubleCsrf({
  getSecret: () => env.CSRF_SECRET,
  cookieName: isCrossSiteProd ? '__Host-mediflow.csrf' : 'mediflow.csrf',
  cookieOptions: {
    httpOnly: true,
    sameSite: isCrossSiteProd ? 'none' : 'lax',
    secure: isCrossSiteProd,
    path: '/',
  },
  size: 64,
  ignoredMethods: ['GET', 'HEAD', 'OPTIONS'],
  getTokenFromRequest: (req) => req.headers['x-csrf-token'] as string,
});

export { generateToken as generateCsrfToken, doubleCsrfProtection };
