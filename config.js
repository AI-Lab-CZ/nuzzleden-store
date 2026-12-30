// NuzzleDen Storefront Configuration
// Plug in your live payment & lead-capture endpoints once accounts are active.
window.NUZZLEDEN_CONFIG = {
  brandName: "NuzzleDen",
  tagline: "Soft Architecture for Modern Pets",
  contactEmail: "wholesale@nuzzleden.com", // Replace with your active business email
  supportEmail: "hello@nuzzleden.com",
  whatsappNumber: "", // Optional: e.g. "8613800138000" (digits only) for 1-click B2B WhatsApp quote
  // Optional: Formspree endpoint (https://formspree.io/f/xxxxxxx) to receive instant email leads & orders
  formspreeEndpoint: "",
  // Optional: Stripe Payment Link URL for instant retail / sample-box card checkout
  stripeRetailCheckoutUrl: "",
  stripeSampleBoxUrl: "",
  // Free shipping threshold in USD for DTC retail orders
  freeShippingThresholdUsd: 65,
  flatShippingUsd: 8.95,
  bundleDiscountPct: 20,
  sampleBoxPriceUsd: 99,
  currencies: {
    USD: { symbol: "$", rate: 1.0, label: "USD $" },
    GBP: { symbol: "£", rate: 0.79, label: "GBP £" },
    EUR: { symbol: "€", rate: 0.92, label: "EUR €" },
    AUD: { symbol: "A$", rate: 1.54, label: "AUD A$" },
    CAD: { symbol: "C$", rate: 1.38, label: "CAD C$" },
  },
};
