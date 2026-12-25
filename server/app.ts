import { defineRoom, defineServer, matchMaker, ServerError } from 'colyseus'
import { WebSocketTransport } from '@colyseus/ws-transport'
import express from 'express'
import type { Server } from 'node:http'
import { fileURLToPath } from 'node:url'
import { HeistRoom } from './room.ts'

// Codes are short, so guessing them has to be slow.
const WINDOW = 60_000
const LIMIT = { create: 20, joinById: 60 } as const
export const hits = new Map<string, number[]>()
setInterval(() => {
  const old = Date.now() - WINDOW
  for (const [k, times] of hits) if (times.every((t) => t < old)) hits.delete(k)
}, WINDOW).unref()

function limited(method: keyof typeof LIMIT, ip: string): boolean {
  const now = Date.now()
  const k = `${method} ${ip}`
  const times = (hits.get(k) ?? []).filter((t) => t > now - WINDOW)
  times.push(now)
  hits.set(k, times)
  return times.length > LIMIT[method]
}

const controller = matchMaker.controller
controller.exposedMethods = ['create', 'joinById']
const invoke = controller.invokeMethod.bind(controller)
controller.invokeMethod = async (method: string, room: string, options: any, auth: any) => {
  if ((method === 'create' || method === 'joinById') && limited(method, auth?.ip ?? 'unknown')) throw new ServerError(429, 'Too many tries. Wait a minute.')
  return invoke(method, room, options, auth)
}

/** The address a request really came from. Headers are only believed when a proxy or tunnel on this machine set them. */
export function realIp(remote: string | undefined, forwarded: string | string[] | undefined): string {
  const local = !remote || /^(::1|127\.|::ffff:127\.)/.test(remote)
  const hop = local ? String(forwarded ?? '').split(',').pop()!.trim() : ''
  return hop || remote || 'local'
}

export const server = defineServer({
  rooms: { heist: defineRoom(HeistRoom) },
  greet: false,
  // Snapshots repeat themselves a lot, so packing them roughly halves the traffic. Free hosting is paid for in gigabytes.
  transport: new WebSocketTransport({ perMessageDeflate: { threshold: 200, zlibDeflateOptions: { level: 3, memLevel: 7 } } }),
  express: (app) => {
    app.use(express.static(fileURLToPath(new URL('../dist', import.meta.url)), { maxAge: '1h', setHeaders: (res, path) => { if (path.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache') } }))
  },
})

export async function listen(port: number) {
  await server.listen(port)
  const http = (server.transport as unknown as { server: Server }).server
  http.prependListener('request', (req) => {
    req.headers['x-real-ip'] = realIp(req.socket.remoteAddress, req.headers['x-forwarded-for'])
  })
}
