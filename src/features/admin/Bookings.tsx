import { useState } from 'react'
import { Link } from 'react-router'
import { states, price, type Page } from '../../../shared/contracts'
import { Button, Result, mutate, date, Status, label, Dialog } from '../../components/ui'
import { download, useData } from '../../services/http'
import type { Booking } from '../bookings/types'
import { Timeline, type Payment } from '../payments/Payments'
import { Delete, Edit, Records, Table, Pager, type Row } from './Table'
export function Payments() {
  const query = useData<Payment[]>('admin/payments'),
    [info, open] = useState<Payment>()
  return (
    <>
      <Result query={query}>
        {(rows) => (
          <Table
            rows={rows.map((p) => ({
              ...p,
              referenceNo: p.booking.referenceNo,
              eventName: p.booking.eventName,
            }))}
            cols="referenceNo customerName customerEmail eventName type amount status paidAt razorpayPaymentId"
            filters="status type"
            dateKey="paidAt"
            actions={(r) => {
              const p = rows.find((p) => p.id === r.id)!
              return (
                <>
                  <Button action={() => open(p)}>Details</Button>
                  <Button action={() => download('bookings/' + p.booking.id + '/invoice', 'Invoice.pdf')}>
                    Invoice
                  </Button>
                  {p.status === 'PAID' && p.type === 'FULL_PAYMENT' && (
                    <Button
                      variant="primary"
                      confirm="Verify the payment and release final assets?"
                      action={() => mutate('payments/' + p.id + '/confirm')}
                    >
                      Verify
                    </Button>
                  )}
                  <Delete path={'admin/payments/' + p.id} timed />
                </>
              )
            }}
          />
        )}
      </Result>
      {info && (
        <Dialog title={info.booking.referenceNo} close={() => open(undefined)}>
          <p>
            {info.customerEmail} · {info.paymentMethod}
          </p>
          {(['advanceAmount', 'remainingAmount', 'totalPaidAmount', 'outstandingAmount'] as const).map(
            (k) => (
              <div className="sp-row spread" key={k}>
                {label(k)} <strong>{price(info[k] || 0, 2)}</strong>
              </div>
            ),
          )}
          <Timeline id={info.booking.id} />
        </Dialog>
      )}
    </>
  )
}
export function Bookings() {
  const requests =
    useData<
      {
        bookingId: string
        eventName: string
        referenceNo: string
        currentEventDate: string
        requestedDate: string
      }[]
    >('admin/reschedule-requests')
  return (
    <>
      <h2>Reschedule requests</h2>
      <Result query={requests} empty="No pending requests.">
        {(rows) =>
          rows.map((r) => (
            <div className="box sp-row spread" key={r.bookingId}>
              <Link to={'/admin/bookings/' + r.bookingId}>
                {r.eventName} · {r.referenceNo}
              </Link>
              {date(r.currentEventDate)} → {date(r.requestedDate)}
              {['approve', 'reject'].map((a) => (
                <Button
                  key={a}
                  confirm={label(a) + ' this date change?'}
                  action={() => mutate('admin/bookings/' + r.bookingId + '/reschedule/' + a)}
                >
                  {label(a)}
                </Button>
              ))}
            </div>
          ))
        }
      </Result>
      <h2>Bookings</h2>
      <Records
        path="admin/bookings"
        filters="status"
        dateKey="eventDate"
        cols="referenceNo eventName customerName eventDate city totalAmount status"
        actions={(r) => (
          <Link className="btn btn-outline" to={'/admin/bookings/' + r.id}>
            Open
          </Link>
        )}
      />
    </>
  )
}
export function BookingDatabase() {
  const [filter, set] = useState<Record<string, string>>({ page: '0', sort: 'eventDate', dir: 'desc' })
  const suffix = '?' + new URLSearchParams(filter),
    query = useData<Page<Booking>>('admin/bookings/page' + suffix)
  const update = (fields: Record<string, string>) => set({ ...filter, page: '0', ...fields })
  return (
    <>
      <div className="sp-row">
        <input
          className="grow"
          type="search"
          aria-label="Search bookings"
          placeholder="Customer, event, reference or city"
          onChange={(e) => update({ search: e.target.value })}
        />
        <select aria-label="Booking status" onChange={(e) => update({ status: e.target.value })}>
          <option value="">All statuses</option>
          {states.map((s) => (
            <option key={s} value={s}>
              {label(s)}
            </option>
          ))}
        </select>
        {['from', 'to'].map((k) => (
          <label key={k}>
            {label(k)}
            <input type="date" onChange={(e) => update({ [k]: e.target.value })} />
          </label>
        ))}
        <Button action={() => download('admin/bookings/export' + suffix, 'Bookings.csv')}>
          Export CSV
        </Button>
      </div>
      <Result query={query}>
        {(page) => (
          <>
            <div className="scroller">
              <table>
                <thead>
                  <tr>
                    {[
                      'referenceNo',
                      'eventName',
                      'eventDate',
                      'customerName',
                      'city',
                      'totalAmount',
                      'status',
                    ].map((k) => (
                      <th key={k}>
                        <button
                          onClick={() => update({ sort: k, dir: filter.dir === 'asc' ? 'desc' : 'asc' })}
                        >
                          {label(k)} {filter.sort === k ? (filter.dir === 'asc' ? '↑' : '↓') : ''}
                        </button>
                      </th>
                    ))}
                    <th>Manage</th>
                  </tr>
                </thead>
                <tbody>
                  {page.content.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <Link to={'/admin/bookings/' + b.id}>{b.referenceNo}</Link>
                      </td>
                      <td>{b.eventName}</td>
                      <td>{date(b.eventDate)}</td>
                      <td>{b.customerName}</td>
                      <td>{b.city}</td>
                      <td>{price(b.totalAmount, 2)}</td>
                      <td>
                        <Status value={b.status} />
                      </td>
                      <td>
                        <div className="sp-row">
                          <Edit
                            title="Edit"
                            row={{ ...b } as Row}
                            path={'admin/bookings/' + b.id}
                            fields={[
                              'eventName',
                              'eventType',
                              'eventDate:date',
                              'venueName?',
                              'venueAddress?',
                              'city',
                              'totalAmount:number',
                              'advancePaid:number',
                              ['status', states],
                              'deliveryDriveLink?:url',
                            ]}
                          />
                          <Delete timed path={'admin/bookings/' + b.id} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={page.page}
              pages={page.totalPages}
              count={page.totalElements}
              go={(p) => update({ page: String(p) })}
            />
          </>
        )}
      </Result>
    </>
  )
}
