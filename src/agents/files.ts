import ExcelJS from 'exceljs'
import { extractText, getDocumentProxy } from 'unpdf'

export type Page = { file: string; page: number; text: string }

export async function pages(file: string, bytes: Uint8Array): Promise<Page[]> {
  if (file.endsWith('.pdf')) {
    // unpdf takes ownership of the buffer, so it gets a copy.
    const { text } = await extractText(await getDocumentProxy(bytes.slice()))
    return text.map((text, i) => ({ file, page: i + 1, text }))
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
