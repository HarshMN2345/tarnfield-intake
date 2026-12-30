import ExcelJS from 'exceljs'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { mkdir, writeFile } from 'node:fs/promises'
import { cases, type Case } from './cases.ts'

const money = (n: number) => `$${n.toLocaleString('en-US')}`
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' })

/** One page of label and value rows, in the look of a broker's form. */
async function pdf(title: string, subtitle: string, rows: [string, string][]) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([612, 792])
  const [regular, bold] = [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)]
  page.drawText(title, { x: 56, y: 720, size: 17, font: bold })
  page.drawText(subtitle, { x: 56, y: 700, size: 10, font: regular, color: rgb(0.35, 0.35, 0.35) })
  rows.forEach(([label, value], i) => {
    const y = 660 - i * 26
    page.drawLine({ start: { x: 56, y: y - 9 }, end: { x: 556, y: y - 9 }, thickness: 0.5, color: rgb(0.8, 0.8, 0.8) })
    page.drawText(label, { x: 56, y, size: 10, font: bold })
    page.drawText(value, { x: 230, y, size: 10, font: regular })
  })
  return doc.save()
}

async function schedule(c: Case) {
  const book = new ExcelJS.Workbook()
  const sheet = book.addWorksheet('Schedule of values')
  sheet.addRow([`${c.insured} - schedule of locations and values`])
  sheet.addRow([])
  sheet.addRow(['No.', 'Address', 'State', 'Construction', 'Year built', 'Total insured value'])
  c.places.forEach((place, i) => sheet.addRow([i + 1, place.address, place.state, place.building, place.year, place.value]))
  sheet.getColumn(6).numFmt = '$#,##0'
  sheet.columns.forEach((column, i) => { column.width = [6, 34, 8, 26, 12, 20][i] })
  return Buffer.from(await book.xlsx.writeBuffer())
}

for (const c of cases) {
  const dir = new URL(`./files/${c.id}/`, import.meta.url)
  await mkdir(dir, { recursive: true })
  await writeFile(new URL('email.txt', dir), `From: ${c.from}, ${c.broker}\nSubject: New submission - ${c.insured}\n\nHello,\n\nPlease find attached our submission for ${c.insured}.\n\n${c.note}\n\nRegards,\n${c.from}\n${c.broker}\n`)
  await writeFile(new URL('application.pdf', dir), await pdf('Commercial property and general liability application', c.broker, [
    ['Named insured', c.insured], ['Nature of business', c.industry], ['Proposed start date', day(c.start)],
    ['Number of locations', String(c.places.length)], ['Total insured value', money(c.statedTotal)], ['Cover requested', 'Property and general liability'],
  ]))
  await writeFile(new URL('schedule.xlsx', dir), await schedule(c))
  if (c.claims) await writeFile(new URL('claims.pdf', dir), await pdf('Loss run', c.insured, [
    ['Period covered', `${day(c.claims.from)} to ${day(c.claims.issued)}`], ['Issued on', day(c.claims.issued)],
    ...(c.claims.rows.length ? c.claims.rows.map(([date, cause, paid]): [string, string] => [day(date), `${cause}, paid ${money(paid)}`]) : [['Claims', 'None reported'] as [string, string]]),
  ]))
}
console.log(`${cases.length} submissions written`)
