import { defineRoom, defineServer, matchMaker, ServerError } from 'colyseus'
import express from 'express'
import { fileURLToPath } from 'node:url'
import { HeistRoom } from './room.ts'

// Codes are short, so guessing them has to be slow.
const WINDOW = 60_000
const LIMIT = { create: 10, joinById: 40 } as const
const hits = new Map<string, number[]>()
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

export const server = defineServer({
  rooms: { heist: defineRoom(HeistRoom) },
  greet: false,
  express: (app) => {
    app.use(express.static(fileURLToPath(new URL('../dist', import.meta.url)), { maxAge: '1h', setHeaders: (res, path) => { if (path.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache') } }))
  },
})
