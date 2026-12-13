'use client'
// components/Contracts.jsx
// Contracts for employees: draft one in the system (with optional AI help) or upload a signed one.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { buildContract, contractToHtml, defaultTerms, figures, fmt, printContract } from '@/lib/contract'

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0 }
const dt = (s) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const Money = ({ children }) => <div className="hr-money"><span>P</span>{children}</div>

export function Contracts({ emps, contracts, set, empId, setEmpId, onChanged, setErr, notice }) {
  const [mode, setMode] = useState('draft')
  const [terms, setTerms] = useState(null)
  const [text, setText] = useState('')
  const [dirty, setDirty] = useState(false)
  const [editId, setEditId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [view, setView] = useState('edit')
  const [saved, setSaved] = useState('')
  const [up, setUp] = useState({ file: null, title: '', status: 'signed' })
  const [fileKey, setFileKey] = useState(0)

  const emp = emps.find((e) => e.id === empId)
  const mine = contracts.filter((c) => c.employee_id === empId)
  const f = terms ? figures(terms) : null

  const fresh = (e) => {
    const t = defaultTerms(e, set)
    setTerms(t); setText(buildContract(e, t)); setDirty(false); setEditId(null); setSaved(''); setView('edit')
  }
  useEffect(() => { if (emp) fresh(emp); else setTerms(null) }, [empId]) // eslint-disable-line react-hooks/exhaustive-deps

  const upd = (k, v) => {
    const n = { ...terms, [k]: v }
    setTerms(n)
    if (!dirty) setText(buildContract(emp, n))
  }
  const rebuild = () => {
    if (dirty && !window.confirm('Rebuild the contract from the details above? Your typed changes to the text will be replaced.')) return
    setText(buildContract(emp, terms)); setDirty(false)
  }
  const edit = (c) => {
    setMode('draft'); setTerms({ ...defaultTerms(emp, set), ...(c.terms || {}) }); setText(c.body || ''); setDirty(true); setEditId(c.id); setSaved(''); setView('edit')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const saveDraft = async () => {
    if (!(num(terms.salary) > 0)) return setErr('Enter the salary for this contract.')
    setBusy(true); setErr('')
    const row = { employee_id: emp.id, source: 'drafted', title: `Contract of Employment – ${emp.name}`, body: text, terms, updated_at: new Date().toISOString() }
    const res = editId
      ? await supabase.from('hr_contracts').update(row).eq('id', editId).select('id').single()
      : await supabase.from('hr_contracts').insert({ ...row, status: 'draft' }).select('id').single()
    if (res.error) { setBusy(false); return setErr(res.error.message) }
    if (terms.useForPayroll) {
      const r = await supabase.from('hr_employees').update({
        monthly_salary: num(terms.salary), position: terms.position || emp.position, monthly_hours: f.month > 0 ? +f.month.toFixed(4) : null,
      }).eq('id', emp.id)
      if (r.error) setErr(r.error.message)
    }
    setEditId(res.data.id); setBusy(false)
    setSaved(terms.useForPayroll ? 'Contract saved. Payroll now uses this salary and these hours.' : 'Contract saved.')
    await onChanged()
  }

  const draftAi = async () => {
    setAiBusy(true); setErr('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('Please sign in again.')
      const res = await fetch('/api/hr/draft-contract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ base: text, notes: terms.aiNotes, employee: { name: emp.name, position: terms.position || emp.position } }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || 'The AI could not draft the contract.')
      setText(j.text); setDirty(true); setView('edit')
      setSaved('The AI has drafted the text below. Read it through before you save or print.')
    } catch (e) { setErr(e.message) }
    setAiBusy(false)
  }

  const upload = async () => {
    if (!up.file) return setErr('Choose the contract file first.')
    if (up.file.size > 10 * 1024 * 1024) return setErr('The file is too big. The limit is 10 MB.')
    setBusy(true); setErr('')
    const path = `${emp.id}/${Date.now()}-${up.file.name.replace(/[^\w.\-]+/g, '_')}`
    const u = await supabase.storage.from('hr-contracts').upload(path, up.file, { contentType: up.file.type || undefined })
    if (u.error) { setBusy(false); return setErr(u.error.message) }
    const { error } = await supabase.from('hr_contracts').insert({
      employee_id: emp.id, source: 'uploaded', title: up.title.trim() || `Contract of Employment – ${emp.name}`,
      file_path: path, file_name: up.file.name, status: up.status,
    })
    if (error) { await supabase.storage.from('hr-contracts').remove([path]); setBusy(false); return setErr(error.message) }
    setBusy(false); setUp({ file: null, title: '', status: 'signed' }); setFileKey((k) => k + 1)
    setSaved('Contract uploaded.'); await onChanged()
  }

  const openFile = async (c) => {
    const { data, error } = await supabase.storage.from('hr-contracts').createSignedUrl(c.file_path, 120)
    if (error) return setErr(error.message)
    window.open(data.signedUrl, '_blank')
  }
  const setStatus = async (c, status) => {
    const { error } = await supabase.from('hr_contracts').update({ status, updated_at: new Date().toISOString() }).eq('id', c.id)
    if (error) return setErr(error.message)
    await onChanged()
  }
  const remove = async (c) => {
    if (!window.confirm('Delete this contract?')) return
    if (c.file_path) await supabase.storage.from('hr-contracts').remove([c.file_path])
    const { error } = await supabase.from('hr_contracts').delete().eq('id', c.id)
    if (error) return setErr(error.message)
    if (editId === c.id) setEditId(null)
    await onChanged()
  }

  const print = () => { if (!printContract(text, `Contract of Employment – ${emp.name}`)) setErr('Your browser blocked the print window. Allow pop-ups for this site and try again.') }

  return (
    <>
      <section className="hr-card">
        <h2>Employee contracts</h2>
        <div className="hr-fm">
          <label>Employee
            <select value={empId || ''} onChange={(e) => setEmpId(e.target.value)} aria-label="Employee">
              <option value="">Choose employee…</option>
              {emps.map((e) => <option key={e.id} value={e.id}>{e.name}{e.active === false ? ' (inactive)' : ''}</option>)}
            </select>
          </label>
        </div>
        {notice && <div className="hr-note">{notice}</div>}
        {!emp && <p className="sub">Choose an employee to create or upload their contract.</p>}
      </section>

      {emp && (
        <section className="hr-card">
          <div className="hr-seg" role="tablist" aria-label="How to add the contract">
            <button role="tab" aria-selected={mode === 'draft'} className={mode === 'draft' ? 'on' : ''} onClick={() => setMode('draft')}>Draft in the system</button>
            <button role="tab" aria-selected={mode === 'upload'} className={mode === 'upload' ? 'on' : ''} onClick={() => setMode('upload')}>Upload a contract</button>
          </div>

          {mode === 'upload' && (
            <>
              <div className="hr-fm">
                <label>Contract file (PDF, Word or photo, up to 10 MB)
                  <input key={fileKey} type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" onChange={(e) => setUp({ ...up, file: e.target.files?.[0] || null })} />
                </label>
                <label>Title (optional)<input value={up.title} onChange={(e) => setUp({ ...up, title: e.target.value })} placeholder={`Contract of Employment – ${emp.name}`} /></label>
                <label>Status
                  <select value={up.status} onChange={(e) => setUp({ ...up, status: e.target.value })}>
                    <option value="signed">Signed by both parties</option>
                    <option value="draft">Draft, not signed yet</option>
                  </select>
                </label>
                <button className="hr-btn" onClick={upload} disabled={busy}>{busy ? 'Uploading…' : 'Upload contract'}</button>
              </div>
              <p className="sub">Uploaded files are stored privately. Only people with Employees access can open them.</p>
            </>
          )}

          {mode === 'draft' && terms && (
            <>
              <h3 className="hr-h3">Employee</h3>
              <div className="hr-fm">
                <label>Omang number<input value={terms.omang} onChange={(e) => upd('omang', e.target.value)} placeholder="Leave blank to fill in by hand" /></label>
                <label>Home area or address<input value={terms.address} onChange={(e) => upd('address', e.target.value)} placeholder="e.g. Zola, Gaborone" /></label>
                <label>Position<input value={terms.position} onChange={(e) => upd('position', e.target.value)} /></label>
                <label>Start date<input type="date" value={terms.startDate} onChange={(e) => upd('startDate', e.target.value)} /></label>
                <label>Reports to<input value={terms.reportsTo} onChange={(e) => upd('reportsTo', e.target.value)} /></label>
                <label>Place of work<input value={terms.placeOfWork} onChange={(e) => upd('placeOfWork', e.target.value)} /></label>
              </div>

              <h3 className="hr-h3">Type of employment</h3>
              <div className="hr-fm">
                <label>Contract type
                  <select value={terms.type} onChange={(e) => upd('type', e.target.value)}>
                    <option value="permanent">Permanent</option>
                    <option value="fixed">Fixed term</option>
                  </select>
                </label>
                {terms.type === 'fixed' && <label>End date<input type="date" value={terms.endDate} onChange={(e) => upd('endDate', e.target.value)} /></label>}
                <label>Probation (months, 0 for none)<input type="number" min="0" step="1" value={terms.probation} onChange={(e) => upd('probation', e.target.value)} /></label>
              </div>

              <h3 className="hr-h3">Salary and hours</h3>
              <div className="hr-fm">
                <label>Gross monthly salary<Money><input type="number" step="any" min="0" value={terms.salary} onChange={(e) => upd('salary', e.target.value)} /></Money></label>
                <label>Monday to Friday, start<input type="time" value={terms.weekStart} onChange={(e) => upd('weekStart', e.target.value)} /></label>
                <label>Monday to Friday, knock off<input type="time" value={terms.weekEnd} onChange={(e) => upd('weekEnd', e.target.value)} /></label>
                <label>Unpaid lunch (hours)<input type="number" step="any" min="0" value={terms.lunchHrs} onChange={(e) => upd('lunchHrs', e.target.value)} /></label>
                <label>Saturday
                  <select value={terms.sat} onChange={(e) => upd('sat', e.target.value)}>
                    <option value="work">Working day (set the times)</option>
                    <option value="none">Rest day, no work</option>
                  </select>
                </label>
                {terms.sat !== 'none' && <label>Saturday start<input type="time" value={terms.satStart} onChange={(e) => upd('satStart', e.target.value)} /></label>}
                {terms.sat !== 'none' && <label>Saturday knock off<input type="time" value={terms.satEnd} onChange={(e) => upd('satEnd', e.target.value)} /></label>}
              </div>

              <h3 className="hr-h3">Overtime</h3>
              <div className="hr-fm">
                <label>Normal day multiplier<input type="number" step="any" min="1" value={terms.normalMult} onChange={(e) => upd('normalMult', e.target.value)} /></label>
                <label>Rest day and public holiday multiplier<input type="number" step="any" min="1" value={terms.restMult} onChange={(e) => upd('restMult', e.target.value)} /></label>
                <label>Notice before knock-off (hours)<input type="number" step="any" min="0" value={terms.otNotice} onChange={(e) => upd('otNotice', e.target.value)} /></label>
                <label>Overtime limit per week (hours)<input type="number" step="any" min="0" value={terms.otCap} onChange={(e) => upd('otCap', e.target.value)} /></label>
              </div>

              <h3 className="hr-h3">Benefits</h3>
              <div className="hr-fm">
                <label>Benefits
                  <select value={terms.benefits ? 'yes' : 'no'} onChange={(e) => upd('benefits', e.target.value === 'yes')}>
                    <option value="no">No benefits</option>
                    <option value="yes">Include benefits</option>
                  </select>
                </label>
                {terms.benefits && <label>Performance bonus (% of annual salary, 0 for none)<input type="number" step="any" min="0" value={terms.bonusPct} onChange={(e) => upd('bonusPct', e.target.value)} /></label>}
              </div>
              {terms.benefits && (
                <label className="hr-block">Other benefits (one per line, optional)
                  <textarea className="hr-ta" rows={3} value={terms.otherBenefits} onChange={(e) => upd('otherBenefits', e.target.value)} placeholder={'e.g. Transport allowance of P200 per month\nOne uniform per year'} />
                </label>
              )}

              <h3 className="hr-h3">Duties</h3>
              <label className="hr-block">Duties (one per line). Leave blank for a general clause, or let the AI write them.
                <textarea className="hr-ta" rows={4} value={terms.duties} onChange={(e) => upd('duties', e.target.value)} placeholder={'e.g. Sewing, hemming and finishing garments as the order requires\nChecking own work before it leaves the station'} />
              </label>
              <label className="hr-block">Law the contract refers to
                <input value={terms.law} onChange={(e) => upd('law', e.target.value)} />
              </label>

              <div className="hr-sum">
                <div><span>Hours per week</span><b>{+f.week.toFixed(2)}</b></div>
                <div><span>Hours per month</span><b>{+f.month.toFixed(2)}</b></div>
                <div><span>Hourly rate</span><b>{fmt(f.hourly)}</b></div>
                <div><span>Normal day overtime</span><b>{fmt(f.otN)} per hour</b></div>
                <div><span>Rest day overtime</span><b>{fmt(f.otR)} per hour</b></div>
                {terms.benefits && +terms.bonusPct > 0 && <div><span>Bonus at {terms.bonusPct}%</span><b>{fmt(f.bonus)} per year</b></div>}
              </div>
              <label className="hr-chk"><input type="checkbox" checked={terms.useForPayroll} onChange={(e) => upd('useForPayroll', e.target.checked)} /> When I save, use this salary, position and hours for this employee's payroll</label>

              <h3 className="hr-h3">The contract</h3>
              <div className="hr-actions">
                <button className="hr-btn o sm" onClick={rebuild}>Rebuild from the details above</button>
                <button className="hr-btn o sm" onClick={() => setView(view === 'edit' ? 'preview' : 'edit')}>{view === 'edit' ? 'Preview' : 'Edit text'}</button>
                <button className="hr-btn o sm" onClick={print}>Print or save as PDF</button>
              </div>
              <label className="hr-block">Notes for the AI (optional)
                <textarea className="hr-ta" rows={2} value={terms.aiNotes} onChange={(e) => upd('aiNotes', e.target.value)} placeholder="e.g. Add a clause on uniform and safety shoes. Write the duties for a cutter." />
              </label>
              <div className="hr-actions">
                <button className="hr-btn" onClick={draftAi} disabled={aiBusy}>{aiBusy ? 'The AI is drafting…' : 'Draft or improve with AI'}</button>
                <span className="sub">The AI keeps all names, dates and figures as they are in the text below.</span>
              </div>

              {view === 'edit'
                ? <textarea className="hr-ta hr-contract" rows={26} value={text} onChange={(e) => { setText(e.target.value); setDirty(true) }} spellCheck={false} aria-label="Contract text" />
                : <div className="hr-paper" dangerouslySetInnerHTML={{ __html: contractToHtml(text) }} />}
              <p className="sub">In the text, "# " is the title, "## " a heading, "- " a bullet and **words** are bold. Typing your own changes stops the details above from rewriting the text.</p>
              {saved && <div className="hr-note">{saved}</div>}
              <div className="hr-actions">
                <button className="hr-btn" onClick={saveDraft} disabled={busy}>{busy ? 'Saving…' : editId ? 'Save changes' : 'Save contract'}</button>
              </div>
              <p className="sub">Have a lawyer or the Labour Office check the contract before it is signed, especially notice, leave, probation and the law named above.</p>
            </>
          )}
        </section>
      )}

      {emp && (
        <section className="hr-card">
          <h2>Contracts on file for {emp.name}</h2>
          {mine.length ? (
            <div className="hr-tw"><table>
              <thead><tr><th>Contract</th><th>Kind</th><th>Status</th><th>Saved</th><th /></tr></thead>
              <tbody>{mine.map((c) => (
                <tr key={c.id}>
                  <td>{c.title}{c.file_name && <div className="sub">{c.file_name}</div>}</td>
                  <td>{c.source === 'uploaded' ? 'Uploaded file' : 'Drafted in the system'}</td>
                  <td><span className={'hr-badge ' + (c.status === 'signed' ? 'approved' : '')}>{c.status === 'signed' ? 'Signed' : 'Draft'}</span></td>
                  <td>{dt(c.updated_at || c.created_at)}</td>
                  <td className="r">
                    {c.source === 'uploaded'
                      ? <button className="hr-btn sm o" onClick={() => openFile(c)}>Open</button>
                      : <>
                        <button className="hr-btn sm o" onClick={() => edit(c)}>Edit</button>{' '}
                        <button className="hr-btn sm o" onClick={() => printContract(c.body, c.title)}>Print</button>{' '}
                      </>}{' '}
                    <button className="hr-btn sm o" onClick={() => setStatus(c, c.status === 'signed' ? 'draft' : 'signed')}>{c.status === 'signed' ? 'Mark as draft' : 'Mark as signed'}</button>{' '}
                    <button className="hr-x" onClick={() => remove(c)} aria-label="Delete contract">×</button>
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <p className="sub">No contract on file yet.</p>}
        </section>
      )}
    </>
  )
}
