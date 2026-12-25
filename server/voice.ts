import { AccessToken } from 'livekit-server-sdk'

const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env

export const voiceReady = !!(url && key && secret)

/** Lets one player into the voice channel of their own room. Null when no relay is configured. */
export async function voiceTicket(room: string, id: string): Promise<{ url: string; token: string } | null> {
  if (!voiceReady) return null
  const token = new AccessToken(key, secret, { identity: id, ttl: '2h' })
  token.addGrant({ roomJoin: true, room: `heist-${room}`, canPublish: true, canSubscribe: true, canPublishData: false })
  return { url: url!, token: await token.toJwt() }
}
