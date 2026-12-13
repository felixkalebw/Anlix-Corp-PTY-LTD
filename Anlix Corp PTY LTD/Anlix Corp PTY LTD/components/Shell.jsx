'use client'
import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useApp } from './Store'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/AuthProvider'

// A permission can be one name, or a list where having any one of them shows the link.
const NAV = [['/', 'Dashboard'], ['/orders', 'Orders'], ['/new', 'New order'], ['/customers', 'Customers', 'orders.view'], ['/payments', 'Payments'], ['/app/documents', 'Quotations & invoices', 'documents.view'], ['/costing', 'Costing and prices'], ['/variance', 'Metre variance'], ['/overheads', 'Overheads'], ['/employees', 'Employees', ['employees.view', 'staff.manage']], ['/suppliers', 'Tailors and suppliers', 'finance.view'], ['/inventory', 'Inventory', 'inventory.view'], ['/quality', 'Quality checks', 'qc.view'], ['/reports', 'Reports', 'reports.view'], ['/audit', 'Audit log'], ['/data', 'Data and backups'], ['/ai', 'AI assistant'], ['/admin/staff', 'Staff access', 'staff.manage']]

function SignIn() {
  const [email, setEmail] = useState(''), [pass, setPass] = useState(''), [err, setErr] = useState('')
  const go = async (e) => {
    e.preventDefault()
    const { error } = await supabase.auth.signInWithPassword({ email, password: pass })
    if (error) setErr(error.message)
  }
  return (
    <main className="main" style={{ maxWidth: 420, margin: '0 auto' }}>
      <h1>Anlix Corp tracker</h1>
      <form className="card" onSubmit={go}>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label style={{ marginTop: 10 }}>Password<input type="password" value={pass} onChange={(e) => setPass(e.target.value)} required /></label>
        {err && <div className="note w">{err}</div>}
        <p><button className="btn" type="submit">Sign in</button></p>
      </form>
    </main>
  )
}

export default function Shell({ children }) {
  const { cloud, session, sync, ready } = useApp()
  const { can, signOut } = useAuth()
  const path = usePathname()
  const allowed = (perm) => !perm || (Array.isArray(perm) ? perm.some((p) => can(p)) : can(perm))
  const active = (h) => path === h || (h === '/orders' && path.startsWith('/orders/')) || (h === '/employees' && path.startsWith('/employees'))
  if (cloud && !session) return <SignIn />
  return (
    <div className="app">
      <nav className="side" aria-label="Main">
        <div className="brand">Anlix Corp</div>
        {NAV.filter(([, , perm]) => allowed(perm)).map(([h, t]) => (
          <Link key={h} href={h} className={'nv' + (active(h) ? ' on' : '')}>{t}</Link>
        ))}
        <div className="sub" style={{ padding: '12px', color: 'var(--sink)' }}>{sync}</div>
        {cloud && session && <button className="nv" onClick={signOut}>Sign out</button>}
      </nav>
      <main className={'main' + (path === '/' ? ' dashmain' : '')}>{ready && children}</main>
    </div>
  )
}
