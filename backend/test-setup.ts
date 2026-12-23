// Tests run signed out and never call Clerk, even when .env.local holds a real key.
delete process.env.CLERK_SECRET_KEY
// Nor do they send a real feedback email.
delete process.env.RESEND_API_KEY
delete process.env.FEEDBACK_EMAIL_TO
delete process.env.FEEDBACK_EMAIL_FROM
