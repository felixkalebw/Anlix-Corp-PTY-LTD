// lib/contract.js
// Builds the Contract of Employment text from the terms chosen on the Contracts tab.
// The layout follows the Anlix Corp contract used for Langton Sibanda.

export const COMPANY = {
  name: 'Anlix Corp (Pty) Ltd',
  uin: 'BW00010050546',
  address: 'Office 4, Broadhurst Industrial, Gaborone, Botswana',
}
export const LAW = 'Employment and Labour Relations Act, 2025'

const r2 = (x) => Math.round(x * 100 + 1e-9) / 100
const nh = (n) => String(+(+n).toFixed(2))
export const fmt = (n) => 'P' + (+n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const hm = (s) => { const [h, m] = String(s || '0:0').split(':'); return (+h || 0) + (+m || 0) / 60 }
const long = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '')
const BLANK_DATE = '____ / ____ / ________'

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const below1000 = (n) => {
  const h = Math.floor(n / 100), r = n % 100, p = []
  if (h) p.push(ONES[h] + ' hundred')
  if (r) { if (h) p.push('and'); p.push(r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? '-' + ONES[r % 10] : '')) }
  return p.join(' ')
}
const words = (n) => {
  if (n === 0) return 'zero'
  const m = Math.floor(n / 1e6), t = Math.floor((n % 1e6) / 1e3), r = n % 1e3, parts = []
  if (m) parts.push(below1000(m) + ' million')
  if (t) parts.push(below1000(t) + ' thousand')
  if (r) parts.push((m || t) && r < 100 ? 'and ' + below1000(r) : below1000(r))
  return parts.join(' ')
}
export const pulaWords = (n) => {
  const whole = Math.floor((+n || 0) + 1e-9), thebe = Math.round(((+n || 0) - whole) * 100)
  return `${words(whole)} pula` + (thebe ? ` and ${words(thebe)} thebe` : '')
}

export const defaultTerms = (emp, set = {}) => ({
  omang: '', address: '', startDate: '',
  type: 'permanent', endDate: '', probation: 0,
  position: emp?.position || '', reportsTo: 'the Workshop Manager', placeOfWork: "the Company's workshop in Gaborone",
  duties: '',
  salary: emp?.monthly_salary ?? '',
  weekStart: '08:00', weekEnd: '17:00', lunchHrs: 1,
  sat: 'work', satStart: '08:00', satEnd: '13:00',
  normalMult: +set.normal_mult || 1.5, restMult: +set.rest_mult || 2, otNotice: 1, otCap: 14,
  benefits: false, bonusPct: 3, otherBenefits: '',
  law: LAW, useForPayroll: true, aiNotes: '',
})

export const figures = (t) => {
  const wd = Math.max(0, hm(t.weekEnd) - hm(t.weekStart) - (+t.lunchHrs || 0))
  const sat = t.sat === 'none' ? 0 : Math.max(0, hm(t.satEnd) - hm(t.satStart))
  const week = wd * 5 + sat, month = (week * 52) / 12
  const sal = +t.salary || 0
  const hourly = month > 0 ? r2(sal / month) : 0
  return {
    wd, sat, week, month, hourly,
    otN: r2(hourly * (+t.normalMult || 0)), otR: r2(hourly * (+t.restMult || 0)),
    annual: sal * 12, bonus: r2((sal * 12 * (+t.bonusPct || 0)) / 100),
  }
}

const lines = (s) => String(s || '').split('\n').map((x) => x.replace(/^[-•*\s]+/, '').trim()).filter(Boolean)

