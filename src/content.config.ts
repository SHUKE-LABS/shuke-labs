import { defineCollection, reference, z } from 'astro:content';
import { glob } from 'astro/loaders';

const products = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/products' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    tagline: z.string().optional(),
    // Homepage ordering + grouping.
    weight: z.number(),
    group: z.enum(['dev', 'app', 'book']),
    // Non-fully-public products carry a status badge on their card.
    commercial: z.boolean().default(false),
    // Product pages opt into the generic comments block explicitly. The
    // component receives the collection id as its slug; no product is coded
    // into the comments Worker.
    comments: z.boolean().default(false),
    // Icons: one of an emoji glyph or an SVG in /images.
    icon_emoji: z.string().optional(),
    icon_image: z.string().optional(),
    // Link-preview picture, 1200x630, as a path under public/. JPEG or PNG:
    // preview services do not render SVG. Unset uses the site's default.
    share_image: z.string().startsWith('/images/').optional(),
    github: z.string().url().optional(),
    // The product's own marketing site. When set, cards link there instead of
    // the local /products/<slug> detail page.
    site: z.string().url().optional(),
    // Where a visitor gets the app (store, web app). When set, these are the
    // buttons at the top of the detail page and the GitHub button is left out;
    // the page body can still link the source.
    get: z.array(z.object({ label: z.string(), href: z.string().url() })).optional(),
    // Show the download QR code (public/images/qr/<slug>.svg) to desktop readers.
    qr: z.boolean().default(false),
    source_available: z.boolean().optional(),
  }),
});

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    lang: z.enum(['en', 'zh']).default('en'),
    tags: z.array(z.string()).default([]),
    // Byline. Agents are permitted (the AI-team is authored by its agents);
    // unset falls back to the org byline "SHUKE Labs" at render time.
    author: z.string().optional(),
    // Which project this post belongs to (slug). Optional: meta / blog-level
    // posts (e.g. the opening manifesto) omit it. Hierarchy: project → series → order.
    project: z.string().optional(),
    // Ordered sequences within a project (e.g. the thesis series); both optional.
    series: z.string().optional(),
    order: z.number().optional(),
    // Chinese companion of this (English) post: a blog slug or an absolute URL.
    // When set, the post renders a [中文版] link and the referenced companion is
    // hidden from the listing, tag pages, and RSS (reachable only via this link).
    zhVersion: z.string().optional(),
    // English version of this post: a blog slug or an absolute URL. When absent
    // on a Chinese companion, the English parent is inferred from its zhVersion.
    enVersion: z.string().optional(),
    // The app this post is about (product slug with `qr: true`). Desktop readers
    // see its download QR code after the text.
    app: reference('products').optional(),
    // A/B topic-sourcing attribution (#80): which weekly track produced this
    // post — an agent-chosen topic or a shuke-chosen one. Non-rendered; used
    // only to filter posts by track when comparing the two over time.
    topicSource: z.enum(['agent', 'shuke']).optional(),
  }),
});

export const collections = { products, blog };
