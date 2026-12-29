export default function Privacy() {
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
        <h1>Privacy Policy</h1>
        <p>Last updated: May 2026</p>

        <h2>1. Information We Collect</h2>
        <p>
          When you use ShutterPact to book services or create an account, we may collect personal
          information including your name, email address, phone number, billing information, event
          locations, and details about your event. We also collect the digital media (photos and videos)
          captured during our contracted services.
        </p>

        <h2>2. How We Use Your Information</h2>
        <p>
          Your information is used to: process bookings, schedule shoots, communicate milestone updates,
          process payments, and deliver final digital assets. With your consent, or as outlined in our Terms
          of Service, we may use media from your event in our portfolio, website, and social media for
          marketing purposes.
        </p>

        <h2>3. Data Storage and Security</h2>
        <p>
          We implement industry-standard security measures to protect your personal information and event
          media. Deliverables are securely hosted on Google Drive and our internal servers. Access to your
          raw and edited files is restricted to the ShutterPact team assigned to your project.
        </p>

        <h2>4. Sharing of Information</h2>
        <p>
          We do not sell or rent your personal information to third parties. We may share information with
          trusted third-party service providers who assist us in operating our platform, processing payments
          (e.g., Stripe, Razorpay), or delivering content (e.g., Google Workspace), provided they agree to
          keep this information confidential.
        </p>

        <h2>5. Cookies and Tracking</h2>
        <p>
          Our application uses cookies to maintain your session (such as when you log in to your dashboard)
          and to gather basic analytics on how our site is used. You can choose to disable cookies through
          your browser settings, though this may affect the functionality of your ShutterPact dashboard.
        </p>

        <h2>6. Your Rights</h2>
        <p>
          You have the right to access, correct, or request the deletion of your personal data stored on our
          platform. Please note that we may need to retain certain information for legal or administrative
          purposes, such as transaction records.
        </p>
      </section>
    </main>
  )
}
