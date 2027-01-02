(function () {
  "use strict";

  const CFG = window.NUZZLEDEN_CONFIG;
  const DATA = window.NUZZLEDEN_CATALOG;
  const FAMILIES = DATA.families;

  // Application State
  const state = {
    mode: new URLSearchParams(window.location.search).get("mode") === "wholesale" ? "wholesale" : "retail",
    currency: "USD",
    units: "imperial", // imperial | metric
    scope: "curated", // curated (tier 1 & 2) | all (55)
    incoterm: "ddp", // ddp | fob (for wholesale display)
    category: "All",
    collection: null,
    search: "",
    sort: "featured",
    retailCart: JSON.parse(localStorage.getItem("nd_retail_cart") || "[]"),
    wsCart: JSON.parse(localStorage.getItem("nd_ws_cart") || "[]"),
    activeModalFamilyId: null,
    activeModalColor: null,
    activeModalSize: null,
  };

  // DOM helpers
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function fmtMoney(usd, decimals = 2) {
    const cur = CFG.currencies[state.currency] || CFG.currencies.USD;
    const val = usd * cur.rate;
    const fixed = decimals === 0 && Math.abs(val - Math.round(val)) < 0.01 ? Math.round(val).toString() : val.toFixed(decimals);
    return `${cur.symbol}${fixed}`;
  }

  function fmtPriceRange(minUsd, maxUsd, decimals = 0) {
    if (Math.abs(minUsd - maxUsd) < 0.01) return fmtMoney(minUsd, decimals);
    return `${fmtMoney(minUsd, decimals)}–${fmtMoney(maxUsd, decimals)}`;
  }

  function fmtWeight(g) {
    if (state.units === "metric") return `${Math.round(g)} g`;
    const lb = g / 453.592;
    return lb < 1 ? `${(g / 28.3495).toFixed(1)} oz` : `${lb.toFixed(2)} lbs`;
  }

  function fmtDims(v) {
    if (state.units === "metric") return `${v.dims_cm} cm`;
    return v.dims_display;
  }

  function showToast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  function saveCarts() {
    localStorage.setItem("nd_retail_cart", JSON.stringify(state.retailCart));
    localStorage.setItem("nd_ws_cart", JSON.stringify(state.wsCart));
    updateHeaderCounts();
  }

  function updateHeaderCounts() {
    const countEl = $("#bagCount");
    const labelEl = $("#bagBtnLabel");
    if (state.mode === "wholesale") {
      const totalCtns = state.wsCart.reduce((acc, i) => acc + i.cartons, 0);
      labelEl.textContent = "Quote";
      countEl.textContent = totalCtns;
      countEl.classList.add("sage");
    } else {
      const totalQty = state.retailCart.reduce((acc, i) => acc + i.qty, 0);
      labelEl.textContent = "Bag";
      countEl.textContent = totalQty;
      countEl.classList.remove("sage");
    }
  }

  // ==================== MODE SWITCHING ====================
  function setMode(mode) {
    state.mode = mode;
    const url = new URL(window.location.href);
    if (mode === "wholesale") url.searchParams.set("mode", "wholesale");
    else url.searchParams.delete("mode");
    window.history.replaceState({}, "", url);

    $$(".mode-switch .mode-btn[data-mode]").forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    const isWs = mode === "wholesale";
    $("#retailHeroSection").classList.toggle("hidden", isWs);
    $("#wholesaleHeroSection").classList.toggle("hidden", !isWs);
    $("#wholesaleTiersSection").classList.toggle("hidden", !isWs);
    $("#incotermSwitch").classList.toggle("hidden", !isWs);

    $("#announcementBar").innerHTML = isWs
      ? `<strong>B2B Wholesale Portal Active</strong> &middot; 58%&ndash;62% Retailer Margins &middot; 1-Carton MOQ &middot; Door-to-Door Sea DDP <a id="switchRetailTop">Switch to Retail Store &rarr;</a>`
      : `<strong>Free Worldwide Tracked Shipping</strong> on orders over ${fmtMoney(CFG.freeShippingThresholdUsd, 0)} &middot; Save 20% when bundling any bed + calming pillow <a id="switchWholesaleTop">Pet Boutique or Cat Cafe? Access 60%-Margin Wholesale &rarr;</a>`;

    if (isWs) {
      $("#switchRetailTop")?.addEventListener("click", () => setMode("retail"));
      $("#catalogHeading").textContent = "Wholesale Trade Catalog";
      $("#catalogSub").textContent = "Select any design to inspect carton specs, CBM, and add cartons to your live Proforma Quote.";
    } else {
      $("#switchWholesaleTop")?.addEventListener("click", () => setMode("wholesale"));
      $("#catalogHeading").textContent = "Signature Collection";
      $("#catalogSub").textContent = `Showing ${FAMILIES.filter((f) => f.tier <= 2).length} curated boutique & viral favorites — or switch to Full Catalog to explore all ${FAMILIES.length} designs (${DATA.brand.total_skus} SKUs).`;
    }

    updateHeaderCounts();
    renderCatalog();
  }

  // ==================== CATALOG RENDERING ====================
  function getFilteredFamilies() {
    let list = FAMILIES.slice();
    if (state.scope === "curated") {
      list = list.filter((f) => f.tier <= 2);
    }
    if (state.collection) {
      list = list.filter((f) => f.collection === state.collection);
    }
    if (state.category !== "All") {
      list = list.filter((f) => f.category === state.category);
    }
    if (state.search.trim()) {
      const q = state.search.trim().toLowerCase();
      list = list.filter((f) =>
        f.title.toLowerCase().includes(q) ||
        f.subtitle.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.material.toLowerCase().includes(q) ||
        f.colors.some((c) => c.color_en.toLowerCase().includes(q)) ||
        f.variants.some((v) => v.sku.toLowerCase().includes(q))
      );
    }

    if (state.sort === "price-asc") {
      list.sort((a, b) => (state.mode === "wholesale" ? a.ws_ddp_min - b.ws_ddp_min : a.price_min - b.price_min));
    } else if (state.sort === "price-desc") {
      list.sort((a, b) => (state.mode === "wholesale" ? b.ws_ddp_min - a.ws_ddp_min : b.price_min - a.price_min));
    } else if (state.sort === "lightweight") {
      list.sort((a, b) => a.variants[0].weight_g - b.variants[0].weight_g);
    } else {
      list.sort((a, b) => (b.bestseller ? 1 : 0) - (a.bestseller ? 1 : 0) || a.tier - b.tier);
    }
    return list;
  }

  function renderCatalog() {
    const grid = $("#productGrid");
    const notice = $("#activeFilterNotice");
    const list = getFilteredFamilies();

    if (state.collection) {
      notice.classList.remove("hidden");
      notice.innerHTML = `Filtered by collection: <strong>${state.collection}</strong> (${list.length} designs) &middot; <button class="btn btn-soft btn-sm" id="clearColBtn" style="padding:3px 10px;">Clear Filter</button>`;
      $("#clearColBtn")?.addEventListener("click", () => {
        state.collection = null;
        renderCatalog();
      });
    } else {
      notice.classList.add("hidden");
    }

    if (!list.length) {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:48px 16px;background:var(--surface);border-radius:14px;border:1px solid var(--border);">
        <h3 style="font-family:var(--font-serif);margin:0 0 8px;">No matching styles found</h3>
        <p style="color:var(--ink-muted);margin:0 0 16px;">Try clearing your search or switching to the Full Catalog (55 designs).</p>
        <button class="btn btn-primary btn-sm" id="resetFiltersBtn">Reset Filters</button>
      </div>`;
      $("#resetFiltersBtn")?.addEventListener("click", () => {
        state.category = "All";
        state.collection = null;
        state.search = "";
        state.scope = "all";
        $("#searchInput").value = "";
        syncFilterUI();
        renderCatalog();
      });
      return;
    }

    const isWs = state.mode === "wholesale";
    grid.innerHTML = list
      .map((f) => {
        const defaultColor = f.colors[0];
        const minWs = state.incoterm === "ddp" ? f.ws_ddp_min : f.ws_fob_min;
        const maxWs = state.incoterm === "ddp" ? f.ws_ddp_max : f.ws_fob_max;
        const ctnMin = Math.min(...f.variants.map((v) => v.carton_qty));
        const ctnMax = Math.max(...f.variants.map((v) => v.carton_qty));
        const ctnLabel = ctnMin === ctnMax ? `${ctnMin} pcs/ctn` : `${ctnMin}–${ctnMax} pcs/ctn`;

        const badges = [];
        if (isWs) {
          badges.push(`<span class="chip sage">${Math.round(f.retailer_margin_pct)}% Retail Margin</span>`);
          badges.push(`<span class="chip light">${ctnLabel}</span>`);
        } else {
          if (f.bestseller) badges.push(`<span class="chip accent">Bestseller</span>`);
          if (f.tier === 1) badges.push(`<span class="chip">Studio Edit</span>`);
          if (f.variants[0].weight_g <= 250) badges.push(`<span class="chip sage">Featherlight</span>`);
        }

        const swatchesHtml = f.colors
          .slice(0, 6)
          .map(
            (c, idx) =>
              `<button class="swatch ${idx === 0 ? "active" : ""}" style="background:${c.color_hex}" title="${c.color_en}" data-fid="${f.id}" data-img="${c.image}" data-color="${c.color_en}"></button>`
          )
          .join("") + (f.colors.length > 6 ? `<span style="font-size:11px;color:var(--ink-soft);">+${f.colors.length - 6}</span>` : "");

        const priceBlock = isWs
          ? `<div class="price-stack">
               <span class="price-main">${fmtPriceRange(minWs, maxWs, 2)} <small style="font-size:11px;font-weight:500;color:var(--ink-soft);">/${state.incoterm.toUpperCase()}</small></span>
               <span class="price-meta">MSRP ${fmtPriceRange(f.price_min, f.price_max, 0)}</span>
             </div>`
          : `<div class="price-stack">
               <span class="price-main">${fmtPriceRange(f.price_min, f.price_max, 0)}</span>
               <span class="price-meta">${f.sizes.length} Size${f.sizes.length > 1 ? "s" : ""} &middot; ${f.colors.length} Color${f.colors.length > 1 ? "s" : ""}</span>
             </div>`;

        return `
        <article class="product-card" data-fid="${f.id}">
          <div class="card-media" data-open-modal="${f.id}">
            <img src="${defaultColor.image}" alt="${f.title}" loading="lazy" />
            <div class="card-badges">${badges.join("")}</div>
          </div>
          <div class="card-body">
            <div class="card-cat">${f.category}</div>
            <h3 class="card-title" data-open-modal="${f.id}">${f.title}</h3>
            <p class="card-sub">${f.subtitle}</p>
            <div class="swatches">${swatchesHtml}</div>
            <div class="card-footer">
              ${priceBlock}
              <button class="btn ${isWs ? "btn-sage" : "btn-primary"} btn-sm" data-open-modal="${f.id}">${isWs ? "Add Carton" : "Select"}</button>
            </div>
          </div>
        </article>`;
      })
      .join("");

    // Bind swatch live image preview
    grid.querySelectorAll(".swatch").forEach((sw) => {
      sw.addEventListener("click", (e) => {
        e.stopPropagation();
        const card = sw.closest(".product-card");
        card.querySelector(".card-media img").src = sw.dataset.img;
        card.querySelectorAll(".swatch").forEach((s) => s.classList.remove("active"));
        sw.classList.add("active");
      });
    });

    // Bind modal open
    grid.querySelectorAll("[data-open-modal]").forEach((el) => {
      el.addEventListener("click", () => {
        const card = el.closest(".product-card");
        const activeSw = card?.querySelector(".swatch.active");
        openProductModal(el.dataset.openModal, activeSw?.dataset.color || null);
      });
    });
  }

  // ==================== PRODUCT DETAIL MODAL ====================
  function openProductModal(familyId, preferredColor = null) {
    const f = FAMILIES.find((x) => x.id === familyId);
    if (!f) return;
    state.activeModalFamilyId = familyId;
    state.activeModalColor = preferredColor || f.colors[0].color_en;
    const colorVariants = f.variants.filter((v) => v.color_en === state.activeModalColor);
    state.activeModalSize = colorVariants[0]?.size_code || f.variants[0].size_code;

    renderProductModal();
    $("#backdrop").classList.add("open");
    $("#productModal").classList.add("open");
  }

  function renderProductModal() {
    const f = FAMILIES.find((x) => x.id === state.activeModalFamilyId);
    if (!f) return;

    const colorVariants = f.variants.filter((v) => v.color_en === state.activeModalColor);
    let activeVar = colorVariants.find((v) => v.size_code === state.activeModalSize) || colorVariants[0] || f.variants[0];
    state.activeModalSize = activeVar.size_code;

    const isWs = state.mode === "wholesale";
    const activeColorObj = f.colors.find((c) => c.color_en === state.activeModalColor) || f.colors[0];

    // Upsell product for retail mode (DreamCloud U-Pillow or WiggleBug Catnip Toy)
    const upsellFam = f.category === "Pillows & Toys"
      ? FAMILIES.find((x) => x.id === "ND-010")
      : FAMILIES.find((x) => x.id === "ND-026");
    const upsellVar = upsellFam?.variants[0];

    const thumbsHtml = f.colors
      .map(
        (c) => `<button class="modal-thumb ${c.color_en === state.activeModalColor ? "active" : ""}" data-mcolor="${c.color_en}" title="${c.color_en}">
          <img src="${c.image}" alt="${c.color_en}" />
        </button>`
      )
      .join("");

    const sizesHtml = colorVariants
      .map(
        (v) => `<button class="size-btn ${v.size_code === activeVar.size_code ? "active" : ""}" data-msize="${v.size_code}">
          ${v.size_code}
        </button>`
      )
      .join("");

    const wsUnitPrice = state.incoterm === "ddp" ? activeVar.ws_ddp_usd : activeVar.ws_fob_usd;
    const ctnTotal = wsUnitPrice * activeVar.carton_qty;

    const pricingArea = isWs
      ? `<div style="display:flex;align-items:baseline;gap:12px;margin:10px 0 4px;">
           <span style="font-size:28px;font-weight:700;color:var(--sage);">${fmtMoney(wsUnitPrice, 2)}</span>
           <span style="font-size:13px;color:var(--ink-muted);">per unit (${state.incoterm === "ddp" ? "Sea DDP Door-to-Door" : "FOB China Port"})</span>
         </div>
         <div style="font-size:13px;color:var(--ink-muted);margin-bottom:14px;">
           Suggested MSRP: <strong>${fmtMoney(activeVar.price_usd, 0)}</strong> &middot;
           <strong style="color:var(--sage);">${Math.round(activeVar.retailer_margin_pct)}% Retailer Margin</strong> &middot;
           1 Carton (${activeVar.carton_qty} pcs) = <strong>${fmtMoney(ctnTotal, 2)}</strong>
         </div>`
      : `<div style="display:flex;align-items:baseline;gap:10px;margin:10px 0 4px;">
           <span style="font-size:28px;font-weight:700;">${fmtMoney(activeVar.price_usd, 0)}</span>
           <span class="price-compare" style="font-size:16px;">${fmtMoney(activeVar.compare_usd, 0)}</span>
           <span class="chip sage" style="margin-left:4px;">DDP Duties Included</span>
         </div>
         <div style="font-size:13px;color:var(--ink-muted);margin-bottom:14px;">
           Tracked Worldwide Delivery (7&ndash;12 days) &middot; Free over ${fmtMoney(CFG.freeShippingThresholdUsd, 0)}
         </div>`;

    const specsHtml = isWs
      ? `<div class="spec-box">
           <div class="spec-row"><span>SKU Reference</span><span>${activeVar.sku}</span></div>
           <div class="spec-row"><span>Product Dimensions</span><span>${fmtDims(activeVar)}</span></div>
           <div class="spec-row"><span>Unit Net Weight</span><span>${fmtWeight(activeVar.weight_g)}</span></div>
           <div class="spec-row"><span>Vacuum Pack / Carton Spec</span><span>${activeVar.carton_qty} pcs/ctn &middot; ${activeVar.carton_kg} kg &middot; ${activeVar.carton_cbm} CBM</span></div>
           <div class="spec-row"><span>Volume Discounts</span><span>3+ ctns: 8% Off &middot; 10+ ctns: 15% Off + Free Custom Tag</span></div>
         </div>`
      : `<div class="spec-box">
           <div class="spec-row"><span>Dimensions</span><span>${fmtDims(activeVar)}</span></div>
           <div class="spec-row"><span>Best For</span><span>${activeVar.pet_guide}</span></div>
           <div class="spec-row"><span>Material</span><span>${f.material}</span></div>
           <div class="spec-row"><span>Care</span><span>${f.care}</span></div>
         </div>`;

    const ctaBlock = isWs
      ? `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
           <div class="qty-ctrl" style="height:44px;padding:0 4px;">
             <button id="modalQtyMinus">&minus;</button>
             <span id="modalQtyVal">1</span>
             <button id="modalQtyPlus">+</button>
           </div>
           <button class="btn btn-sage" style="flex:1;" id="modalAddWsBtn">Add Carton(s) to Quote &mdash; ${fmtMoney(ctnTotal, 2)}</button>
         </div>`
      : `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
           <button class="btn btn-primary" style="flex:1;" id="modalAddRetailBtn">Add to Bag &mdash; ${fmtMoney(activeVar.price_usd, 0)}</button>
         </div>
         ${
           upsellFam && upsellVar
             ? `<div class="upsell-box">
                  <div style="font-size:12px;font-weight:700;color:var(--sage);text-transform:uppercase;letter-spacing:0.06em;">Complete the Nest &middot; Save 20%</div>
                  <div class="upsell-item">
                    <img src="${upsellFam.primary_image}" alt="${upsellFam.title}" />
                    <div style="flex:1;font-size:13px;">
                      <div style="font-weight:600;">${upsellFam.title}</div>
                      <div style="color:var(--ink-muted);">${fmtMoney(upsellVar.price_usd * 0.8, 2)} <span class="price-compare">${fmtMoney(upsellVar.price_usd, 0)}</span></div>
                    </div>
                    <button class="btn btn-sage btn-sm" id="modalAddUpsellBtn">+ Add</button>
                  </div>
                </div>`
             : ""
         }`;

    $("#productModalContent").innerHTML = `
      <div>
        <div class="modal-img-wrap">
          <img src="${activeColorObj.image}" alt="${f.title} - ${activeColorObj.color_en}" />
        </div>
        <div class="modal-thumbs">${thumbsHtml}</div>
      </div>
      <div>
        <div class="card-cat">${f.collection} &middot; ${f.category}</div>
        <h2 id="modalTitle" style="font-family:var(--font-serif);font-size:28px;margin:4px 0 6px;line-height:1.18;">${f.title}</h2>
        <p style="margin:0 0 8px;color:var(--ink-muted);font-size:14.5px;">${f.subtitle}</p>
        ${pricingArea}

        <div style="font-size:13px;font-weight:600;margin-bottom:6px;">Color: <span style="font-weight:400;color:var(--ink-muted);">${state.activeModalColor}</span></div>
        <div class="swatches" style="margin-bottom:14px;">
          ${f.colors
            .map(
              (c) => `<button class="swatch ${c.color_en === state.activeModalColor ? "active" : ""}" style="background:${c.color_hex};width:24px;height:24px;" data-mcolor="${c.color_en}" title="${c.color_en}"></button>`
            )
            .join("")}
        </div>

        <div style="font-size:13px;font-weight:600;">Size:</div>
        <div class="size-options">${sizesHtml}</div>

        ${ctaBlock}
        ${specsHtml}

        <ul style="margin:12px 0 0;padding-left:18px;font-size:13.5px;color:var(--ink-muted);display:grid;gap:6px;">
          ${f.highlights.map((h) => `<li>${h}</li>`).join("")}
        </ul>
      </div>
    `;

    // Bind color & size switches
    $$("#productModalContent [data-mcolor]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeModalColor = btn.dataset.mcolor;
        renderProductModal();
      });
    });
    $$("#productModalContent [data-msize]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeModalSize = btn.dataset.msize;
        renderProductModal();
      });
    });

    // Retail Add
    $("#modalAddRetailBtn")?.addEventListener("click", () => {
      addToRetailCart(f, activeVar, false);
      closeAllOverlays();
      openBagDrawer();
    });

    // Upsell Add
    $("#modalAddUpsellBtn")?.addEventListener("click", () => {
      addToRetailCart(f, activeVar, false);
      addToRetailCart(upsellFam, upsellVar, true);
      closeAllOverlays();
      openBagDrawer();
    });

    // Wholesale Add
    let wsQty = 1;
    $("#modalQtyMinus")?.addEventListener("click", () => {
      wsQty = Math.max(1, wsQty - 1);
      $("#modalQtyVal").textContent = wsQty;
      $("#modalAddWsBtn").textContent = `Add ${wsQty} Carton${wsQty > 1 ? "s" : ""} to Quote — ${fmtMoney(ctnTotal * wsQty, 2)}`;
    });
    $("#modalQtyPlus")?.addEventListener("click", () => {
      wsQty += 1;
      $("#modalQtyVal").textContent = wsQty;
      $("#modalAddWsBtn").textContent = `Add ${wsQty} Carton${wsQty > 1 ? "s" : ""} to Quote — ${fmtMoney(ctnTotal * wsQty, 2)}`;
    });
    $("#modalAddWsBtn")?.addEventListener("click", () => {
      addToWsCart(f, activeVar, wsQty);
      closeAllOverlays();
      openBagDrawer();
    });
  }

  // ==================== CART LOGIC ====================
  function addToRetailCart(family, variant, isBundleAddon = false) {
    const existing = state.retailCart.find((i) => i.sku === variant.sku);
    if (existing) {
      existing.qty += 1;
    } else {
      state.retailCart.push({
        sku: variant.sku,
        familyId: family.id,
        title: family.title,
        color: variant.color_en,
        size: variant.size_code,
        price_usd: variant.price_usd,
        image: variant.image,
        category: family.category,
        qty: 1,
        isBundleAddon,
      });
    }
    saveCarts();
    showToast(`Added ${family.title} (${variant.size_code}) to bag`);
  }

  function addToWsCart(family, variant, cartons = 1) {
    const existing = state.wsCart.find((i) => i.sku === variant.sku);
    if (existing) {
      existing.cartons += cartons;
    } else {
      state.wsCart.push({
        sku: variant.sku,
        familyId: family.id,
        title: family.title,
        color: variant.color_en,
        size: variant.size_code,
        ws_ddp_usd: variant.ws_ddp_usd,
        ws_fob_usd: variant.ws_fob_usd,
        msrp_usd: variant.price_usd,
        carton_qty: variant.carton_qty,
        carton_kg: variant.carton_kg,
        carton_cbm: variant.carton_cbm,
        image: variant.image,
        cartons,
        isSampleBox: false,
      });
    }
    saveCarts();
    showToast(`Added ${cartons} carton(s) of ${family.title} to quote`);
  }

  function addSampleBoxToQuote() {
    const existing = state.wsCart.find((i) => i.sku === "ND-SAMPLE-BOX-5");
    if (!existing) {
      state.wsCart.unshift({
        sku: "ND-SAMPLE-BOX-5",
        familyId: "SAMPLE",
        title: "Curated 5-Piece Buyer Sample Box (Air DDP)",
        color: "Assorted 5 Hero Beds",
        size: "5-Pc Pack",
        ws_ddp_usd: CFG.sampleBoxPriceUsd,
        ws_fob_usd: CFG.sampleBoxPriceUsd,
        msrp_usd: 196,
        carton_qty: 1,
        carton_kg: 3.8,
        carton_cbm: 0.045,
        image: "assets/products/XY284.jpg",
        cartons: 1,
        isSampleBox: true,
      });
      saveCarts();
    }
    if (state.mode !== "wholesale") setMode("wholesale");
    openBagDrawer();
    showToast("5-Piece Buyer Sample Box added to your quote");
  }

  function calcRetailTotals() {
    const subtotal = state.retailCart.reduce((acc, i) => acc + i.price_usd * i.qty, 0);
    // Bundle discount: 20% off Pillows & Toys when paired with any bed
    const hasBed = state.retailCart.some((i) => i.category !== "Pillows & Toys");
    const bundleSavings = hasBed
      ? state.retailCart
          .filter((i) => i.category === "Pillows & Toys")
          .reduce((acc, i) => acc + i.price_usd * i.qty * (CFG.bundleDiscountPct / 100), 0)
      : 0;
    const afterDiscount = Math.max(0, subtotal - bundleSavings);
    const shipping = afterDiscount === 0 || afterDiscount >= CFG.freeShippingThresholdUsd ? 0 : CFG.flatShippingUsd;
    const total = afterDiscount + shipping;
    return { subtotal, bundleSavings, shipping, total, remainingFree: Math.max(0, CFG.freeShippingThresholdUsd - afterDiscount) };
  }

  function calcWsTotals() {
    const nonSampleCartons = state.wsCart.filter((i) => !i.isSampleBox).reduce((acc, i) => acc + i.cartons, 0);
    const totalCartons = state.wsCart.reduce((acc, i) => acc + i.cartons, 0);
    const totalUnits = state.wsCart.reduce((acc, i) => acc + i.cartons * i.carton_qty, 0);
    const totalKg = state.wsCart.reduce((acc, i) => acc + i.cartons * i.carton_kg, 0);
    const totalCbm = state.wsCart.reduce((acc, i) => acc + i.cartons * i.carton_cbm, 0);

    const discountPct = nonSampleCartons >= 10 ? 15 : nonSampleCartons >= 3 ? 8 : 0;
    let goodsSubtotal = 0;
    let sampleSubtotal = 0;
    let estRetailValue = 0;

    state.wsCart.forEach((i) => {
      const unitP = state.incoterm === "ddp" ? i.ws_ddp_usd : i.ws_fob_usd;
      const lineTotal = unitP * i.carton_qty * i.cartons;
      if (i.isSampleBox) sampleSubtotal += lineTotal;
      else goodsSubtotal += lineTotal;
      estRetailValue += i.msrp_usd * i.carton_qty * i.cartons;
    });

    const discountUsd = goodsSubtotal * (discountPct / 100);
    const sampleCreditUsd = nonSampleCartons >= 3 && sampleSubtotal > 0 ? sampleSubtotal : 0;
    const grandTotal = goodsSubtotal - discountUsd + sampleSubtotal - sampleCreditUsd;

    return {
      totalCartons,
      nonSampleCartons,
      totalUnits,
      totalKg,
      totalCbm,
      discountPct,
      discountUsd,
      sampleCreditUsd,
      goodsSubtotal,
      sampleSubtotal,
      grandTotal,
      estRetailValue,
    };
  }

  // ==================== DRAWER RENDERING ====================
  function openBagDrawer() {
    renderBagDrawer();
    $("#backdrop").classList.add("open");
    $("#bagDrawer").classList.add("open");
  }

  function renderBagDrawer() {
    const isWs = state.mode === "wholesale";
    $("#drawerTitle").textContent = isWs ? "Wholesale Quote (RFQ)" : "Your Shopping Bag";
    const body = $("#drawerBody");
    const foot = $("#drawerFoot");

    if (!isWs) {
      if (!state.retailCart.length) {
        body.innerHTML = `<div style="text-align:center;padding:48px 12px;color:var(--ink-muted);">
          <p style="font-size:15px;margin:0 0 14px;">Your shopping bag is currently empty.</p>
          <button class="btn btn-primary btn-sm" id="emptyExploreBtn">Explore Bestsellers</button>
        </div>`;
        foot.innerHTML = "";
        $("#emptyExploreBtn")?.addEventListener("click", closeAllOverlays);
        return;
      }

      const t = calcRetailTotals();
      const pct = Math.min(100, ((CFG.freeShippingThresholdUsd - t.remainingFree) / CFG.freeShippingThresholdUsd) * 100);

      body.innerHTML = `
        <div class="shipping-meter">
          ${
            t.remainingFree > 0
              ? `Add <strong>${fmtMoney(t.remainingFree, 2)}</strong> more to unlock <strong>Free Worldwide DDP Shipping</strong>`
              : `<strong style="color:var(--sage);">&#10003; Free Worldwide Tracked DDP Shipping unlocked!</strong>`
          }
          <div class="meter-bar"><div class="meter-fill" style="width:${pct}%"></div></div>
        </div>
        ${state.retailCart
          .map(
            (i, idx) => `<div class="cart-item">
              <img src="${i.image}" alt="${i.title}" />
              <div style="flex:1;">
                <div style="font-weight:600;font-size:14px;">${i.title}</div>
                <div style="font-size:12px;color:var(--ink-muted);margin:2px 0 8px;">${i.color} &middot; Size ${i.size} &middot; ${i.sku}</div>
                <div style="display:flex;align-items:center;justify-content:space-between;">
                  <div class="qty-ctrl">
                    <button data-rdec="${idx}">&minus;</button>
                    <span>${i.qty}</span>
                    <button data-rinc="${idx}">+</button>
                  </div>
                  <strong>${fmtMoney(i.price_usd * i.qty, 2)}</strong>
                </div>
              </div>
            </div>`
          )
          .join("")}
      `;

      foot.innerHTML = `
        <div style="display:grid;gap:6px;font-size:14px;margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;"><span>Subtotal</span><span>${fmtMoney(t.subtotal, 2)}</span></div>
          ${t.bundleSavings > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--sage);"><span>Bundle Savings (20% off add-ons)</span><span>&minus;${fmtMoney(t.bundleSavings, 2)}</span></div>` : ""}
          <div style="display:flex;justify-content:space-between;"><span>DDP Tracked Shipping (Duties Paid)</span><span>${t.shipping === 0 ? "FREE" : fmtMoney(t.shipping, 2)}</span></div>
          <div style="display:flex;justify-content:space-between;font-size:17px;font-weight:700;padding-top:8px;border-top:1px solid var(--border);"><span>Total</span><span>${fmtMoney(t.total, 2)}</span></div>
        </div>
        <button class="btn btn-primary" style="width:100%;" id="proceedRetailCheckoutBtn">Proceed to Checkout &rarr;</button>
      `;

      body.querySelectorAll("[data-rdec]").forEach((b) =>
        b.addEventListener("click", () => {
          const i = Number(b.dataset.rdec);
          state.retailCart[i].qty -= 1;
          if (state.retailCart[i].qty <= 0) state.retailCart.splice(i, 1);
          saveCarts();
          renderBagDrawer();
        })
      );
      body.querySelectorAll("[data-rinc]").forEach((b) =>
        b.addEventListener("click", () => {
          state.retailCart[Number(b.dataset.rinc)].qty += 1;
          saveCarts();
          renderBagDrawer();
        })
      );
      $("#proceedRetailCheckoutBtn")?.addEventListener("click", openCheckoutModal);
    } else {
      // WHOLESALE QUOTE DRAWER
      if (!state.wsCart.length) {
        body.innerHTML = `<div style="text-align:center;padding:36px 12px;color:var(--ink-muted);">
          <p style="font-size:15px;margin:0 0 14px;">Your wholesale quote is empty.</p>
          <button class="btn btn-sage btn-sm" id="drawerQuickSampleBtn">Start with $99 5-Bed Sample Box</button>
        </div>`;
        foot.innerHTML = "";
        $("#drawerQuickSampleBtn")?.addEventListener("click", addSampleBoxToQuote);
        return;
      }

      const t = calcWsTotals();
      const nextTierMsg =
        t.nonSampleCartons < 3
          ? `Add <strong>${3 - t.nonSampleCartons} more carton(s)</strong> to unlock <strong>8% Volume Discount</strong>`
          : t.nonSampleCartons < 10
          ? `<strong style="color:var(--sage);">&#10003; 8% Volume Discount active!</strong> Add ${10 - t.nonSampleCartons} more carton(s) for 15% Off + Free Custom Woven Tags.`
          : `<strong style="color:var(--sage);">&#10003; Maximum 15% Tier + Free Custom Brand Tags unlocked!</strong>`;

      body.innerHTML = `
        <div class="shipping-meter">${nextTierMsg}</div>
        ${state.wsCart
          .map((i, idx) => {
            const unitP = state.incoterm === "ddp" ? i.ws_ddp_usd : i.ws_fob_usd;
            const lineTotal = unitP * i.carton_qty * i.cartons;
            return `<div class="cart-item">
              <img src="${i.image}" alt="${i.title}" />
              <div style="flex:1;">
                <div style="font-weight:600;font-size:14px;">${i.title}</div>
                <div style="font-size:12px;color:var(--ink-muted);margin:2px 0 6px;">${i.color} &middot; ${i.size} &middot; ${i.sku}</div>
                <div style="font-size:12px;color:var(--sage);margin-bottom:8px;">${fmtMoney(unitP, 2)}/pc &times; ${i.carton_qty} pcs/ctn</div>
                <div style="display:flex;align-items:center;justify-content:space-between;">
                  <div class="qty-ctrl">
                    <button data-wdec="${idx}">&minus;</button>
                    <span>${i.cartons}</span>
                    <button data-winc="${idx}">+</button>
                  </div>
                  <strong>${fmtMoney(lineTotal, 2)}</strong>
                </div>
              </div>
            </div>`;
          })
          .join("")}
      `;

      foot.innerHTML = `
        <div style="display:grid;gap:5px;font-size:13.5px;margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;"><span>Total Volume</span><span><strong>${t.totalCartons} ctns</strong> (${t.totalUnits} pcs &middot; ${t.totalCbm.toFixed(2)} CBM)</span></div>
          <div style="display:flex;justify-content:space-between;"><span>Estimated Retail Value (MSRP)</span><span style="color:var(--sage);font-weight:600;">${fmtMoney(t.estRetailValue, 0)}</span></div>
          ${t.discountUsd > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--sage);"><span>Volume Rebate (${t.discountPct}% Off)</span><span>&minus;${fmtMoney(t.discountUsd, 2)}</span></div>` : ""}
          ${t.sampleCreditUsd > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--sage);"><span>Sample Box 100% Credit</span><span>&minus;${fmtMoney(t.sampleCreditUsd, 2)}</span></div>` : ""}
          <div style="display:flex;justify-content:space-between;font-size:17px;font-weight:700;padding-top:8px;border-top:1px solid var(--border);"><span>Estimated ${state.incoterm.toUpperCase()} Total</span><span>${fmtMoney(t.grandTotal, 2)}</span></div>
        </div>
        <button class="btn btn-sage" style="width:100%;" id="proceedWsQuoteBtn">Generate Proforma Quote &amp; Submit &rarr;</button>
      `;

      body.querySelectorAll("[data-wdec]").forEach((b) =>
        b.addEventListener("click", () => {
          const i = Number(b.dataset.wdec);
          state.wsCart[i].cartons -= 1;
          if (state.wsCart[i].cartons <= 0) state.wsCart.splice(i, 1);
          saveCarts();
          renderBagDrawer();
        })
      );
      body.querySelectorAll("[data-winc]").forEach((b) =>
        b.addEventListener("click", () => {
          state.wsCart[Number(b.dataset.winc)].cartons += 1;
          saveCarts();
          renderBagDrawer();
        })
      );
      $("#proceedWsQuoteBtn")?.addEventListener("click", openCheckoutModal);
    }
  }

  // ==================== CHECKOUT & PROFORMA QUOTE MODAL ====================
  function openCheckoutModal() {
    $("#bagDrawer").classList.remove("open");
    const isWs = state.mode === "wholesale";
    const box = $("#checkoutModalContent");

    if (!isWs) {
      const t = calcRetailTotals();
      const hasStripe = Boolean(CFG.stripeRetailCheckoutUrl);
      box.innerHTML = `
        <h2 style="font-family:var(--font-serif);margin:0 0 6px;">Express Retail Checkout</h2>
        <p style="font-size:14px;color:var(--ink-muted);margin:0 0 18px;">All international customs duties &amp; import taxes (DDP) are included in your order total of <strong>${fmtMoney(t.total, 2)}</strong>.</p>
        <form id="checkoutForm">
          <div class="form-row">
            <div class="form-group"><label>Full Name *</label><input name="name" required placeholder="Alex Morgan" /></div>
            <div class="form-group"><label>Email Address *</label><input name="email" type="email" required placeholder="alex@example.com" /></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Country / Region *</label>
              <select name="country" required>
                <option value="United States">United States (DDP)</option>
                <option value="United Kingdom">United Kingdom (DDP)</option>
                <option value="Australia">Australia (DDP)</option>
                <option value="Canada">Canada (DDP)</option>
                <option value="European Union">European Union (DDP)</option>
                <option value="Other">Other Worldwide</option>
              </select>
            </div>
            <div class="form-group"><label>Postal / ZIP Code *</label><input name="zip" required placeholder="10001 / SW1A 1AA" /></div>
          </div>
          <div class="form-group"><label>Street Address *</label><input name="address" required placeholder="123 Mercer St, Apt 4B" /></div>
          <div class="form-group"><label>Pet Name / Delivery Note (Optional)</label><input name="note" placeholder="e.g., For Luna (12 lb Ragdoll)" /></div>
          <button type="submit" class="btn btn-primary" style="width:100%;margin-top:6px;">
            ${hasStripe ? "Continue to Secure Stripe Payment" : "Reserve Order & Request Secure Invoice Link"}
          </button>
        </form>
      `;
    } else {
      const t = calcWsTotals();
      box.innerHTML = `
        <h2 style="font-family:var(--font-serif);margin:0 0 6px;">Request Official Proforma Invoice (PI)</h2>
        <p style="font-size:14px;color:var(--ink-muted);margin:0 0 18px;">${t.totalCartons} Carton(s) &middot; ${t.totalUnits} Units &middot; Est. ${state.incoterm.toUpperCase()} Total: <strong>${fmtMoney(t.grandTotal, 2)}</strong>. Receive an instant printable Proforma Quote + lock in factory allocation.</p>
        <form id="checkoutForm">
          <div class="form-row">
            <div class="form-group"><label>Store / Company Name *</label><input name="company" required placeholder="e.g. Bark &amp; Bloom Pet Boutique" /></div>
            <div class="form-group"><label>Buyer Name *</label><input name="name" required placeholder="Sarah Jenkins" /></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Business Email *</label><input name="email" type="email" required placeholder="buyer@yourpetshop.com" /></div>
            <div class="form-group"><label>Destination Country *</label>
              <select name="country" required>
                <option value="United States">United States (Sea DDP 20-28d / Air 7-10d)</option>
                <option value="United Kingdom">United Kingdom (DDP)</option>
                <option value="Australia">Australia (DDP)</option>
                <option value="Canada">Canada (DDP)</option>
                <option value="European Union">European Union (DDP)</option>
                <option value="Other">Other Worldwide</option>
              </select>
            </div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Store Website / Instagram</label><input name="website" placeholder="https://yourstore.com or @yourstore" /></div>
            <div class="form-group"><label>Preferred Shipping</label>
              <select name="shippingPref">
                <option value="Sea DDP (Lowest Cost, 20-28d)">Sea DDP Door-to-Door (20&ndash;28 days)</option>
                <option value="Air DDP Express (7-10d)">Air DDP Express (7&ndash;10 days)</option>
                <option value="FOB China (Own Freight Forwarder)">FOB China Port (Own Forwarder)</option>
              </select>
            </div>
          </div>
          <div class="form-group"><label>Private Label / Custom Hangtag Notes</label><textarea name="note" rows="2" placeholder="Optional: request custom woven brand tags, target delivery date, or mix-size instructions"></textarea></div>
          <button type="submit" class="btn btn-sage" style="width:100%;margin-top:6px;">Generate Printable Proforma Quote &amp; Send Inquiry</button>
        </form>
      `;
    }

    $("#backdrop").classList.add("open");
    $("#checkoutModal").classList.add("open");

    $("#checkoutForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const info = Object.fromEntries(fd.entries());
      const refCode = `ND-${isWs ? "PI" : "ORD"}-${Math.floor(100000 + Math.random() * 900000)}`;

      if (!isWs && CFG.stripeRetailCheckoutUrl) {
        window.open(CFG.stripeRetailCheckoutUrl, "_blank");
      }

      const itemsSummary = isWs
        ? state.wsCart.map((i) => `${i.sku} | ${i.title} (${i.color} ${i.size}) | ${i.cartons} ctn (${i.cartons * i.carton_qty} pcs) @ ${fmtMoney(state.incoterm === "ddp" ? i.ws_ddp_usd : i.ws_fob_usd, 2)}`).join("\n")
        : state.retailCart.map((i) => `${i.sku} | ${i.title} (${i.color} ${i.size}) x${i.qty} @ ${fmtMoney(i.price_usd, 2)}`).join("\n");

      const totalVal = isWs ? fmtMoney(calcWsTotals().grandTotal, 2) : fmtMoney(calcRetailTotals().total, 2);

      // Silent backend order capture (Web3Forms or Formspree) so no storefront order is ever lost
      let capturedSilently = false;
      if (CFG.web3formsAccessKey) {
        try {
          const wRes = await fetch("https://api.web3forms.com/submit", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              access_key: CFG.web3formsAccessKey,
              subject: `[${refCode}] NuzzleDen ${isWs ? "Wholesale Quote" : "Retail Order"} (${totalVal}) - ${info.company || info.name}`,
              from_name: "NuzzleDen Storefront",
              replyto: info.email,
              refCode,
              mode: state.mode,
              currency: state.currency,
              totalVal,
              ...info,
              itemsSummary,
            }),
          });
          if (wRes.ok) capturedSilently = true;
        } catch (err) {
          console.warn("Web3Forms submit skipped:", err);
        }
      }
      if (!capturedSilently && CFG.formspreeEndpoint) {
        try {
          const fRes = await fetch(CFG.formspreeEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ refCode, mode: state.mode, totalVal, ...info, itemsSummary }),
          });
          if (fRes.ok) capturedSilently = true;
        } catch (err) {
          console.warn("Formspree submit skipped:", err);
        }
      }

      const mailSubject = encodeURIComponent(`[${refCode}] NuzzleDen ${isWs ? "Wholesale Quote Request" : "Order Reservation"} - ${info.company || info.name}`);
      const mailBody = encodeURIComponent(
        `Reference: ${refCode}\nName: ${info.name}\nCompany: ${info.company || "Retail Customer"}\nEmail: ${info.email}\nCountry: ${info.country}\nShipping/Address: ${info.shippingPref || info.address || ""}\nNotes: ${info.note || "None"}\n\nItems:\n${itemsSummary}\n\nEstimated Total (${state.currency}): ${totalVal}`
      );
      const targetEmail = isWs ? CFG.contactEmail : CFG.supportEmail;

      const waText = encodeURIComponent(
        `Hi NuzzleDen! [${refCode}] ${isWs ? "Wholesale Quote" : "Retail Order"}\nName: ${info.name}\nCompany: ${info.company || "Retail"}\nCountry: ${info.country}\nEmail: ${info.email}\n\n${itemsSummary}\n\nEstimated Total (${state.currency}): ${totalVal}`
      );
      const waBtnHtml = CFG.whatsappNumber
        ? `<a href="https://wa.me/${CFG.whatsappNumber}?text=${waText}" target="_blank" rel="noopener" class="btn btn-sage" style="flex:1;">Send via WhatsApp (Fastest)</a>`
        : "";

      const confirmBadge = capturedSilently
        ? `Received &middot; Reference #${refCode}`
        : `Final Step &middot; Reference #${refCode}`;
      const confirmTitle = capturedSilently
        ? (isWs ? "Proforma Quote Received!" : "Order Request Received!")
        : (isWs ? "Send Your Proforma Quote" : "1 Tap to Confirm &amp; Receive Payment Link");
      const confirmCopy = capturedSilently
        ? `We have received your ${isWs ? "wholesale quote request" : "order details"} (${totalVal}) and will email your secure PayPal invoice &amp; DDP tracking window to <strong>${info.email}</strong> shortly. For instant reply, tap WhatsApp below:`
        : `Your itemized summary (${totalVal}) is ready below. <strong>Tap WhatsApp or Email below to send it to our studio desk</strong> &mdash; we will reply immediately with your secure PayPal invoice &amp; tracked DDP dispatch window.`;

      box.innerHTML = `
        <div style="text-align:center;padding:8px 0 18px;">
          <div class="chip sage" style="margin-bottom:10px;">${confirmBadge}</div>
          <h2 style="font-family:var(--font-serif);margin:0 0 8px;">${confirmTitle}</h2>
          <p style="font-size:14px;color:var(--ink-muted);margin:0;">${confirmCopy}</p>
        </div>
        <div class="spec-box" style="white-space:pre-wrap;font-family:monospace;font-size:12px;max-height:220px;overflow-y:auto;">${itemsSummary}\n\nTotal (${state.currency}): ${totalVal}</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;">
          ${waBtnHtml}
          <a href="mailto:${targetEmail}?subject=${mailSubject}&body=${mailBody}" class="btn btn-primary" style="flex:1;">Send via Email (Studio Desk)</a>
          <button class="btn btn-outline" id="printProformaBtn">Print / Save PDF</button>
          <button class="btn btn-soft" id="copySummaryBtn">Copy Summary</button>
        </div>
      `;

      $("#printProformaBtn")?.addEventListener("click", () => window.print());
      $("#copySummaryBtn")?.addEventListener("click", () => {
        navigator.clipboard?.writeText(`Ref: ${refCode}\n${itemsSummary}\nTotal: ${totalVal}`);
        showToast("Quote summary copied to clipboard!");
      });
    });
  }

  function closeAllOverlays() {
    $("#backdrop").classList.remove("open");
    $("#productModal").classList.remove("open");
    $("#checkoutModal").classList.remove("open");
    $("#bagDrawer").classList.remove("open");
  }

  function syncFilterUI() {
    $$("#categoryPills .pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.cat === state.category);
    });
    $$("#tierScopeSwitch .mode-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.scope === state.scope);
    });
  }

  // ==================== INIT EVENTS ====================
  function init() {
    const emailEl = $("#footerEmailDisplay");
    emailEl.textContent = CFG.contactEmail;
    emailEl.href = `mailto:${CFG.contactEmail}?subject=${encodeURIComponent("NuzzleDen Inquiry")}`;
    const waEl = $("#footerWhatsappLink");
    if (waEl && CFG.whatsappNumber) {
      waEl.href = `https://wa.me/${CFG.whatsappNumber}`;
      waEl.textContent = `WhatsApp Trade Desk: ${CFG.whatsappDisplay || "+" + CFG.whatsappNumber} →`;
    }

    // Mode toggle buttons
    $$(".mode-switch .mode-btn[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () => setMode(btn.dataset.mode));
    });
    $("#heroJumpWholesale")?.addEventListener("click", () => {
      setMode("wholesale");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    // Incoterms toggle (DDP / FOB)
    $$("#incotermSwitch .mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.incoterm = btn.dataset.incoterm;
        $$("#incotermSwitch .mode-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderCatalog();
      });
    });

    // Curated vs Full Catalog toggle
    $$("#tierScopeSwitch .mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.scope = btn.dataset.scope;
        syncFilterUI();
        renderCatalog();
      });
    });

    // Categories
    $$("#categoryPills .pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        state.category = pill.dataset.cat;
        syncFilterUI();
        renderCatalog();
      });
    });

    // Collection cards & footer links
    $$(".collection-card, [data-footer-col]").forEach((el) => {
      el.addEventListener("click", () => {
        state.collection = el.dataset.collection || el.dataset.footerCol;
        state.category = "All";
        state.scope = "all";
        syncFilterUI();
        renderCatalog();
        $("#catalogSection").scrollIntoView({ behavior: "smooth" });
      });
    });

    // Search & Sort
    $("#searchInput").addEventListener("input", (e) => {
      state.search = e.target.value;
      if (state.search.trim().length >= 2) state.scope = "all";
      syncFilterUI();
      renderCatalog();
    });
    $("#sortSelect").addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderCatalog();
    });

    // Currency & Units
    $("#currencySelect").addEventListener("change", (e) => {
      state.currency = e.target.value;
      setMode(state.mode);
    });
    $("#unitToggle").addEventListener("click", () => {
      state.units = state.units === "imperial" ? "metric" : "imperial";
      $("#unitToggle").textContent = state.units === "imperial" ? "in / lbs" : "cm / kg";
      if ($("#productModal").classList.contains("open")) renderProductModal();
    });

    // Sample Box triggers
    $("#addSampleBoxBtn")?.addEventListener("click", addSampleBoxToQuote);
    $("#addSampleBoxBtn2")?.addEventListener("click", addSampleBoxToQuote);
    $("#footerSampleLink")?.addEventListener("click", (e) => {
      e.preventDefault();
      addSampleBoxToQuote();
    });

    // Drawer / Modal controls
    $("#openBagBtn").addEventListener("click", openBagDrawer);
    $("#closeBagBtn").addEventListener("click", closeAllOverlays);
    $("#closeProductModal").addEventListener("click", closeAllOverlays);
    $("#closeCheckoutModal").addEventListener("click", closeAllOverlays);
    $("#backdrop").addEventListener("click", closeAllOverlays);
    $("#brandHomeBtn").addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAllOverlays();
    });

    // Initial render
    setMode(state.mode);

    // Deep-link support for viral video pinned comments: ?item=ND-004 or ?sku=XY182
    const params = new URLSearchParams(window.location.search);
    const deepItem = (params.get("item") || "").trim().toUpperCase();
    const deepSku = (params.get("sku") || "").trim().toUpperCase();
    if (deepItem || deepSku) {
      let targetFamily = deepItem ? FAMILIES.find((f) => f.id.toUpperCase() === deepItem) : null;
      let targetColor = params.get("color") || null;
      if (!targetFamily && deepSku) {
        for (const f of FAMILIES) {
          const matchedVar = f.variants.find((v) => String(v.sku || "").toUpperCase() === deepSku);
          if (matchedVar) {
            targetFamily = f;
            targetColor = targetColor || matchedVar.color_en;
            break;
          }
        }
      }
      if (targetFamily) {
        openProductModal(targetFamily.id, targetColor);
      }
    }
  }

  init();
})();
