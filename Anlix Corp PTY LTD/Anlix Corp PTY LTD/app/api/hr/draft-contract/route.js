// app/api/hr/draft-contract/route.js
// Drafts or improves an employment contract with Claude. Only people with Employees access can use it.
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const runtime = 'nodejs'
export const maxDuration = 60

const SYSTEM = `You draft employment contracts for a small business in Botswana (Anlix Corp (Pty) Ltd).
You are given a BASE DRAFT and optional NOTES from the employer. Return the complete contract text.
Rules:
- Keep the same layout: "# " for the title, "## " for numbered section headings, "- " for bullet points, **double asterisks** for bold. Number clauses as in the base draft (1.1, 2.1 and so on).
- Keep every name, date, amount, percentage, hour, rate and figure in the base draft exactly as given. Never change a number and never invent a new one. Leave blanks (______) as blanks.
- Follow the employer's NOTES where they ask for added or changed clauses, duties or wording. Write in plain, clear English that a tailor or machine operator can understand.
- If the duties section is only a general sentence, write 5 to 8 specific duties for the position as bullet points.
- Do not invent legal entitlements, notice periods or statutory amounts. Where the law sets them, refer to the Act named in the draft.
- Return only the contract text, with no introduction, no comments and no code fences.`

export async function POST(req) {
  try {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
    if (!token) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 })

    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    })
    const { data: u } = await sb.auth.getUser(token)
    if (!u?.user) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 })
    const { data: access } = await sb.from('hr_access').select('level').eq('user_id', u.user.id).maybeSingle()
    if (!access) return NextResponse.json({ error: 'You do not have access to Employees.' }, { status: 403 })

    const key = process.env.ANTHROPIC_API_KEY
    if (!key) return NextResponse.json({ error: 'The AI key is not set on the server (ANTHROPIC_API_KEY).' }, { status: 500 })

    const { base, notes, employee } = await req.json()
    if (typeof base !== 'string' || base.length < 200 || base.length > 40000) {
      return NextResponse.json({ error: 'The contract text is missing or too long.' }, { status: 400 })
    }

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
        max_tokens: 8000,
        system: SYSTEM,
        messages: [{
          role: 'user',
          content: `Employee: ${employee?.name || ''}${employee?.position ? ' (' + employee.position + ')' : ''}\n\nNOTES FROM THE EMPLOYER:\n${(notes || '').toString().slice(0, 3000) || '(none)'}\n\nBASE DRAFT:\n${base}`,
        }],
      }),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) return NextResponse.json({ error: j?.error?.message || 'The AI could not draft the contract.' }, { status: 502 })
    const text = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim()
    if (!text) return NextResponse.json({ error: 'The AI returned nothing. Try again.' }, { status: 502 })
    return NextResponse.json({ text })
  } catch (e) {
    return NextResponse.json({ error: e.message || 'Something went wrong.' }, { status: 500 })
  }
}
