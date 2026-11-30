import { doubleCsrf } from 'csrf-csrf';
import { env } from '../config/env';

const isProd = env.NODE_ENV === 'production';

const { generateToken, doubleCsrfProtection } = doubleCsrf({
  getSecret: () => env.CSRF_SECRET,
  cookieName: isProd ? '__Host-mediflow.csrf' : 'mediflow.csrf',
  cookieOptions: {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    path: '/',
  },
  size: 64,
  ignoredMethods: ['GET', 'HEAD', 'OPTIONS'],
  getTokenFromRequest: (req) => req.headers['x-csrf-token'] as string,
});

export { generateToken as generateCsrfToken, doubleCsrfProtection };