export const buildContract = (emp, t, today = new Date()) => {
  const f = figures(t), sal = +t.salary || 0
  const name = emp?.name || '______________', pos = t.position || emp?.position || '______________'
  const hasSat = t.sat !== 'none'
  const lastDay = hasSat ? 'Saturday' : 'Friday'
  const restLabel = hasSat ? 'Sunday' : 'Saturday or Sunday'
  const law = t.law || LAW
  const L = []
  const p = (s) => L.push(s)

  p('# CONTRACT OF EMPLOYMENT')
  p(`${COMPANY.name}, ${COMPANY.address}. Draft, ${long(today.toISOString().slice(0, 10))}.`)

  p('## 1. PARTIES')
  p('This Contract of Employment is made between:')
  p(`**THE EMPLOYER:** ${COMPANY.name}, a company registered in Botswana under UIN ${COMPANY.uin}, of ${COMPANY.address} ("the Company").`)
  p(`**THE EMPLOYEE:** ${name} (Omang No. ${t.omang || '______________'}), of ${t.address || '______________'} ("the Employee").`)

  p('## 2. COMMENCEMENT AND TYPE OF EMPLOYMENT')
  p(`2.1 Employment begins on ${t.startDate ? long(t.startDate) : BLANK_DATE} ("the Start Date").`)
  if (t.type === 'fixed') {
    p(`2.2 The Employee is employed for a fixed term from the Start Date until ${t.endDate ? long(t.endDate) : BLANK_DATE} ("the End Date"), unless this contract ends earlier under clause 13.`)
  } else {
    p(`2.2 The Employee is employed on a permanent basis${+t.probation > 0 ? ', subject to the probation period in clause 3' : ', with no probation period'}.`)
  }
  p(`2.3 This contract is governed by the laws of Botswana, including the ${law} and any regulations made under it.`)

  if (+t.probation > 0) {
    p('## 3. PROBATION')
    p(`3.1 The first ${nh(t.probation)} month${+t.probation === 1 ? '' : 's'} of employment from the Start Date is a probation period.`)
    p('3.2 During probation the Company will assess the Employee\'s work, and will confirm in writing before probation ends whether the Employee\'s employment will continue. Probation is governed by the law.')
  } else {
    p('## 3. NO PROBATION')
    p(`3.1 There is no probation period. The Employee is ${t.type === 'fixed' ? 'employed for the fixed term' : 'a permanent employee'} from the Start Date.`)
  }

  p('## 4. POSITION AND REPORTING')
  p(`4.1 The Employee is employed as a **${pos}**.`)
  p(`4.2 The Employee reports to ${t.reportsTo || 'the Workshop Manager'} and, through them, to the Director of the Company.`)
  p(`4.3 Place of work: ${t.placeOfWork || "the Company's workshop in Gaborone"}, or any other place the Company reasonably requires.`)

  p('## 5. DUTIES AND RESPONSIBILITIES')
  const duties = lines(t.duties)
  if (duties.length) {
    p('The Employee is responsible for the following:')
    duties.forEach((d) => p('- ' + d))
  } else {
    p(`The Employee will carry out the duties of a ${pos} as the Company directs, to the quality standards and within the production times the Company sets for each order.`)
  }
  p('5.1 The Employee will also carry out any other reasonable duties connected with the role that the Company assigns from time to time.')
  p("5.2 The Employee must act honestly, follow the Company's lawful instructions and safety rules, and take reasonable care of Company property.")

  p('## 6. SALARY')
  p(`6.1 The Employee's gross monthly salary is **${fmt(sal)}** (${pulaWords(sal)}).`)
  p('6.2 Salary is paid monthly, in arrears, on or before the last working day of each month.')
  p('6.3 The Company will make only the deductions required by law or agreed in writing by the Employee.')
  p('6.4 **Hourly rate.** For the purpose of calculating overtime, the Employee\'s ordinary hourly rate is calculated as follows:')
  p(`- Ordinary working hours per week: ${nh(f.week)} (Monday to Friday ${nh(f.wd)} hours each day${hasSat ? `, plus Saturday ${nh(f.sat)} hours` : ''}).`)
  p(`- Ordinary working hours per month: ${nh(f.week)} x 52 / 12 = ${nh(f.month)} hours.`)
  p(`- Ordinary hourly rate: ${fmt(sal)} / ${nh(f.month)} = **${fmt(f.hourly)} per hour**.`)
  p('6.5 If the Employee\'s salary is changed, the hourly rate and the overtime rates in clause 8 will be recalculated using the same method. A change must be agreed in writing and signed by both parties.')
  p('6.6 **Minimum wage.** The Company will always pay at least the minimum wage that applies to the Employee\'s sector. If that minimum wage is increased above the ordinary hourly rate in clause 6.4, the Company will raise the salary so that the ordinary hourly rate is not below it, from the date the increase takes effect.')

  p('## 7. HOURS OF WORK')
  p(`7.1 The Company's ordinary working days are Monday to ${lastDay}. ${hasSat ? 'Sunday is the weekly rest day.' : 'Saturday and Sunday are weekly rest days.'}`)
  p(`7.2 **Monday to Friday:** the Employee reports for work at **${t.weekStart}** and knocks off at **${t.weekEnd}**.`)
  if (hasSat) {
    p(`7.3 **Saturday:** the Employee reports at **${t.satStart}** and knocks off at **${t.satEnd}**. The Saturday is ${nh(f.sat)} working hours and is part of the ordinary hours covered by the monthly salary.`)
  } else {
    p('7.3 Saturday and Sunday are rest days and are not ordinary working days.')
  }
  p(+t.lunchHrs > 0
    ? `7.4 **Lunch break:** the Employee has a ${nh(t.lunchHrs)} hour unpaid lunch break each Monday to Friday. The lunch break is not counted as working time, so each Monday to Friday is ${nh(f.wd)} working hours.`
    : `7.4 **Breaks:** each Monday to Friday is ${nh(f.wd)} working hours. Rest breaks follow the Company's workshop rules and the law.`)
  p('7.5 The Employee must report on time and must tell the Company as early as possible if the Employee will be late or absent.')

  p('## 8. OVERTIME')
  p(`8.1 Overtime means work done on the Company's instruction beyond the ordinary hours in clause 7 (for example, work after ${t.weekEnd} on a Monday to Friday${hasSat ? ` or after ${t.satEnd} on a Saturday` : ''}), or work done on a rest day or public holiday.`)
  p(`8.2 Overtime must be requested by the Company. The Company will tell the Employee about overtime **at least ${nh(t.otNotice)} hour${+t.otNotice === 1 ? '' : 's'} before the normal knock-off time**, so that the Employee can make the necessary arrangements. Overtime that has not been requested by the Company will not be paid.`)
  p(`8.3 **Overtime on a normal working day (Monday to ${lastDay}):** paid at **${nh(t.normalMult)} times** the ordinary hourly rate.`)
  p(`- Formula: hours of overtime x ordinary hourly rate x ${nh(t.normalMult)}.`)
  p(`- At the current rate: ${fmt(f.hourly)} x ${nh(t.normalMult)} = **${fmt(f.otN)} per hour**.`)
  p(`8.4 **Overtime on a rest day (${restLabel}) or a public holiday:** paid at **${nh(t.restMult)} times** the ordinary hourly rate.`)
  p(`- Formula: hours of overtime x ordinary hourly rate x ${nh(t.restMult)}.`)
  p(`- At the current rate: ${fmt(f.hourly)} x ${nh(t.restMult)} = **${fmt(f.otR)} per hour**.`)
  p(`8.5 **Overtime limit.** The Company will not require more than ${nh(t.otCap)} hours of overtime from the Employee in any week.`)
  p('8.6 **Worked examples (at the current salary):**')
  p(`- Two hours of overtime on a Wednesday evening: 2 x ${fmt(f.otN)} = ${fmt(r2(2 * f.otN))}.`)
  p(hasSat
    ? `- Three hours of overtime on a Saturday afternoon: 3 x ${fmt(f.otN)} = ${fmt(r2(3 * f.otN))}.`
    : `- Three hours of overtime on a Thursday evening: 3 x ${fmt(f.otN)} = ${fmt(r2(3 * f.otN))}.`)
  p(`- Four hours of work on a ${hasSat ? 'Sunday' : 'Saturday'}: 4 x ${fmt(f.otR)} = ${fmt(r2(4 * f.otR))}.`)
  p('8.7 Overtime is paid together with the salary for the month in which it was worked.')

  p('## 9. LEAVE')
  p("9.1 **Public holidays.** The Employee is entitled to all gazetted Botswana public holidays as paid days off, unless the Company's management advises otherwise in advance because of urgent work. If the Employee is required to work on a public holiday, clause 8.4 applies.")
  p(`9.2 **Annual leave.** The Employee is entitled to paid annual leave as set out in the ${law}. The dates of annual leave are agreed in advance with the Company.`)
  p('9.3 **Sick leave.** The Employee is entitled to sick leave as set out in the law. The Employee must tell the Company as early as possible and give a medical certificate where the law or the Company requires one.')
  p('9.4 **Unpaid leave.** Any other leave that the Company approves in writing and that is not required by law is unpaid, unless the Company agrees otherwise.')

  if (t.benefits) {
    p('## 10. BONUS AND BENEFITS')
    let n = 0
    const q = () => `10.${++n}`
    if (+t.bonusPct > 0) {
      p(`${q()} Based on the Employee's performance during the year, the Company may pay the Employee a bonus of **${nh(t.bonusPct)} percent (${nh(t.bonusPct)}%) of the Employee's annual salary**, at the end of the year.`)
      p(`${q()} Whether the Employee's performance earns the bonus is decided by the Company, acting fairly and in good faith, after reviewing the Employee's work, including its quality, output and timekeeping.`)
      p(`${q()} The bonus is not part of the Employee's salary, and it is not guaranteed in a year where the standard is not met.`)
      p(`${q()} At the current salary, ${nh(t.bonusPct)} percent of annual salary (${fmt(sal)} x 12 = ${fmt(f.annual)}) is **${fmt(f.bonus)}**.`)
    }
    const ob = lines(t.otherBenefits)
    if (ob.length) {
      p(`${q()} The Employee also receives the following benefits:`)
      ob.forEach((b) => p('- ' + b))
    }
    if (n === 0) p('10.1 The Employee receives the benefits that the Company and the Employee agree in writing.')
  } else {
    p('## 10. BENEFITS')
    p("10.1 The Employee's pay under this contract is the salary in clause 6 and any overtime paid under clause 8. The Company does not pay a bonus or other benefits under this contract, apart from what the law requires.")
    p('10.2 Any benefit the Company offers later is not part of this contract unless it is agreed in writing under clause 14.')
  }

  p('## 11. CONFIDENTIALITY AND COMPANY PROPERTY')
  p("11.1 The Employee must keep confidential all information about the Company's clients, orders, prices, designs, suppliers and business, during and after employment.")
  p('11.2 All designs, patterns, files, materials, machines, tools and records belong to the Company and must be returned when employment ends.')
  p("11.3 The Employee must not make garments, or use the Company's materials, machines, designs or time, for their own or any other person's benefit without the Company's written permission.")

  p('## 12. CONDUCT AND DISCIPLINE')
  p("12.1 The Employee must follow the Company's rules, workshop safety requirements and lawful instructions.")
  p("12.2 Breach of this contract or of the Company's rules may lead to disciplinary action, which will follow a fair procedure in line with the law.")

  p('## 13. TERMINATION')
  p(`13.1 Either party may end this contract by giving written notice as required by the ${law}.`)
  p('13.2 The Company may dismiss the Employee without notice only for conduct that the law allows to be treated as serious misconduct, following a fair procedure.')
  p('13.3 On termination, the Company will pay all salary, overtime and other amounts due up to the last day worked, and the Employee will return all Company property.')

  p('## 14. GENERAL')
  p('14.1 This document is the whole agreement between the parties on the Employee\'s employment. Any change must be in writing and signed by both parties.')
  p('14.2 The Employee confirms that the Employee has read and understood this contract, and has been given a signed copy.')

  p('## 15. SIGNATURES')
  p(`**For the Employer, ${COMPANY.name}**`)
  p('Name: ______________________________')
  p('Position: ______________________________')
  p('Signature: ______________________________')
  p(`Date: ${BLANK_DATE}`)
  p('**The Employee**')
  p(`Name: ${name}`)
  p('Signature: ______________________________')
  p(`Date: ${BLANK_DATE}`)
  p('**Witness**')
  p('Name: ______________________________')
  p('Signature: ______________________________')
  p(`Date: ${BLANK_DATE}`)

  return L.join('\n')
}

