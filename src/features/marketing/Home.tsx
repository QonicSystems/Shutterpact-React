import { Link } from 'react-router'
import { Featured, Reviews } from '../catalog/Catalog'
import { Counter } from '../../components/ui'
export default function Home() {
  return (
    <main className="premium-home">
      <section className="ph-hero">
        <div className="ph-hero-content animate-in">
          <p className="eyebrow" style={{ color: 'var(--ph-accent)' }}>
            Every Click, A Promise Kept
          </p>
          <h1>
            Capturing <span>Moments</span>
            <br />
            With True Accountability
          </h1>
          <p className="lead">
            Experience high-end photography and cinematography backed by milestone payments, real-time
            tracking, and contract-enforced delivery.
          </p>
          <div className="actions">
            <Link className="btn btn-primary btn-large" to="/services">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M8 2v4" />
                <path d="M16 2v4" />
                <rect width="18" height="18" x="3" y="4" rx="2" />
                <path d="M3 10h18" />
              </svg>
              Book Your Shoot
            </Link>
            <Link className="btn btn-outline btn-large" to="/services">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
              Explore Catalogue
            </Link>
          </div>
        </div>
        <div className="ph-hero-media animate-in delay-1">
          <img src="/images/hero_wedding.png" alt="Premium Wedding Photography" />
        </div>
      </section>

      <div className="ph-stats-wrapper animate-in delay-2">
        <div className="ph-stats">
          <div>
            <Counter amount={2500} label="2,500+" />
            <span>Events Covered</span>
          </div>
          <div>
            <Counter amount={98} label="98%" />
            <span>On-Time Delivery</span>
          </div>
          <div>
            <Counter amount={0} label="₹0" />
            <span>Hidden Charges</span>
          </div>
          <div>
            <Counter amount={4.9} label="4.9/5" />
            <span>Client Rating</span>
          </div>
        </div>
      </div>

      <section className="ph-process">
        <div className="ph-section-header animate-in">
          <p className="eyebrow" style={{ color: 'var(--ph-accent)' }}>
            The Process
          </p>
          <h2>Seamless & Secure</h2>
        </div>
        <div className="ph-process-grid">
          <div className="ph-step-card animate-in">
            <div className="ph-step-number">01</div>
            <h3>Curate Services</h3>
            <p>Build a bespoke package from our verified photography and cinematography services.</p>
          </div>
          <div className="ph-step-card animate-in delay-1">
            <div className="ph-step-number">02</div>
            <h3>Secure Booking</h3>
            <p>Pay a 30% advance. The balance remains protected until final delivery is approved.</p>
          </div>
          <div className="ph-step-card animate-in delay-2">
            <div className="ph-step-number">03</div>
            <h3>Live Tracking</h3>
            <p>Monitor your project's milestones in real-time through your personalized dashboard.</p>
          </div>
          <div className="ph-step-card animate-in delay-3">
            <div className="ph-step-number">04</div>
            <h3>Approve & Download</h3>
            <p>Clear your balance and download high-resolution files after payment verification.</p>
          </div>
        </div>
      </section>

      <section className="ph-dark-feature">
        <div className="ph-dark-media animate-in">
          <img src="/images/cinema_rig.png" alt="High-End Cinematography Rig" />
        </div>
        <div className="ph-dark-content animate-in delay-1">
          <p className="eyebrow" style={{ color: 'var(--ph-accent)' }}>
            Cinematic Quality
          </p>
          <h2>
            Hollywood Gear.
            <br />
            Professional Crews.
          </h2>
          <p>
            We deploy state-of-the-art cinema cameras, premium lenses, and advanced lighting to ensure your
            memories are captured with breathtaking fidelity and depth.
          </p>
          <ul
            style={{
              listStyle: 'none',
              padding: '0',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              marginBottom: '40px',
            }}
          >
            <li style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '16px' }}>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="var(--ph-accent)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <strong>4K & 6K Cinematic Resolution</strong>
            </li>
            <li style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '16px' }}>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="var(--ph-accent)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <strong>Licensed Drone Operators</strong>
            </li>
            <li style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '16px' }}>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="var(--ph-accent)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <strong>Studio-Grade Sound Design</strong>
            </li>
          </ul>
          <Link
            className="btn btn-primary"
            to="/services"
            style={{
              padding: '12px 28px',
              borderRadius: '8px',
              fontWeight: '700',
              textTransform: 'uppercase',
              letterSpacing: '1px',
              display: 'inline-block',
            }}
          >
            Discover Services
          </Link>
        </div>
      </section>

      <section className="ph-services-section">
        <div className="ph-section-header animate-in">
          <p className="eyebrow" style={{ color: 'var(--ph-accent)' }}>
            Services
          </p>
          <h2>Featured Services</h2>
        </div>

        <Featured />
        <div style={{ textAlign: 'center', marginTop: '48px' }} className="animate-in">
          <Link className="btn btn-primary btn-large" to="/services">
            View Full Catalogue
          </Link>
        </div>
      </section>

      <section className="ph-services-section" id="testimonials-section" style={{ paddingTop: '24px' }}>
        <div className="ph-section-header animate-in">
          <p className="eyebrow" style={{ color: 'var(--ph-accent)' }}>
            Voices
          </p>
          <h2>What Clients Say</h2>
          <p
            style={{ maxWidth: '640px', margin: '12px auto 0', color: 'var(--ink-soft)', fontSize: '16px' }}
          >
            Real stories from clients across our service categories.
          </p>
        </div>
        <Reviews />
      </section>
    </main>
  )
}
