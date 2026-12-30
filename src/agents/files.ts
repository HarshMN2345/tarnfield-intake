import ExcelJS from 'exceljs'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

export type Page = { file: string; page: number; text: string }

export async function pages(file: string, bytes: Uint8Array): Promise<Page[]> {
  if (file.endsWith('.pdf')) {
    // The reader takes ownership of the buffer, so it gets a copy. It needs no web assembly here, which keeps memory low.
    const opening = getDocument({ data: bytes.slice(), useWasm: false, verbosity: 0 })
    const doc = await opening.promise
    const out: Page[] = []
    for (let page = 1; page <= doc.numPages; page++) {
      const { items } = await (await doc.getPage(page)).getTextContent()
      out.push({ file, page, text: items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('') })
    }
    await opening.destroy()
    return out
  }
  if (file.endsWith('.xlsx')) {
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(bytes.slice().buffer as ArrayBuffer)
    return book.worksheets.map((sheet, i) => {
      const rows: string[] = []
      sheet.eachRow((row, n) => {
        const cells: string[] = []
        row.eachCell({ includeEmpty: true }, (cell) => cells.push(cell.text))
        rows.push(`row ${n}: ${cells.join(' | ')}`)
      })
      return { file, page: i + 1, text: rows.join('\n') }
    })
  }
  return [{ file, page: 1, text: new TextDecoder().decode(bytes) }]
}

const plain = (text: string) => text.toLowerCase().split(/\s+/).join(' ').trim()

/** True when the quoted words are on that page and, for a number, the quote contains that number. */
export function supported(value: string | number, source: { file: string; page: number; quote: string }, all: Page[]) {
  const page = all.find((p) => p.file === source.file && p.page === source.page)
  if (!page || !source.quote.trim() || !plain(page.text).includes(plain(source.quote))) return false
  return typeof value === 'string' || source.quote.replaceAll(',', '').split(/[^0-9.]+/).some((n) => n !== '' && Number(n) === value)
}
