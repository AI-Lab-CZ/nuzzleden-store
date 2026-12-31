// NuzzleDen Storefront Configuration
window.NUZZLEDEN_CONFIG = {
  brandName: "NuzzleDen",
  tagline: "Soft Architecture for Modern Pets",
  contactEmail: "wholesale@nuzzleden.com",
  supportEmail: "hello@nuzzleden.com",
  whatsappNumber: "8619865298987", // +86 198 6529 8987 for instant 1-click B2B & retail WhatsApp
  whatsappDisplay: "+86 198 6529 8987",
  // Silent backend order-capture webhooks (zero server cost, notifies wholesale@nuzzleden.com instantly)
  web3formsAccessKey: "58596a55-0f30-450b-9147-9d16be4c9d52",
  formspreeEndpoint: "",
  // Optional: Stripe Payment Link URL once connected
  stripeRetailCheckoutUrl: "",
  stripeSampleBoxUrl: "",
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
