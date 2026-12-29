import { useState, useRef, useEffect, type ReactNode } from 'react'
import { Button, Dialog, label, Notice, Result, useAction, mutate, stamp, date } from '../../components/ui'
import { useData } from '../../services/http'
import { saveFile } from '../../platform'
import { price } from '../../../shared/contracts'
export type Row = Record<string, unknown> & { id: string }
export type Field = string | [string, readonly string[]]
const str = (v: unknown) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v))
function display(v: unknown, k: string) {
  if (v === null || v === '' || v === undefined) return '—'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (/amount|salary|price/i.test(k) && Number.isFinite(+v)) return price(+v, 2)
  if (/At$/.test(k)) return stamp(str(v))
  if (/Date$/.test(k)) return date(str(v))
  if (/^https?:\/\//i.test(str(v)))
    return (
      <a href={str(v)} target="_blank" rel="noreferrer">
        Open ↗
      </a>
    )
  return str(v)
}
export function csv(rows: Row[], keys: string[]) {
  function cell(value: unknown) {
    const text = str(value)
    return '"' + (/^[\s]*[-=+@\t\r]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
  }
  return (
    '\uFEFF' +
    [
      keys.map(label).map(cell).join(','),
      ...rows.map((row) => keys.map((k) => cell(row[k])).join(',')),
    ].join('\r\n')
  )
}
export function Delete({
  path,
  title = 'Delete permanently',
  timed = false,
}: {
  path: string
  title?: string
  timed?: boolean
}) {
  const [armed, arm] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => arm(false), 3000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <Button
      variant="danger"
      confirm={timed ? undefined : title + '? This cannot be undone.'}
      action={() => (timed && !armed ? arm(true) : mutate(path, 'DELETE'))}
    >
      {armed ? 'Confirm within 3s' : title}
    </Button>
  )
}
function Rich({ value }: { value: string }) {
  const root = useRef<HTMLDivElement>(null),
    hidden = useRef<HTMLInputElement>(null)
  const [ready, set] = useState(false)
  useEffect(() => {
    let active = true
    const host = root.current!
    void Promise.all([import('quill'), import('quill/dist/quill.snow.css')])
      .then(([{ default: Quill }]) => {
        if (!active) return
        const editor = new Quill(host.appendChild(document.createElement('div')), { theme: 'snow' })
        editor.clipboard.dangerouslyPasteHTML(value)
        editor.on('text-change', () => {
          hidden.current!.value = editor.root.innerHTML
        })
        set(true)
      })
      .catch(() => set(false))
    return () => {
      active = false
      host.replaceChildren()
    }
  }, [value])
  return (
    <div>
      Description
      <div ref={root} />
      {ready ? (
        <input ref={hidden} type="hidden" name="description" defaultValue={value} />
      ) : (
        <textarea name="description" defaultValue={value} />
      )}
    </div>
  )
}
export function Edit({
  title,
  path,
  fields,
  row,
  method,
  initial,
}: {
  title: string
  path: string
  fields: Field[]
  row?: Row
  method?: string
  initial?: Record<string, unknown>
}) {
  const [open, show] = useState(false),
    { run, pending, error } = useAction()
  const inputs = fields.map((f) => {
    const [spec, options] = typeof f === 'string' ? [f, undefined] : f
    const [name, type = 'text'] = spec.replace('?', '').split(':')
    const value = row?.[name] ?? initial?.[name] ?? ''
    return { name, type, options, value, required: !spec.includes('?') }
  })
  return (
    <>
      <Button action={() => show(true)}>{title}</Button>
      {open && (
        <Dialog title={title} close={() => show(false)} wide={fields.length > 8}>
          <form
            className="sp-stack"
            onSubmit={(e) => {
              e.preventDefault()
              const fd = new FormData(e.currentTarget),
                data: Record<string, unknown> = {}
              for (const { name, type } of inputs) {
                const v = String(fd.get(name) ?? '')
                if (name === 'role' && v === row?.role && path.startsWith('employees/')) continue
                if (type === 'checkbox') data[name] = fd.has(name)
                else if (type === 'number' || type === 'integer') {
                  if (v) data[name] = Number(v)
                  else if (row) data[name] = null
                } else if (type === 'datetime-local') data[name] = v ? new Date(v).toISOString() : null
                else data[name] = v
              }
              void run(async () => {
                await mutate(path, method || (row ? 'PUT' : 'POST'), data)
                show(false)
              }, 'Saved')
            }}
          >
            {inputs.map(({ name, type, options, value, required }) => {
              if (type === 'rich') return <Rich key={name} value={str(value)} />
              if (type === 'checkbox')
                return (
                  <label className="check" key={name}>
                    <input name={name} type="checkbox" defaultChecked={!!value} />
                    {label(name)}
                  </label>
                )
              const props = { name, required, defaultValue: String(value) }
              return (
                <label key={name}>
                  {name === 'doj' ? 'Joining date' : name === 'salary' ? 'Annual CTC (INR)' : label(name)}
                  {required ? ' *' : ''}
                  {options ? (
                    <select {...props}>
                      {options.map((k) => (
                        <option key={k} value={k}>
                          {label(k)}
                        </option>
                      ))}
                    </select>
                  ) : type === 'area' ? (
                    <textarea {...props} />
                  ) : (
                    <input
                      {...props}
                      type={type === 'integer' ? 'number' : type}
                      min={type === 'integer' ? 1 : type === 'number' ? 0 : undefined}
                      step={type === 'number' ? '.01' : undefined}
                      minLength={type === 'password' ? 8 : undefined}
                      autoComplete={type === 'password' ? 'new-password' : undefined}
                    />
                  )}
                </label>
              )
            })}
            <Notice>{error}</Notice>
            <button className="btn btn-primary" disabled={pending}>
              Save
            </button>
          </form>
        </Dialog>
      )}
    </>
  )
}
type TableProps = {
  cols: string
  actions?: (r: Row) => ReactNode
  filters?: string
  when?: (r: Row) => boolean
  top?: (rows: Row[]) => ReactNode
  dateKey?: string
  size?: number
}
export function Records({ path, ...props }: TableProps & { path: string }) {
  const data = useData<Row[]>(path)
  return <Result query={data}>{(rows) => <Table {...props} rows={rows} />}</Result>
}
export function Table({
  rows,
  cols,
  actions,
  filters = '',
  when,
  top,
  dateKey,
  size = 12,
}: TableProps & { rows: Row[] }) {
  const [query, set] = useState(''),
    [selected, choose] = useState<Record<string, string>>({}),
    [page, go] = useState(0),
    [sort, order] = useState(''),
    [dir, reverse] = useState(1)
  const keys = cols.split(' '),
    options = filters.split(' ').filter(Boolean)
  const items = rows.filter((r) => !when || when(r))
  const filtered = items.filter(
    (row) =>
      keys.some((k) => str(row[k]).toLowerCase().includes(query.toLowerCase())) &&
      options.every((k) => !selected[k] || selected[k] === str(row[k])) &&
      (!dateKey ||
        ((!selected.from || str(row[dateKey]).slice(0, 10) >= selected.from) &&
          (!selected.to || str(row[dateKey]).slice(0, 10) <= selected.to))),
  )
  if (sort) filtered.sort((a, b) => dir * str(a[sort]).localeCompare(str(b[sort]), 'en', { numeric: true }))
  const pages = Math.ceil(filtered.length / size),
    p = Math.max(0, Math.min(page, pages - 1))
  function filter(k: string, v: string) {
    choose({ ...selected, [k]: v })
    go(0)
  }
  return (
    <>
      {top?.(rows)}
      <div className="sp-row">
        <input
          className="grow"
          type="search"
          placeholder="Search records"
          aria-label="Search records"
          value={query}
          onChange={(e) => {
            set(e.target.value)
            go(0)
          }}
        />
        {options.map((k) => (
          <select
            key={k}
            aria-label={label(k)}
            value={selected[k] || ''}
            onChange={(e) => filter(k, e.target.value)}
          >
            <option value="">All · {label(k)}</option>
            {[...new Set(items.map((row) => str(row[k])))].filter(Boolean).map((x) => (
              <option value={x} key={x}>
                {label(x)}
              </option>
            ))}
          </select>
        ))}
        {dateKey &&
          ['from', 'to'].map((k) => (
            <label key={k}>
              {label(k)}
              <input type="date" onChange={(e) => filter(k, e.target.value)} />
            </label>
          ))}
        <Button
          disabled={!filtered.length}
          action={() =>
            saveFile(new Blob([csv(filtered, keys)], { type: 'text/csv;charset=utf-8' }), 'ShutterPact.csv')
          }
        >
          Export CSV
        </Button>
      </div>
      <div className="scroller">
        <table className="records">
          <thead>
            <tr>
              {keys.map((k) => (
                <th key={k}>
                  <button
                    onClick={() => {
                      order(k)
                      reverse(k === sort ? -dir : 1)
                    }}
                  >
                    {label(k)} {sort === k ? (dir === 1 ? '↑' : '↓') : ''}
                  </button>
                </th>
              ))}
              {actions && <th className="action-heading">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(p * size, (p + 1) * size).map((r, i) => (
              <tr key={r.id || i}>
                {keys.map((k) => (
                  <td key={k} data-field={label(k)}>
                    <div>{display(r[k], k)}</div>
                  </td>
                ))}
                {actions && (
                  <td>
                    <div className="sp-row">{actions(r)}</div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={p} pages={pages} count={filtered.length} go={go} />
    </>
  )
}
export function Pager({
  page,
  pages,
  count,
  go,
}: {
  page: number
  pages: number
  count: number
  go: (p: number) => void
}) {
  return (
    <div className="sp-row spread">
      <small>
        {count} records · Page {pages ? page + 1 : 0} of {pages}
      </small>
      <div className="sp-row">
        <Button disabled={!page} action={() => go(page - 1)}>
          Previous
        </Button>
        <Button disabled={page + 1 >= pages} action={() => go(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  )
}
