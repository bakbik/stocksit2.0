// The owner's PC authenticates its uploads with UPLOAD_SECRET (see /api/upload).
import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'

/** null when the request carries the secret; otherwise the response to send back. */
export function refuseUnlessOwner(request: Request): NextResponse | null {
  const secret = process.env.UPLOAD_SECRET
  if (!secret) return NextResponse.json({ ok: false, error: 'UPLOAD_SECRET is not set on the server' }, { status: 503 })
  const got = Buffer.from(request.headers.get('authorization') ?? '')
  const want = Buffer.from(`Bearer ${secret}`)
  if (got.length === want.length && timingSafeEqual(got, want)) return null
  return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 })
}
