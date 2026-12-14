// Site-wide runtime constants baked into the static build.

// Base URL of the standalone like-counter Worker (issue #93). One endpoint for
// both prod and beta; the Worker isolates their counts by request Origin (#97),
// so no second URL is needed. See docs/like-counter.md and the worker/ directory.
export const LIKE_ENDPOINT = 'https://like.shukelabs.com';

// Base URL of the standalone idea-submission intake Worker (issue #14). One
// endpoint for both prod and beta; the Worker gates /submit by request Origin.
// See docs/idea-intake.md and the worker-ideas/ directory.
export const IDEAS_ENDPOINT = 'https://ideas.shukelabs.com';

// Base URL of the generic product-comments Worker. The component passes the
// product slug separately, so Ferry and future product pages share one API and
// one D1 store. See worker-comments/README.md.
export const COMMENTS_ENDPOINT = 'https://comments.shukelabs.com';

// Public Cloudflare Turnstile site key shared by the idea and comments forms.
// Public by design (it ships in the page); the matching secret lives only in
// the relevant Worker. See worker-ideas/README.md and
// worker-comments/README.md.
export const TURNSTILE_SITE_KEY = '0x4AAAAAAD7iom2Bux_HyhLA';

// Feature flag for the public idea-submission form. Stays false until the
// Worker + Turnstile keys are provisioned and the audit ticket (#100) is live,
// so the form never ships in a broken (no-verdict, no-key) state.
export const IDEA_SUBMISSION_ENABLED = true;