// ---- Showing and printing ----
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')

export const contractToHtml = (text) => {
  const out = []
  let ul = false
  const close = () => { if (ul) { out.push('</ul>'); ul = false } }
  for (const raw of String(text || '').split('\n')) {
    const s = raw.trimEnd()
    if (!s.trim()) { close(); continue }
    if (s.startsWith('# ')) { close(); out.push(`<h1>${inline(s.slice(2))}</h1>`) }
    else if (s.startsWith('## ')) { close(); out.push(`<h2>${inline(s.slice(3))}</h2>`) }
    else if (s.startsWith('- ')) { if (!ul) { out.push('<ul>'); ul = true } out.push(`<li>${inline(s.slice(2))}</li>`) }
    else { close(); out.push(`<p>${inline(s)}</p>`) }
  }
  close()
  return out.join('')
}

// Opens a clean page and the print box. In the box, choose "Save as PDF" to get a PDF.
export const printContract = (text, title = 'Contract of Employment') => {
  const w = window.open('', '_blank')
  if (!w) return false
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font-family:Georgia,'Times New Roman',serif;font-size:12pt;line-height:1.5;color:#111;max-width:760px;margin:24px auto;padding:0 20px}
    h1{text-align:center;font-size:20pt;margin:0 0 6px}
    h2{font-size:13pt;margin:22px 0 6px;text-transform:uppercase}
    p{margin:6px 0}ul{margin:6px 0 6px 22px;padding:0}li{margin:3px 0}
    @media print{body{margin:0;max-width:none}h2{break-after:avoid}p,li{orphans:3;widows:3}}
  </style></head><body>${contractToHtml(text)}</body></html>`)
  w.document.close()
  w.focus()
  setTimeout(() => w.print(), 350)
  return true
}
