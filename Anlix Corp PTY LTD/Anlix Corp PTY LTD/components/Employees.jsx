'use client'
// components/Employees.jsx
// Employees: staff and salaries, bonuses, overtime (normal day and rest day), advances that come off the salary,
// rent and utilities, and a monthly business expenses summary. Only people the super admin has granted access can open it.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import './employees.css'

const money = (n) => 'P ' + (+n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0 }
const sum = (a, fn) => a.reduce((t, x) => t + fn(x), 0)
const thisMonth = () => new Date().toISOString().slice(0, 7)
const today = () => new Date().toISOString().slice(0, 10)
const monthLabel = (p) => new Date(p + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
const dayLabel = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

const DEFAULTS = { days_per_month: 26, normal_mult: 1.5, rest_mult: 2 }
const CATS = ['Rent', 'Electricity', 'Water', 'Internet', 'Phone', 'Other']
const UTILITIES = ['Electricity', 'Water', 'Internet', 'Phone']
const E0 = { id: null, name: '', position: '', monthly_salary: '', hours_per_day: '8' }
const O0 = { employee_id: '', work_date: today(), kind: 'normal', hours: '', note: '' }
const B0 = { employee_id: '', amount: '', note: '' }
const A0 = { employee_id: '', amount: '', note: '' }
const X0 = { category: 'Rent', label: '', amount: '' }
const G0 = { email: '', level: 'hr' }

const Money = ({ children }) => <div className="hr-money"><span>P</span>{children}</div>

export function Employees() {
  const [me, setMe] = useState(undefined) // undefined = checking, null = no access
  const [data, setData] = useState(null)
  const [tab, setTab] = useState('payroll')
  const [period, setPeriod] = useState(thisMonth())
  const [err, setErr] = useState('')
  const [ef, setEf] = useState(E0), [of, setOf] = useState(O0), [bf, setBf] = useState(B0)
  const [af, setAf] = useState(A0), [xf, setXf] = useState(X0), [gf, setGf] = useState(G0)
  const [sf, setSf] = useState(DEFAULTS)

  const load = useCallback(async () => {
    const db = supabase
    const [e, o, b, a, x, s, ac] = await Promise.all([
      db.from('hr_employees').select('*').order('name'),
      db.from('hr_overtime').select('*').order('work_date', { ascending: false }),
      db.from('hr_bonuses').select('*').order('created_at', { ascending: false }),
      db.from('hr_advances').select('*').order('created_at', { ascending: false }),
      db.from('hr_expenses').select('*').order('created_at', { ascending: false }),
      db.from('hr_settings').select('*').eq('id', 1).maybeSingle(),
      db.from('hr_access').select('*').order('created_at'),
    ])
    const bad = [e, o, b, a, x, s, ac].find((r) => r.error)
    if (bad) return setErr(bad.error.message)
    const set = { ...DEFAULTS, ...(s.data || {}) }
    setData({ emps: e.data, ot: o.data, bon: b.data, adv: a.data, exp: x.data, set, access: ac.data || [] })
    setSf({ days_per_month: set.days_per_month, normal_mult: set.normal_mult, rest_mult: set.rest_mult })
  }, [])

  useEffect(() => {
    (async () => {
      if (!supabase) return setMe(null)
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return setMe(null)
      const { data: row } = await supabase.from('hr_access').select('level').eq('user_id', session.user.id).maybeSingle()
      if (!row) return setMe(null)
      setMe({ id: session.user.id, level: row.level })
      load()
    })()
  }, [load])

  const isSuper = me?.level === 'super_admin'
  const run = async (p) => {
    const { error } = await p
    if (error) { setErr(error.message); return false }
    setErr(''); await load(); return true
  }

  // ---- Payroll for the chosen month ----
  const pay = useMemo(() => {
    if (!data) return { rows: [], t: {} }
    const { emps, ot, bon, adv, set } = data
    const rows = emps.filter((e) => e.active !== false).map((e) => {
      const sal = num(e.monthly_salary), hpd = num(e.hours_per_day) || 8
      const daily = sal / num(set.days_per_month || 26), hourly = daily / hpd
      const mine = ot.filter((o) => o.employee_id === e.id && o.work_date.slice(0, 7) === period)
      const hn = sum(mine.filter((o) => o.kind === 'normal'), (o) => num(o.hours))
      const hr = sum(mine.filter((o) => o.kind === 'rest'), (o) => num(o.hours))
      const otN = hn * hourly * num(set.normal_mult), otR = hr * hourly * num(set.rest_mult)
      const bonus = sum(bon.filter((b) => b.employee_id === e.id && b.period === period), (b) => num(b.amount))
      const advOk = sum(adv.filter((a) => a.employee_id === e.id && a.period === period && a.status === 'approved'), (a) => num(a.amount))
      const advWait = sum(adv.filter((a) => a.employee_id === e.id && a.period === period && a.status === 'pending'), (a) => num(a.amount))
      const gross = sal + otN + otR + bonus
      return { e, sal, daily, hourly, hn, hr, otN, otR, bonus, advOk, advWait, gross, net: gross - advOk }
    })
    const t = {
      sal: sum(rows, (r) => r.sal), otN: sum(rows, (r) => r.otN), otR: sum(rows, (r) => r.otR), bonus: sum(rows, (r) => r.bonus),
      gross: sum(rows, (r) => r.gross), adv: sum(rows, (r) => r.advOk), net: sum(rows, (r) => r.net),
    }
    return { rows, t }
  }, [data, period])

  const exp = useMemo(() => {
    if (!data) return null
    const mine = data.exp.filter((x) => x.period === period)
    const rent = sum(mine.filter((x) => x.category === 'Rent'), (x) => num(x.amount))
    const util = sum(mine.filter((x) => UTILITIES.includes(x.category)), (x) => num(x.amount))
    const other = sum(mine.filter((x) => x.category !== 'Rent' && !UTILITIES.includes(x.category)), (x) => num(x.amount))
    const total = pay.t.gross + rent + util + other
    return { mine, rent, util, other, total }
  }, [data, period, pay])

  if (me === undefined) return <div className="hr-wrap"><p className="sub">Checking your access…</p></div>
  if (me === null) return (
    <div className="hr-wrap">
      <div className="hr-card"><h2>Employees</h2>
        <div className="hr-note w" role="alert">You do not have access to this page. Ask the super admin to grant you access.</div>
      </div>
    </div>
  )
  if (!data) return <div className="hr-wrap">{err ? <div className="hr-note w">{err}</div> : <p className="sub">Loading…</p>}</div>

  const { emps, ot, bon, adv, set, access } = data
  const nm = (id) => emps.find((e) => e.id === id)?.name || 'Removed employee'
  const eById = (id) => emps.find((e) => e.id === id)
  const hourlyOf = (id) => { const e = eById(id); return e ? num(e.monthly_salary) / num(set.days_per_month || 26) / (num(e.hours_per_day) || 8) : 0 }
  const active = emps.filter((e) => e.active !== false)
  const pOt = ot.filter((o) => o.work_date.slice(0, 7) === period)
  const pBon = bon.filter((b) => b.period === period)
  const pAdv = adv.filter((a) => a.period === period)

  // ---- Actions ----
  const saveEmp = async () => {
    if (ef.name.trim().length < 2) return setErr('Enter the employee name.')
    if (!(num(ef.monthly_salary) > 0)) return setErr('Enter the monthly salary.')
    const row = { name: ef.name.trim(), position: ef.position.trim(), monthly_salary: num(ef.monthly_salary), hours_per_day: num(ef.hours_per_day) || 8 }
    const ok = await run(ef.id ? supabase.from('hr_employees').update(row).eq('id', ef.id) : supabase.from('hr_employees').insert(row))
    if (ok) setEf(E0)
  }
  const toggleActive = (e) => run(supabase.from('hr_employees').update({ active: e.active === false }).eq('id', e.id))
  const removeEmp = (e) => {
    if (window.confirm(`Delete ${e.name} and all of their overtime, bonuses and advances? Use Deactivate to keep the history.`)) run(supabase.from('hr_employees').delete().eq('id', e.id))
  }

  const addOt = async () => {
    if (!of.employee_id) return setErr('Choose the employee.')
    if (!(num(of.hours) > 0 && num(of.hours) <= 24)) return setErr('Enter the hours worked (between 0 and 24).')
    if (!of.work_date) return setErr('Choose the date.')
    const ok = await run(supabase.from('hr_overtime').insert({ employee_id: of.employee_id, work_date: of.work_date, kind: of.kind, hours: num(of.hours), note: of.note.trim() }))
    if (ok) setOf({ ...O0, employee_id: of.employee_id, work_date: of.work_date, kind: of.kind })
  }
  const addBonus = async () => {
    if (!bf.employee_id) return setErr('Choose the employee.')
    if (!(num(bf.amount) > 0)) return setErr('Enter the bonus amount.')
    const ok = await run(supabase.from('hr_bonuses').insert({ employee_id: bf.employee_id, period, amount: num(bf.amount), note: bf.note.trim() }))
    if (ok) setBf(B0)
  }
  const addAdvance = async () => {
    if (!af.employee_id) return setErr('Choose the employee.')
    if (!(num(af.amount) > 0)) return setErr('Enter the advance amount.')
    const row = pay.rows.find((r) => r.e.id === af.employee_id)
    const already = row ? row.advOk + row.advWait : 0
    if (row && num(af.amount) + already > row.sal) return setErr(`Advances for ${monthLabel(period)} would go above ${row.e.name}'s basic salary of ${money(row.sal)}.`)
    const ok = await run(supabase.from('hr_advances').insert({ employee_id: af.employee_id, period, amount: num(af.amount), note: af.note.trim(), status: 'pending' }))
    if (ok) setAf(A0)
  }
  const decide = (a, status) => run(supabase.from('hr_advances').update({ status, decided_by: me.id }).eq('id', a.id))
  const addExp = async () => {
    if (!(num(xf.amount) > 0)) return setErr('Enter the amount.')
    const ok = await run(supabase.from('hr_expenses').insert({ period, category: xf.category, label: xf.label.trim(), amount: num(xf.amount) }))
    if (ok) setXf({ ...X0, category: xf.category })
  }
  const del = (table, id) => run(supabase.from(table).delete().eq('id', id))
  const saveSettings = async () => {
    if (!(num(sf.days_per_month) > 0) || !(num(sf.normal_mult) > 0) || !(num(sf.rest_mult) > 0)) return setErr('Enter valid numbers for every setting.')
    await run(supabase.from('hr_settings').upsert({ id: 1, days_per_month: num(sf.days_per_month), normal_mult: num(sf.normal_mult), rest_mult: num(sf.rest_mult) }))
  }
  const grant = async () => {
    if (!gf.email.trim()) return setErr('Enter the email of the person.')
    const ok = await run(supabase.rpc('hr_grant', { p_email: gf.email, p_level: gf.level }))
    if (ok) setGf(G0)
  }
  const revoke = (a) => { if (window.confirm(`Remove access for ${a.email}?`)) del('hr_access', a.user_id) }

  const tabs = [['payroll', 'Payroll'], ['overtime', 'Overtime'], ['bonuses', 'Bonuses'], ['advances', 'Advances'], ['expenses', 'Rent and utilities'], ['staff', 'Staff']]
  if (isSuper) tabs.push(['access', 'Access'])
  const empSelect = (v, on) => (
    <select value={v} onChange={on} aria-label="Employee"><option value="">Choose employee…</option>{active.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
  )

  return (
    <div className="hr-wrap">
      <div className="hr-top">
        <div><h1>Employees</h1><div className="sub">Salaries, overtime, bonuses, advances and business expenses.</div></div>
        <label className="hr-period">Month<input type="month" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} /></label>
      </div>

      <div className="hr-seg" role="tablist" aria-label="Employees sections">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setErr('') }}>{l}</button>)}
      </div>
      {err && <div className="hr-note w" role="alert">{err}</div>}

      {/* ================= PAYROLL ================= */}
      {tab === 'payroll' && (
        <>
          <section className="hr-card">
            <h2>Payroll for {monthLabel(period)}</h2>
            {pay.rows.length ? (
              <div className="hr-tw"><table>
                <thead><tr><th>Employee</th><th className="r">Basic salary</th><th className="r">Overtime (normal)</th><th className="r">Rest day</th><th className="r">Bonus</th><th className="r">Gross</th><th className="r">Advance</th><th className="r">Remaining salary</th></tr></thead>
                <tbody>
                  {pay.rows.map((r) => (
                    <tr key={r.e.id}>
                      <td><b>{r.e.name}</b><div className="sub">{r.e.position || '–'} · daily {money(r.daily)}</div></td>
                      <td className="r">{money(r.sal)}</td>
                      <td className="r">{money(r.otN)}<div className="sub">{r.hn} h</div></td>
                      <td className="r">{money(r.otR)}<div className="sub">{r.hr} h</div></td>
                      <td className="r">{money(r.bonus)}</td>
                      <td className="r">{money(r.gross)}</td>
                      <td className="r">{r.advOk > 0 ? '−' + money(r.advOk) : money(0)}{r.advWait > 0 && <div className="sub">{money(r.advWait)} pending</div>}</td>
                      <td className="r"><b>{money(r.net)}</b></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td><b>Total</b></td><td className="r">{money(pay.t.sal)}</td><td className="r">{money(pay.t.otN)}</td><td className="r">{money(pay.t.otR)}</td><td className="r">{money(pay.t.bonus)}</td><td className="r">{money(pay.t.gross)}</td><td className="r">−{money(pay.t.adv)}</td><td className="r"><b>{money(pay.t.net)}</b></td></tr></tfoot>
              </table></div>
            ) : <p className="sub">No active employees yet. Add them in the Staff tab.</p>}
            <p className="sub">Remaining salary is basic salary plus overtime and bonus, less approved advances for the month. Only approved advances are deducted. Tax (PAYE) and other statutory deductions are not calculated here.</p>
          </section>

          <section className="hr-card">
            <h2>Business expenses for {monthLabel(period)}</h2>
            <div className="hr-tot"><span>Staff cost (gross pay)</span><span>{money(pay.t.gross)}</span></div>
            <div className="hr-tot"><span>Rent</span><span>{money(exp.rent)}</span></div>
            <div className="hr-tot"><span>Utilities (electricity, water, internet, phone)</span><span>{money(exp.util)}</span></div>
            <div className="hr-tot"><span>Other expenses</span><span>{money(exp.other)}</span></div>
            <div className="hr-tot big"><span>Total business expenses</span><span>{money(exp.total)}</span></div>
            <div className="hr-tot"><span>Cash still to pay staff after advances</span><span>{money(pay.t.net)}</span></div>
            <p className="sub">Advances are part of staff cost because the money has already left the business. Add rent and utilities in the Rent and utilities tab.</p>
          </section>
        </>
      )}

      {/* ================= OVERTIME ================= */}
      {tab === 'overtime' && (
        <>
          <section className="hr-card">
            <h2>Log overtime</h2>
            <div className="hr-fm">
              <label>Employee{empSelect(of.employee_id, (e) => setOf({ ...of, employee_id: e.target.value }))}</label>
              <label>Date<input type="date" value={of.work_date} onChange={(e) => setOf({ ...of, work_date: e.target.value })} /></label>
              <label>Type
                <select value={of.kind} onChange={(e) => setOf({ ...of, kind: e.target.value })}>
                  <option value="normal">Normal day overtime ({set.normal_mult}x)</option>
                  <option value="rest">Rest day ({set.rest_mult}x)</option>
                </select>
              </label>
              <label>Hours worked<input type="number" step="any" min="0" value={of.hours} onChange={(e) => setOf({ ...of, hours: e.target.value })} placeholder="e.g. 3" /></label>
              <label>Note (optional)<input value={of.note} onChange={(e) => setOf({ ...of, note: e.target.value })} placeholder="e.g. Rush order" /></label>
              <button className="hr-btn" onClick={addOt}>Add overtime</button>
            </div>
            {of.employee_id && num(of.hours) > 0 && (
              <p className="sub">This entry pays {money(num(of.hours) * hourlyOf(of.employee_id) * num(of.kind === 'rest' ? set.rest_mult : set.normal_mult))} ({of.hours} h × {money(hourlyOf(of.employee_id))} per hour × {of.kind === 'rest' ? set.rest_mult : set.normal_mult}).</p>
            )}
            <p className="sub">On a normal day, enter only the hours worked beyond the normal working hours. On a rest day, enter every hour worked. The hourly rate is the daily rate divided by the employee's normal hours per day.</p>
          </section>
          <section className="hr-card">
            <h2>Overtime in {monthLabel(period)}</h2>
            {pOt.length ? (
              <div className="hr-tw"><table>
                <thead><tr><th>Date</th><th>Employee</th><th>Type</th><th className="r">Hours</th><th className="r">Pay</th><th>Note</th><th /></tr></thead>
                <tbody>{pOt.map((o) => (
                  <tr key={o.id}><td>{dayLabel(o.work_date)}</td><td>{nm(o.employee_id)}</td><td>{o.kind === 'rest' ? `Rest day, ${set.rest_mult}x` : `Normal day, ${set.normal_mult}x`}</td>
                    <td className="r">{num(o.hours)}</td><td className="r">{money(num(o.hours) * hourlyOf(o.employee_id) * num(o.kind === 'rest' ? set.rest_mult : set.normal_mult))}</td><td>{o.note || ''}</td>
                    <td className="r"><button className="hr-x" onClick={() => del('hr_overtime', o.id)} aria-label="Remove overtime entry">×</button></td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="sub">No overtime logged for this month.</p>}
          </section>
        </>
      )}

      {/* ================= BONUSES ================= */}
      {tab === 'bonuses' && (
        <>
          <section className="hr-card">
            <h2>Add a bonus for {monthLabel(period)}</h2>
            <div className="hr-fm">
              <label>Employee{empSelect(bf.employee_id, (e) => setBf({ ...bf, employee_id: e.target.value }))}</label>
              <label>Amount<Money><input type="number" step="any" min="0" value={bf.amount} onChange={(e) => setBf({ ...bf, amount: e.target.value })} placeholder="0.00" /></Money></label>
              <label>Reason (optional)<input value={bf.note} onChange={(e) => setBf({ ...bf, note: e.target.value })} placeholder="e.g. Target met" /></label>
              <button className="hr-btn" onClick={addBonus}>Add bonus</button>
            </div>
          </section>
          <section className="hr-card">
            <h2>Bonuses in {monthLabel(period)}</h2>
            {pBon.length ? (
              <div className="hr-tw"><table>
                <thead><tr><th>Employee</th><th>Reason</th><th className="r">Amount</th><th /></tr></thead>
                <tbody>{pBon.map((b) => (
                  <tr key={b.id}><td>{nm(b.employee_id)}</td><td>{b.note || '–'}</td><td className="r">{money(b.amount)}</td>
                    <td className="r"><button className="hr-x" onClick={() => del('hr_bonuses', b.id)} aria-label="Remove bonus">×</button></td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="sub">No bonuses for this month.</p>}
          </section>
        </>
      )}

      {/* ================= ADVANCES ================= */}
      {tab === 'advances' && (
        <>
          <section className="hr-card">
            <h2>Request an advance, to be deducted in {monthLabel(period)}</h2>
            <div className="hr-fm">
              <label>Employee{empSelect(af.employee_id, (e) => setAf({ ...af, employee_id: e.target.value }))}</label>
              <label>Amount<Money><input type="number" step="any" min="0" value={af.amount} onChange={(e) => setAf({ ...af, amount: e.target.value })} placeholder="0.00" /></Money></label>
              <label>Reason (optional)<input value={af.note} onChange={(e) => setAf({ ...af, note: e.target.value })} /></label>
              <button className="hr-btn" onClick={addAdvance}>Submit request</button>
            </div>
            <p className="sub">An advance is only subtracted from the salary once the super admin approves it. The total advances for a month cannot go above the employee's basic salary.</p>
          </section>
          <section className="hr-card">
            <h2>Advances for {monthLabel(period)}</h2>
            {pAdv.length ? (
              <div className="hr-tw"><table>
                <thead><tr><th>Employee</th><th>Reason</th><th className="r">Amount</th><th>Status</th><th /></tr></thead>
                <tbody>{pAdv.map((a) => (
                  <tr key={a.id}><td>{nm(a.employee_id)}</td><td>{a.note || '–'}</td><td className="r">{money(a.amount)}</td>
                    <td><span className={'hr-badge ' + a.status}>{a.status === 'approved' ? 'Approved' : a.status === 'declined' ? 'Declined' : 'Waiting for approval'}</span></td>
                    <td className="r">
                      {isSuper && a.status === 'pending' && <>
                        <button className="hr-btn sm" onClick={() => decide(a, 'approved')}>Approve</button>{' '}
                        <button className="hr-btn sm o" onClick={() => decide(a, 'declined')}>Decline</button>{' '}
                      </>}
                      {isSuper && a.status !== 'pending' && <button className="hr-btn sm o" onClick={() => decide(a, 'pending')}>Reopen</button>}{' '}
                      {(a.status === 'pending' || isSuper) && <button className="hr-x" onClick={() => del('hr_advances', a.id)} aria-label="Remove advance">×</button>}
                    </td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="sub">No advances for this month.</p>}
            {pay.rows.some((r) => r.advOk > 0) && <>
              <h2 style={{ marginTop: 18 }}>Salary after advances</h2>
              {pay.rows.filter((r) => r.advOk > 0).map((r) => (
                <div className="hr-tot" key={r.e.id}><span>{r.e.name}: {money(r.gross)} gross − {money(r.advOk)} advance</span><span><b>{money(r.net)}</b></span></div>
              ))}
            </>}
          </section>
        </>
      )}

      {/* ================= RENT AND UTILITIES ================= */}
      {tab === 'expenses' && (
        <>
          <section className="hr-card">
            <h2>Add rent or a utility bill for {monthLabel(period)}</h2>
            <div className="hr-fm">
              <label>Category<select value={xf.category} onChange={(e) => setXf({ ...xf, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label>Details (optional)<input value={xf.label} onChange={(e) => setXf({ ...xf, label: e.target.value })} placeholder="e.g. BPC prepaid, Workshop rent" /></label>
              <label>Amount<Money><input type="number" step="any" min="0" value={xf.amount} onChange={(e) => setXf({ ...xf, amount: e.target.value })} placeholder="0.00" /></Money></label>
              <button className="hr-btn" onClick={addExp}>Add expense</button>
            </div>
          </section>
          <section className="hr-card">
            <h2>Expenses in {monthLabel(period)}</h2>
            {exp.mine.length ? (
              <div className="hr-tw"><table>
                <thead><tr><th>Category</th><th>Details</th><th className="r">Amount</th><th /></tr></thead>
                <tbody>{exp.mine.map((x) => (
                  <tr key={x.id}><td>{x.category}</td><td>{x.label || '–'}</td><td className="r">{money(x.amount)}</td>
                    <td className="r"><button className="hr-x" onClick={() => del('hr_expenses', x.id)} aria-label="Remove expense">×</button></td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="sub">Nothing added for this month.</p>}
            <div className="hr-tot"><span>Rent</span><span>{money(exp.rent)}</span></div>
            <div className="hr-tot"><span>Utilities</span><span>{money(exp.util)}</span></div>
            <div className="hr-tot"><span>Other</span><span>{money(exp.other)}</span></div>
            <div className="hr-tot"><span>Staff cost (gross pay)</span><span>{money(pay.t.gross)}</span></div>
            <div className="hr-tot big"><span>Total business expenses</span><span>{money(exp.total)}</span></div>
          </section>
        </>
      )}

      {/* ================= STAFF ================= */}
      {tab === 'staff' && (
        <>
          <section className="hr-card">
            <h2>{ef.id ? 'Edit employee' : 'Add an employee'}</h2>
            <div className="hr-fm">
              <label>Full name<input value={ef.name} onChange={(e) => setEf({ ...ef, name: e.target.value })} /></label>
              <label>Position<input value={ef.position} onChange={(e) => setEf({ ...ef, position: e.target.value })} placeholder="e.g. Tailor" /></label>
              <label>Monthly salary<Money><input type="number" step="any" min="0" value={ef.monthly_salary} onChange={(e) => setEf({ ...ef, monthly_salary: e.target.value })} /></Money></label>
              <label>Normal hours per day<input type="number" step="any" min="1" max="24" value={ef.hours_per_day} onChange={(e) => setEf({ ...ef, hours_per_day: e.target.value })} /></label>
              <button className="hr-btn" onClick={saveEmp}>{ef.id ? 'Save changes' : 'Add employee'}</button>
              {ef.id && <button className="hr-btn o" onClick={() => setEf(E0)}>Cancel</button>}
            </div>
            {num(ef.monthly_salary) > 0 && (
              <p className="sub">Daily rate {money(num(ef.monthly_salary) / num(set.days_per_month))} · hourly rate {money(num(ef.monthly_salary) / num(set.days_per_month) / (num(ef.hours_per_day) || 8))}</p>
            )}
          </section>
          <section className="hr-card">
            <h2>Staff</h2>
            {emps.length ? (
              <div className="hr-tw"><table>
                <thead><tr><th>Name</th><th>Position</th><th className="r">Monthly salary</th><th className="r">Daily rate</th><th className="r">Hourly rate</th><th /></tr></thead>
                <tbody>{emps.map((e) => (
                  <tr key={e.id} className={e.active === false ? 'off' : ''}>
                    <td><b>{e.name}</b>{e.active === false && <div className="sub">Inactive</div>}</td><td>{e.position || '–'}</td>
                    <td className="r">{money(e.monthly_salary)}</td><td className="r">{money(num(e.monthly_salary) / num(set.days_per_month))}</td><td className="r">{money(hourlyOf(e.id))}</td>
                    <td className="r">
                      <button className="hr-btn sm o" onClick={() => { setEf({ id: e.id, name: e.name, position: e.position || '', monthly_salary: String(e.monthly_salary), hours_per_day: String(e.hours_per_day) }); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Edit</button>{' '}
                      <button className="hr-btn sm o" onClick={() => toggleActive(e)}>{e.active === false ? 'Reactivate' : 'Deactivate'}</button>{' '}
                      {isSuper && <button className="hr-x" onClick={() => removeEmp(e)} aria-label={'Delete ' + e.name}>×</button>}
                    </td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="sub">No employees yet.</p>}
          </section>
          <section className="hr-card">
            <h2>Pay rules</h2>
            <div className="hr-fm">
              <label>Working days per month (daily rate = salary ÷ this)<input type="number" step="any" min="1" value={sf.days_per_month} disabled={!isSuper} onChange={(e) => setSf({ ...sf, days_per_month: e.target.value })} /></label>
              <label>Normal day overtime multiplier<input type="number" step="any" min="1" value={sf.normal_mult} disabled={!isSuper} onChange={(e) => setSf({ ...sf, normal_mult: e.target.value })} /></label>
              <label>Rest day multiplier<input type="number" step="any" min="1" value={sf.rest_mult} disabled={!isSuper} onChange={(e) => setSf({ ...sf, rest_mult: e.target.value })} /></label>
              {isSuper && <button className="hr-btn" onClick={saveSettings}>Save pay rules</button>}
            </div>
            <p className="sub">{isSuper ? 'Only a super admin can change these.' : 'Only the super admin can change these.'} Check the multipliers and the working days against the Botswana Employment Act or your contracts before you pay out.</p>
          </section>
        </>
      )}

      {/* ================= ACCESS (super admin only) ================= */}
      {tab === 'access' && isSuper && (
        <>
          <section className="hr-card">
            <h2>Give someone access</h2>
            <div className="hr-fm">
              <label>Their login email<input type="email" value={gf.email} onChange={(e) => setGf({ ...gf, email: e.target.value })} placeholder="name@example.com" /></label>
              <label>Access level
                <select value={gf.level} onChange={(e) => setGf({ ...gf, level: e.target.value })}>
                  <option value="hr">Employees access (can view, log overtime, request advances)</option>
                  <option value="super_admin">Super admin (can also approve advances and manage access)</option>
                </select>
              </label>
              <button className="hr-btn" onClick={grant}>Grant access</button>
            </div>
            <p className="sub">The person must already have a login for the system.</p>
          </section>
          <section className="hr-card">
            <h2>People with access</h2>
            <div className="hr-tw"><table>
              <thead><tr><th>Email</th><th>Level</th><th /></tr></thead>
              <tbody>{access.map((a) => (
                <tr key={a.user_id}><td>{a.email}{a.user_id === me.id && <span className="sub"> (you)</span>}</td>
                  <td>{a.level === 'super_admin' ? 'Super admin' : 'Employees access'}</td>
                  <td className="r">{a.user_id !== me.id && <button className="hr-x" onClick={() => revoke(a)} aria-label={'Remove access for ' + a.email}>×</button>}</td></tr>
              ))}</tbody>
            </table></div>
          </section>
        </>
      )}
    </div>
  )
}
