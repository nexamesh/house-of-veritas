import { vi } from "vitest"

/**
 * Minimal stand-in for Baserow's row REST API (list/create/patch/delete on one
 * table), installed as a `fetch` mock. Only what the marketplace store uses.
 */
export function installFakeBaserowTable(tableId: string, options: { pageSize?: number } = {}) {
  const rows: Array<{ id: number; [field: string]: unknown }> = []
  let nextId = 1
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input.toString())
    const method = (init?.method || "GET").toUpperCase()
    const match = url.pathname.match(/\/database\/rows\/table\/(\d+)\/(?:(\d+)\/)?$/)
    if (!match || match[1] !== tableId) return new Response("not found", { status: 404 })
    const rowId = match[2] ? Number(match[2]) : null

    if (method === "GET" && rowId === null) {
      const size = options.pageSize ?? Number(url.searchParams.get("size") || 100)
      const page = Number(url.searchParams.get("page") || 1)
      const slice = rows.slice((page - 1) * size, page * size)
      const next =
        page * size < rows.length ? `${url.origin}${url.pathname}?page=${page + 1}` : null
      return Response.json({ count: rows.length, next, previous: null, results: slice })
    }
    if (method === "POST" && rowId === null) {
      const row = { id: nextId++, ...(JSON.parse(String(init?.body)) as object) }
      rows.push(row)
      return Response.json(row)
    }
    const index = rows.findIndex((r) => r.id === rowId)
    if (index === -1) return new Response("missing", { status: 404 })
    if (method === "PATCH") {
      rows[index] = { ...rows[index], ...(JSON.parse(String(init?.body)) as object) }
      return Response.json(rows[index])
    }
    if (method === "DELETE") {
      rows.splice(index, 1)
      return new Response(null, { status: 204 })
    }
    return new Response("unsupported", { status: 405 })
  })
  vi.stubGlobal("fetch", fetchMock)
  return { rows, fetchMock }
}
