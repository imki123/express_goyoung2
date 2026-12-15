import { OAuth2Client } from 'google-auth-library'

const client = new OAuth2Client()

export async function verifyAccountBookGoogleCredential(
  idToken: string,
  audience: string
) {
  const ticket = await client.verifyIdToken({ idToken, audience })
  const payload = ticket.getPayload()

  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    return null
  }

  return { email: payload.email, name: payload.name, picture: payload.picture }
}
