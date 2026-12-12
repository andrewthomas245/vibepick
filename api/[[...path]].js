/* Vercel serverless entry — one optional catch-all function serves
   every /api/* route by delegating to the backend request handler.

   This file exists ONLY for Vercel's file-based routing; the actual
   API lives in backend/server.js (npm start runs it as a normal,
   always-on server everywhere else — keep that path working). */

import { handleApi } from '../backend/server.js'

export default function handler(req, res) {
  return handleApi(req, res)
}
