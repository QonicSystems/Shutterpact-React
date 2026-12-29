export default function Refund() {
  return (
    <main>
      <section className="legal-content animate-in">
        <p
          className="eyebrow"
          style={{
            color: 'var(--primary)',
            letterSpacing: '4px',
            textTransform: 'uppercase',
            fontWeight: '800',
            fontSize: '11.5px',
            marginBottom: '12px',
            display: 'inline-block',
          }}
        >
          Legal
        </p>
        <h1>Refund & Cancellation Policy</h1>
        <p>Last updated: May 2026</p>

        <h2>1. Retainer and Booking Advances</h2>
        <p>
          To secure a date and team for your event, a non-refundable retainer (booking advance) is required.
          This fee covers initial consultation, administrative setup, and guarantees that ShutterPact turns
          down other potential clients for your reserved date. Therefore, the retainer is strictly
          non-refundable under all circumstances initiated by the client.
        </p>

        <h2>2. Cancellations by the Client</h2>
        <p>
          If you need to cancel your booking entirely, the following structure applies:
          <br />- <strong>More than 60 days before the event:</strong> You forfeit the retainer, but no
          further payments are required.
          <br />- <strong>30 to 60 days before the event:</strong> You are responsible for 50% of the total
          contracted amount.
          <br />- <strong>Less than 30 days before the event:</strong> You are responsible for 100% of the
          total contracted amount, as it is highly unlikely we can re-book the date.
        </p>

        <h2>3. Rescheduling</h2>
        <p>
          If you need to reschedule your event, we will do our best to accommodate the new date, subject to
          our team's availability. Rescheduling requests must be made in writing at least 30 days prior to
          the original date. A rescheduling fee may apply, and the original retainer will be transferred to
          the new date. If we are unavailable on your new date, it will be treated as a cancellation.
        </p>

        <h2>4. Deliverables and Re-edits</h2>
        <p>
          Photography and cinematography are subjective art forms. We do not offer refunds based on
          subjective dissatisfaction with the final deliverables. However, our milestone process includes
          review stages, and we will gladly perform re-edits as specified in your contract (typically up to
          two rounds of minor revisions for video content).
        </p>

        <h2>5. Cancellations by ShutterPact</h2>
        <p>
          In the highly unlikely event that ShutterPact must cancel your booking due to extreme unforeseen
          circumstances and cannot find a suitable replacement team, you will receive a 100% full refund of
          all moneys paid, including the retainer.
        </p>
      </section>
    </main>
  )
}
