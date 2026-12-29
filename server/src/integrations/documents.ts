import PDFDocument from 'pdfkit'
import { DateTime } from 'luxon'
import { Decimal } from 'decimal.js'
import { byId, today, type Booking } from '../db'
import { lines } from '../modules/booking/core'
import { terms, offerTerms } from './terms'
import { get, root } from '../config/env'
export function calendarFile(b: Booking) {
  const d = DateTime.fromISO(b.event_date)
  const safe = (s: string) => s.replace(/([\\,;])/g, '\\$1').replace(/\r?\n/g, '\\n')
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ShutterPact//Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + b.reference_no + '@shutterpact',
    'DTSTAMP:' + DateTime.utc().toFormat("yyyyMMdd'T'HHmmss'Z'"),
    'DTSTART;VALUE=DATE:' + d.toFormat('yyyyMMdd'),
    'DTEND;VALUE=DATE:' + d.plus({ days: 1 }).toFormat('yyyyMMdd'),
    'SUMMARY:' + safe('ShutterPact: ' + b.event_name) + ' (' + b.reference_no + ')',
    'LOCATION:' + safe(b.city || ''),
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}
export async function document(kind: string, id: string) {
  const pdf = new PDFDocument({ size: 'A4', margin: 48 })
  const bytes: Buffer[] = []
  const finished = new Promise<Buffer>((resolve, reject) => {
    pdf
      .on('data', (chunk: Buffer) => bytes.push(chunk))
      .on('end', () => resolve(Buffer.concat(bytes)))
      .on('error', reject)
  })
  function section(text: string) {
    if (pdf.y > 700) pdf.addPage()
    pdf.moveDown(0.8).fillColor('#7024ce').font('Helvetica-Bold').fontSize(13).text(text).moveDown(0.5)
  }
  function para(text: string) {
    pdf.fillColor('#343043').font('Helvetica').fontSize(10).text(text, { lineGap: 3 }).moveDown(0.55)
  }
  pdf.rect(48, 90, 499, 2).fill(pdf.linearGradient(48, 90, 547, 90).stop(0, '#7123f0').stop(1, '#ed216c'))
  pdf.image(root + '/resources/brand/logo.png', 48, 31, { width: 185 })
  pdf
    .font('Helvetica')
    .fontSize(12)
    .fillColor('#191823')
    .text(
      kind === 'offer' ? 'EMPLOYMENT OFFER' : kind === 'contract' ? 'SERVICE AGREEMENT' : 'GST INVOICE',
      320,
      42,
      { align: 'right' },
    )
  pdf.x = 48
  pdf.y = 110
  if (kind === 'offer') {
    const staff = await byId('employee_profile', id),
      u = await byId('users', staff.user_id)
    section('Dear ' + u.name + ',')
    para(
      'We are pleased to offer you the position of ' +
        staff.designation +
        ' at ShutterPact Private Limited.',
    )
    for (const [heading, bullets] of Object.entries(offerTerms)) {
      section(heading)
      if (heading.startsWith('1.'))
        para(
          'Joining date ' +
            staff.joined_at?.slice(0, 10) +
            ' • ' +
            (u.city || 'Noida, UP') +
            ' • Six months probation',
        )
      if (heading.startsWith('2.')) {
        const base = new Decimal(staff.salary || 0)
        for (const [name, percent] of Object.entries({
          'Basic salary': 40,
          HRA: 20,
          Conveyance: 10,
          Medical: 5,
          LTA: 5,
          'Special allowance': 20,
          'Total CTC': 100,
        })) {
          const amount = base.mul(percent).div(100)
          para(
            name +
              '     INR ' +
              amount.toFixed(2) +
              ' annually     INR ' +
              amount.div(12).toFixed(2) +
              ' monthly',
          )
        }
      }
      if (heading.startsWith('6.'))
        para('During your employment and for two years thereafter, you agree to the following.')
      bullets.forEach(para)
      if (heading.startsWith('8.'))
        para(
          'Aadhaar Card, PAN Card, educational certificates, bank details, two passport photos and portfolio link.',
        )
      if (heading.startsWith('9.'))
        para(
          'Sign and return the letter to hr@shutterpact.in or the Noida office by ' +
            DateTime.fromISO(today()).plus({ days: 7 }).toISODate() +
            '. Sign in with ' +
            u.email +
            ' and the temporary password in the accompanying email.',
        )
    }
    if (pdf.y > 645) pdf.addPage()
    pdf.image(root + '/resources/pdf/founder-signature.png', { fit: [145, 55] })
    para('Authorized signatory                                    Employee acceptance __________________')
  } else {
    const b = await byId('booking', id)
    section(b.reference_no + '   /   ' + (b.created_at?.slice(0, 10) || today()))
    para([b.customer_name, b.customer_email, b.customer_phone].filter(Boolean).join(' • '))
    para([b.event_name, b.event_date, b.venue_name, b.venue_address, b.city].filter(Boolean).join(' • '))
    const total = new Decimal(b.total_amount)
    if (kind === 'contract') {
      para('Total INR ' + total.toFixed(2) + '    Paid INR ' + b.advance_paid)
      section('Agreement terms')
      terms.forEach((term, i) => para(i + 1 + '. ' + term))
      section('Acceptance')
      if (b.contract_signature) {
        pdf.image(Buffer.from(b.contract_signature.split(',')[1], 'base64'), { fit: [200, 70] })
        para(b.contract_signer_name + ' • ' + b.contract_signed_at)
      } else para('Awaiting signature')
    } else {
      para(
        [get('STUDIO_ADDRESS'), get('STUDIO_GSTIN') && 'GSTIN ' + get('STUDIO_GSTIN'), get('MAIL_USERNAME')]
          .filter(Boolean)
          .join(' • '),
      )
      section('Services')
      let base = new Decimal(0)
      for (const l of await lines(id)) {
        const amount = new Decimal(l.price).mul(l.quantity)
        para(l.service_name + '   ' + l.quantity + ' × INR ' + l.price + '      INR ' + amount.toFixed(2))
        base = base.plus(amount)
      }
      const net = total.div('1.18')
      para('Service total INR ' + base.toFixed(2) + '    Discount INR ' + base.minus(net).toFixed(2))
      const tax = net.mul('.09').toFixed(2)
      para('Taxable amount INR ' + net.toFixed(2) + '    CGST 9% INR ' + tax + '    SGST 9% INR ' + tax)
      section('Total INR ' + total.toFixed(2))
      para('Paid INR ' + b.advance_paid + '    Outstanding INR ' + total.minus(b.advance_paid).toFixed(2))
    }
  }
  pdf.end()
  return finished
}
