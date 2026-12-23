import { SignJWT, jwtVerify } from 'jose';

// Quotes open in a new tab, which in the store app is a separate browser without the Glosiv
// login. So the link itself proves access, for one hour. Signed with another key than the
// session: such a link can never be used to log in.
const key = () => {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET missing');
  return new TextEncoder().encode(`offerte:${secret}`);
};

export const quoteLink = async (pathname: string) =>
  `/api/offerte/${await new SignJWT({ pathname }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('1h').sign(key())}`;

export async function readQuoteLink(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] });
    return typeof payload.pathname === 'string' ? payload.pathname : null;
  } catch {
    return null;
  }
}
