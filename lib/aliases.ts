import { normaliseName } from "./parse.ts";

/**
 * Site Health shows the name in a plugin's own file ("Yoast SEO"), while
 * WordPress.org lists a longer title ("Yoast SEO – Advanced SEO with…").
 * These are popular plugins whose two names differ. Every slug was checked
 * against the live directory or vulnerability data on December 26, 2026.
 */
const NAMES: Record<string, string[]> = {
  "advanced-custom-fields": ["Advanced Custom Fields", "Advanced Custom Fields (ACF)", "ACF"],
  "advanced-custom-fields-pro": ["Advanced Custom Fields PRO", "ACF PRO"],
  akismet: ["Akismet", "Akismet Anti-Spam"],
  "all-in-one-seo-pack": ["All in One SEO", "All in One SEO Pack"],
  "all-in-one-wp-migration": ["All-in-One WP Migration"],
  "astra-sites": ["Starter Templates"],
  "better-wp-security": ["Kadence Security Basic", "Solid Security Basic", "iThemes Security"],
  "complianz-gdpr": ["Complianz | GDPR/CCPA Cookie Consent", "Complianz"],
  "coming-soon": ["Coming Soon Page, Maintenance Mode & Landing Pages by SeedProd", "Website Builder by SeedProd", "SeedProd"],
  "cookie-law-info": ["CookieYes | GDPR Cookie Consent", "CookieYes"],
  duplicator: ["Duplicator"],
  elementor: ["Elementor"],
  "elementor-pro": ["Elementor Pro"],
  "elementskit-lite": ["ElementsKit Lite"],
  "essential-addons-for-elementor-lite": ["Essential Addons for Elementor"],
  fluentform: ["Fluent Forms"],
  forminator: ["Forminator"],
  give: ["GiveWP", "Give - Donation Plugin"],
  "google-analytics-for-wordpress": ["Google Analytics for WordPress by MonsterInsights", "MonsterInsights"],
  "google-site-kit": ["Site Kit by Google"],
  "header-footer-elementor": ["Ultimate Addons for Elementor (UAE)", "Elementor Header & Footer Builder"],
  "insert-headers-and-footers": ["WPCode Lite"],
  jetpack: ["Jetpack"],
  js_composer: ["WPBakery Page Builder"],
  learnpress: ["LearnPress"],
  "limit-login-attempts-reloaded": ["Limit Login Attempts Reloaded"],
  "mailchimp-for-wp": ["MC4WP: Mailchimp for WordPress", "Mailchimp for WordPress"],
  "ninja-forms": ["Ninja Forms"],
  "popup-maker": ["Popup Maker"],
  "really-simple-ssl": ["Really Simple Security", "Really Simple SSL"],
  revslider: ["Slider Revolution"],
  "royal-elementor-addons": ["Royal Elementor Addons"],
  "sg-cachepress": ["Speed Optimizer", "SiteGround Optimizer"],
  "seo-by-rank-math": ["Rank Math SEO", "Rank Math"],
  "sucuri-scanner": ["Sucuri Security - Auditing, Malware Scanner and Hardening", "Sucuri Security"],
  tablepress: ["TablePress"],
  "ultimate-member": ["Ultimate Member"],
  updraftplus: ["UpdraftPlus - Backup/Restore", "UpdraftPlus"],
  wordfence: ["Wordfence Security", "Wordfence"],
  "webp-converter-for-media": ["Converter for Media"],
  "woocommerce-gateway-stripe": ["WooCommerce Stripe Gateway"],
  "woocommerce-payments": ["WooPayments"],
  "wordpress-seo": ["Yoast SEO"],
  "wp-fastest-cache": ["WP Fastest Cache"],
  "wp-file-manager": ["WP File Manager"],
  "wp-mail-smtp": ["WP Mail SMTP"],
  "wp-optimize": ["WP-Optimize - Clean, Compress, Cache", "WP-Optimize"],
  "wp-smushit": ["Smush"],
  "wpforms-lite": ["WPForms Lite"],
};

const BY_NAME = new Map(
  Object.entries(NAMES).flatMap(([slug, names]) => names.map((n) => [normaliseName(n), slug] as const)),
);

export const aliasSlug = (name: string): string | null => BY_NAME.get(normaliseName(name)) ?? null;
/** A free and a paid plugin both use these names, so only the slug can settle it. */
export const AMBIGUOUS = new Set(["ultimate addons for elementor"]);
export const ALIASES = NAMES;
