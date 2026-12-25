const root = document.getElementById("app");
const toast = document.getElementById("toast");
const confirmDialog = document.getElementById("confirm-dialog");
const state = { page: "dashboard", license: null, device: null, business: null, security: null, unlocked: false, query: "", invoiceDraft: { customerMode: "saved", items: [{}] }, posDraft: { items: [], customerId: "", walkInName: "", walkInPhone: "", paymentMethod: "CASH", amountReceived: "", search: "", heldBillId: null }, autoPrintInvoice: false };
const icon = (name, className = "") => window.AVSBIcon(name, className);

const navItems = [
  ["dashboard", "dashboard", "Dashboard"], ["pos", "cart", "Quick POS"], ["customers", "users", "Customers"], ["products", "package", "Products"],
  ["inventory", "inventory", "Inventory"], ["invoices", "file", "Invoices"], ["payments", "payment", "Payments"], ["reports", "reports", "Reports"],
  ["calculator", "calculator", "GST Calculator"], ["settings", "settings", "Settings"],
];

function esc(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]);
}
function money(paise) { return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise || 0) / 100); }
function date(value, time = false) { if (!value) return "—"; return new Date(value).toLocaleString("en-IN", time ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" }); }
function today() { return new Date().toISOString().slice(0, 10); }
function inputDate(days = 0) { const value = new Date(); value.setDate(value.getDate() + days); return value.toISOString().slice(0, 10); }
function status(value) { return `<span class="status ${esc(value)}">${esc(String(value).replaceAll("_", " "))}</span>`; }
function initials(value) { return String(value || "AV").trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase(); }
function phoneDigits(value) { return String(value || "").replace(/\D/g, "").slice(0, 10); }
function formatLicenseKey(value) {
  const characters = String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
  return characters.match(/.{1,4}/g)?.join("-") || "";
}
function playPosSound(success = true) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (success) {
      osc.type = "sine";
      osc.frequency.setValueAtTime(1760, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.08);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.25);
    }
    setTimeout(() => { ctx.close().catch(() => {}); }, 300);
  } catch {}
}
function configureRestrictedInput(input) {
  if (!(input instanceof HTMLInputElement)) return;
  if (input.type === "tel" || ["phone", "walkInPhone", "posWalkInPhone"].includes(input.name)) {
    input.type = "tel";
    input.inputMode = "numeric";
    input.maxLength = 10;
    input.pattern = "[0-9]{10}";
    input.title = "Enter exactly 10 digits.";
  }
  if (input.name === "licenseKey") {
    input.maxLength = 19;
    input.pattern = "[A-Z0-9]{4}(?:-[A-Z0-9]{4}){3}";
    input.title = "Enter a license key in ABCD-EFGH-JKLM-NPQR format.";
  }
}

root.addEventListener("focusin", (event) => configureRestrictedInput(event.target));
root.addEventListener("input", (event) => {
  const input = event.target;
  configureRestrictedInput(input);
  if (!(input instanceof HTMLInputElement)) return;
  if (input.type === "tel" || ["phone", "walkInPhone", "posWalkInPhone"].includes(input.name)) input.value = phoneDigits(input.value);
  if (input.name === "licenseKey") input.value = formatLicenseKey(input.value);
}, true);

async function invoke(channel, input) {
  const result = await window.avSmartbilling.invoke(channel, input);
  if (!result.ok) throw new Error(result.message || "Operation failed.");
  return result.data;
}

function notify(message, error = false) {
  toast.textContent = message;
  toast.className = `toast show${error ? " error" : ""}`;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => { toast.className = "toast"; }, 4500);
}

function confirmAction(title, message) {
  document.getElementById("confirm-title").textContent = title;
  document.getElementById("confirm-message").textContent = message;
  confirmDialog.showModal();
  return new Promise((resolve) => {
    confirmDialog.addEventListener("close", () => resolve(confirmDialog.returnValue === "confirm"), { once: true });
  });
}

function field(label, name, value = "", options = {}) {
  const full = options.full ? " full" : "";
  if (options.textarea) return `<label class="field${full}"><span>${esc(label)}</span><textarea class="textarea" name="${esc(name)}" ${options.required ? "required" : ""}>${esc(value)}</textarea></label>`;
  return `<label class="field${full}"><span>${esc(label)}</span><input class="input" type="${options.type || "text"}" name="${esc(name)}" value="${esc(value)}" ${options.required ? "required" : ""} ${options.step ? `step="${options.step}"` : ""} ${options.min !== undefined ? `min="${options.min}"` : ""}></label>`;
}

async function boot() {
  try {
    const bootstrap = await invoke("app:bootstrap");
    state.applicationUrl = bootstrap.applicationUrl || "https://av-smart-billing.vercel.app";
    state.license = bootstrap.license;
    state.device = bootstrap.device;
    state.business = bootstrap.business;
    state.security = bootstrap.security;
    if (!state.license.active) {
      if (state.license.isPaidExpired) return showPaidExpiryDialog(state.license);
      return renderActivation();
    }
    if (state.security?.enabled && !state.unlocked) return renderAppLock();
    renderShell();
    await navigate("dashboard");
  } catch (error) {
    root.innerHTML = `<main class="activation"><section class="activation-card"><p class="eyebrow">AV Smartbilling</p><h1>Unable to start local billing</h1><p class="notice error">${esc(error.message)}</p></section></main>`;
  }
}

function renderAppLock() {
  root.innerHTML = `<main class="activation"><section class="activation-card"><img class="brand-logo brand-logo-large" src="app-logo.png" alt="AV Smartbilling logo"><p class="eyebrow" style="margin-top:18px">Protected billing data</p><h1>Unlock AV Smartbilling</h1><p class="muted">Enter your 6-digit application PIN to continue.</p><form id="unlock-form" class="form-grid" style="margin-top:24px">${field("Application PIN", "pin", "", { type: "password", required: true, full: true })}<div class="field full"><button class="button" type="submit">Unlock software</button></div></form>${state.security?.touchIdAvailable ? `<button id="touch-unlock" class="button secondary" style="width:100%;margin-top:12px">Unlock with Touch ID</button>` : ""}</section></main>`;
  const pin = document.querySelector('[name="pin"]');
  pin.inputMode = "numeric"; pin.maxLength = 6; pin.pattern = "[0-9]{6}"; pin.focus();
  document.getElementById("unlock-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const result = await invoke("security:verify", { pin: pin.value });
      if (!result.valid) throw new Error("The PIN is incorrect.");
      unlockApplication();
    } catch (error) { notify(error.message, true); pin.select(); }
  });
  document.getElementById("touch-unlock")?.addEventListener("click", async () => {
    try { await invoke("security:biometric"); unlockApplication(); } catch (error) { notify(error.message, true); }
  });
}

function unlockApplication() {
  state.unlocked = true;
  renderShell();
  navigate(state.page || "dashboard");
  resetInactivityTimer();
}

function lockApplication() {
  if (!state.security?.enabled || !state.license?.active) return;
  state.unlocked = false;
  clearTimeout(state.inactivityTimer);
  renderAppLock();
}

function resetInactivityTimer() {
  clearTimeout(state.inactivityTimer);
  if (!state.security?.enabled || !state.unlocked) return;
  state.inactivityTimer = setTimeout(lockApplication, (state.security.inactivityMinutes || 5) * 60_000);
}

for (const eventName of ["pointerdown", "keydown", "mousemove"]) document.addEventListener(eventName, resetInactivityTimer, { passive: true });

function showNoInternetDialog() {
  const existing = document.getElementById("offline-signin-dialog");
  if (existing) existing.remove();
  const dialogEl = document.createElement("dialog");
  dialogEl.id = "offline-signin-dialog";
  dialogEl.className = "dialog";
  dialogEl.innerHTML = `<p class="eyebrow">Offline</p><h2>Internet is required for sign-in</h2><p class="muted">Please connect to the internet and try again to sign in with Google or activate a license key.</p><div class="dialog-actions"><button type="button" class="button" id="offline-ok">OK</button></div>`;
  document.body.appendChild(dialogEl);
  dialogEl.querySelector("#offline-ok").addEventListener("click", () => dialogEl.close());
  dialogEl.addEventListener("close", () => dialogEl.remove());
  dialogEl.showModal();
}

function showPaidExpiryDialog(license) {
  root.innerHTML = `<main class="activation"><section class="activation-card"><img class="brand-logo brand-logo-large" src="app-logo.png" alt="AV Smartbilling logo"><p class="eyebrow" style="margin-top:18px">Subscription expired</p><h1>Paid Plan Expired</h1><p class="muted"><b>${esc(license.customerName || "Your store")}</b>'s <b>${esc(license.planName || "Paid")}</b> plan expired on <b>${esc(license.expiresAt ? date(license.expiresAt) : "the expiry date")}</b>.</p><div class="notice">Subscribe or choose a new plan to keep <b>Cloud Backup</b>, <b>Online Billing</b>, and <b>Swiggy/Zomato Gmail Sync</b>, or sign in again with Google to switch to the <b>Free Starter</b> offline plan (up to 50 products).</div><div style="display:grid;gap:10px;margin-top:18px"><button type="button" class="button" id="expired-subscribe">Subscribe / Choose New Plan</button><button type="button" class="button secondary" id="expired-relogin">Sign Out &amp; Sign In Again</button></div></section></main>`;
  document.getElementById("expired-subscribe").addEventListener("click", async () => {
    await invoke("auth:logout");
    await invoke("app:open-external", { url: `${state.applicationUrl || "https://av-smart-billing.vercel.app"}/subscribe` }).catch(() => {});
    renderActivation();
  });
  document.getElementById("expired-relogin").addEventListener("click", async () => {
    await invoke("auth:logout");
    renderActivation();
  });
}

function renderActivation() {
  const expired = state.license?.activated && !state.license.active;
  let pollTimer = null;
  let activeSessionId = null;

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    activeSessionId = null;
  }

  root.innerHTML = `<main class="activation"><section class="activation-card"><img class="brand-logo brand-logo-large" src="app-logo.png" alt="AV Smartbilling logo"><p class="eyebrow" style="margin-top:18px">AV Smartbilling Desktop</p><h1>Sign in to your Store</h1><p class="muted">Sign in with Google to start on <b>Free Starter</b> (offline POS, local invoices, reports, up to 50 products — unlimited validity) or sync your Paid Plan.</p><div id="activation-message">${state.license?.error ? `<p class="notice error">${esc(state.license.error)}</p>` : ""}</div><div id="google-wait-box" style="display:none" class="notice"><b>Waiting for Google sign-in in your browser…</b><br><small>Complete sign-in or one-time store registration in your browser, then return here.</small><div style="display:flex;gap:8px;margin-top:10px"><button type="button" class="button" id="google-check-now">Check Now</button><button type="button" class="button secondary" id="google-cancel">Cancel</button></div></div><div id="google-start-box" style="margin-top:18px;display:grid;gap:10px"><button type="button" class="button" id="google-signin">Continue with Google</button><button type="button" class="button secondary" id="toggle-key-form">Sign in with license key instead</button></div>
    <form id="activation-form" class="form-grid" style="margin-top:16px;display:none">
      ${field("License key", "licenseKey", "", { required: true, full: true })}
      ${field("Device name", "deviceName", state.device?.deviceName || "This computer", { required: true, full: true })}
      <div class="field full"><button class="button" type="submit">Activate software</button></div>
    </form>
    ${expired ? `<button id="validate-license" class="button secondary" style="width:100%;margin-top:12px">Validate stored activation online</button>` : ""}
  </section></main>`;

  const message = document.getElementById("activation-message");
  const googleStartBox = document.getElementById("google-start-box");
  const googleWaitBox = document.getElementById("google-wait-box");
  const keyForm = document.getElementById("activation-form");

  async function pollOnce() {
    if (!activeSessionId) return;
    try {
      const res = await invoke("auth:google-poll", { sessionId: activeSessionId });
      if (res.status === "COMPLETED" && res.license) {
        stopPolling();
        state.license = res.license;
        notify("Signed in with Google.");
        renderShell();
        await navigate("dashboard");
      } else if (res.status === "FAILED" || res.status === "EXPIRED" || res.status === "NOT_FOUND") {
        stopPolling();
        googleWaitBox.style.display = "none";
        googleStartBox.style.display = "grid";
        message.innerHTML = `<p class="notice error">${esc(res.errorMessage || "Google sign-in was not completed.")}</p>`;
      }
    } catch {
      // Background polling retries silently until cancelled.
    }
  }

  document.getElementById("google-signin").addEventListener("click", async () => {
    message.innerHTML = "";
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return showNoInternetDialog();
    }
    try {
      const started = await invoke("auth:google-start");
      activeSessionId = started.sessionId;
      googleStartBox.style.display = "none";
      googleWaitBox.style.display = "block";
      pollTimer = setInterval(() => { void pollOnce(); }, 2500);
    } catch (error) {
      if (String(error.message || "").toLowerCase().includes("internet")) showNoInternetDialog();
      else message.innerHTML = `<p class="notice error">${esc(error.message)}</p>`;
    }
  });

  document.getElementById("google-check-now").addEventListener("click", () => { void pollOnce(); });
  document.getElementById("google-cancel").addEventListener("click", () => {
    stopPolling();
    googleWaitBox.style.display = "none";
    googleStartBox.style.display = "grid";
  });

  document.getElementById("toggle-key-form").addEventListener("click", () => {
    keyForm.style.display = keyForm.style.display === "none" ? "grid" : "none";
  });

  keyForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (typeof navigator !== "undefined" && !navigator.onLine) return showNoInternetDialog();
    const button = event.currentTarget.querySelector("button");
    button.disabled = true; button.textContent = "Activating…";
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget));
      state.license = await invoke("license:activate", data);
      notify("Activation successful.");
      renderShell(); await navigate("dashboard");
    } catch (error) {
      if (String(error.message || "").toLowerCase().includes("internet")) showNoInternetDialog();
      else notify(error.message, true);
      button.disabled = false; button.textContent = "Activate software";
    }
  });

  document.getElementById("validate-license")?.addEventListener("click", async (event) => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return showNoInternetDialog();
    event.currentTarget.disabled = true; event.currentTarget.textContent = "Validating…";
    try { state.license = await invoke("license:validate"); renderShell(); await navigate("dashboard"); notify("License validated."); }
    catch (error) {
      if (String(error.message || "").toLowerCase().includes("internet")) showNoInternetDialog();
      else notify(error.message, true);
      event.currentTarget.disabled = false; event.currentTarget.textContent = "Validate stored activation online";
    }
  });
}

function renderShell() {
  root.innerHTML = `<div class="shell"><button class="sidebar-backdrop" id="sidebar-backdrop" aria-label="Close navigation"></button><aside class="sidebar" id="sidebar"><div class="logo"><img class="brand-logo" src="app-logo.png" alt="AV Smartbilling logo"><div class="logo-copy"><strong>AV Smartbilling</strong><small>Offline Billing Desk</small></div></div><nav class="nav"><p class="nav-section">Workspace</p>${navItems.map(([id, iconName, label]) => `<button data-nav="${id}">${icon(iconName, "nav-icon")}<span>${label}</span></button>`).join("")}</nav><footer class="side-foot"><div class="identity-mark">${esc(initials(state.license.customerName))}</div><div class="identity-copy"><p>${esc(state.license.customerName)}</p><small>${esc(state.license.planName)} · Local SQLite</small></div></footer></aside><div class="body"><header class="topbar"><div class="topbar-start"><button class="icon-button mobile-menu" id="mobile-menu" aria-label="Open navigation">${icon("menu")}</button><label class="search-wrap">${icon("search")}<input id="global-filter" class="search" placeholder="Search this page…" autocomplete="off"><kbd>⌘ K</kbd></label></div><span class="offline-pill">${icon("shield")}<span class="dot"></span>Offline ready</span></header><main id="content" class="content"></main></div></div>`;
  root.querySelectorAll("[data-nav]").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.nav)));
  document.getElementById("mobile-menu").addEventListener("click", () => document.getElementById("sidebar").classList.toggle("open"));
  document.getElementById("sidebar-backdrop").addEventListener("click", () => document.getElementById("sidebar").classList.remove("open"));
  document.getElementById("global-filter").addEventListener("input", (event) => {
    state.query = event.target.value.toLowerCase();
    document.querySelectorAll("[data-filter-row]").forEach((row) => { row.hidden = !row.textContent.toLowerCase().includes(state.query); });
  });
  if (!state.globalFilterBound) {
    document.addEventListener("keydown", focusGlobalFilter);
    state.globalFilterBound = true;
  }
}

function focusGlobalFilter(event) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    document.getElementById("global-filter")?.focus();
  }
}

function pageHeader(eyebrow, title, description, action = "") {
  return `<header class="page-head"><div><p class="eyebrow">${esc(eyebrow)}</p><h1>${esc(title)}</h1><p class="muted">${esc(description)}</p></div>${action}</header>`;
}

async function navigate(page, detail) {
  if (state.pageKeyHandler) document.removeEventListener("keydown", state.pageKeyHandler);
  state.pageKeyHandler = null;
  state.page = page; state.query = "";
  document.getElementById("global-filter").value = "";
  root.querySelectorAll("[data-nav]").forEach((button) => button.classList.toggle("active", button.dataset.nav === page));
  document.getElementById("sidebar").classList.remove("open");
  const content = document.getElementById("content");
  content.innerHTML = `<div class="loading"><span class="spinner"></span>Loading local data…</div>`;
  try {
    if (page === "dashboard") await renderDashboard(content);
    if (page === "pos") await renderPos(content);
    if (page === "customers") await renderCustomers(content);
    if (page === "customer-form") await renderCustomerForm(content, detail);
    if (page === "products") await renderProducts(content);
    if (page === "product-form") await renderProductForm(content, detail);
    if (page === "inventory") await renderInventory(content);
    if (page === "invoices") await renderInvoices(content);
    if (page === "invoice-form") await renderInvoiceForm(content);
    if (page === "invoice-view") await renderInvoice(content, detail);
    if (page === "payments") await renderPayments(content);
    if (page === "payment-form") await renderPaymentForm(content, detail);
    if (page === "reports") await renderReports(content);
    if (page === "calculator") await renderCalculator(content);
    if (page === "settings") await renderSettings(content);
  } catch (error) { content.innerHTML = `${pageHeader("Local database", "Unable to load page", error.message)}<p class="notice error">${esc(error.message)}</p>`; }
}

async function renderDashboard(content) {
  const data = await invoke("billing:dashboard"); state.business = data.business;
  const max = Math.max(...data.trend.map((row) => row.sales), 1);
  if (data.counts.low_stock > 0 && !state.lowStockNotified) {
    state.lowStockNotified = true;
    invoke("app:notify", {
      title: "Low Stock Alert",
      body: `${data.counts.low_stock} product(s) have reached the low stock threshold.`,
    }).catch(() => {});
  }
  content.innerHTML = `${pageHeader(data.business.company_name, "Billing dashboard", "Today's activity and live totals from this computer's SQLite database.", `<div class="invoice-actions"><button class="button secondary" data-go="product-form">Add product</button><button class="button" data-go="pos">New sale</button></div>`)}<section class="cards"><article class="card"><small>Today's sales</small><strong>${money(data.today.sales)}</strong><span class="table-sub">${data.today.invoices} invoice${data.today.invoices===1?"":"s"}</span></article><article class="card"><small>Total collected</small><strong>${money(data.counts.received)}</strong></article><article class="card"><small>Outstanding</small><strong>${money(data.counts.outstanding)}</strong></article><article class="card"><small>Low stock</small><strong>${data.counts.low_stock}</strong></article></section><div class="dashboard-grid"><section class="surface"><div class="surface-head"><h2>Last 7 days</h2></div><div class="trend-chart">${data.trend.length ? data.trend.map((row) => `<div class="trend-row"><span>${date(row.day)}</span><i><b style="width:${Math.max(2,row.sales/max*100)}%"></b></i><strong>${money(row.sales)}</strong></div>`).join("") : `<p class="empty">No recent sales.</p>`}</div></section><section class="surface"><div class="surface-head"><h2>Low-stock products</h2><button class="link-button" data-go="inventory">View inventory</button></div>${data.lowStock.length ? `<div class="compact-list">${data.lowStock.map((row) => `<div><span><b>${esc(row.name)}</b><small>${esc(row.sku)}</small></span><strong>${row.stock_quantity} ${esc(row.unit)}</strong></div>`).join("")}</div>` : `<p class="empty">Stock levels are healthy.</p>`}</section></div><section class="surface"><div class="surface-head"><h2>Recent invoices</h2><button class="button" data-go="invoice-form">Create invoice</button></div>${invoiceTable(data.recent)}</section>`;
  content.querySelectorAll("[data-go]").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.go))); bindInvoiceLinks(content);
}

async function renderPos(content) {
  const [allProducts, allCustomers, heldBills, paymentQr] = await Promise.all([invoke("billing:products"), invoke("billing:customers"), invoke("billing:held-bills"), invoke("payment-qr:get")]);
  const products = allProducts.filter((row) => row.status === "ACTIVE" && row.stock_quantity > 0);
  const customers = allCustomers.filter((row) => row.status === "ACTIVE");
  const draft = state.posDraft;
  draft.items = draft.items.filter((item) => products.some((product) => product.id === item.productId));

  function totals() {
    return draft.items.reduce((result, item) => {
      const product = products.find((row) => row.id === item.productId);
      if (!product) return result;
      const subtotal = Math.round(product.price_in_paise * Number(item.quantity));
      const discount = Math.round(subtotal * Number(item.discountPercent || 0) / 100);
      const taxable = subtotal - discount;
      const tax = Math.round(taxable * product.tax_rate_basis_points / 10000);
      return { subtotal: result.subtotal + subtotal, discount: result.discount + discount, tax: result.tax + tax, total: result.total + taxable + tax };
    }, { subtotal: 0, discount: 0, tax: 0, total: 0 });
  }

  function addProduct(product) {
    const current = draft.items.find((item) => item.productId === product.id);
    if (current) {
      if (Number(current.quantity) + 1 > product.stock_quantity) {
        playPosSound(false);
        return notify(`Only ${product.stock_quantity} ${product.unit} available.`, true);
      }
      current.quantity = Number(current.quantity) + 1;
    } else draft.items.push({ productId: product.id, quantity: 1, discountPercent: 0 });
    playPosSound(true);
    draft.search = "";
    paint("barcode");
  }

  function paint(focus) {
    const sum = totals();
    if (!draft.amountReceived && draft.paymentMethod !== "CREDIT" && sum.total) draft.amountReceived = (sum.total / 100).toFixed(2);
    const matches = products.filter((product) => `${product.name} ${product.sku} ${product.barcode || ""} ${product.category || ""}`.toLowerCase().includes(draft.search.toLowerCase())).slice(0, 12);
    const itemRows = draft.items.map((item, index) => {
      const product = products.find((row) => row.id === item.productId);
      const line = Math.round(product.price_in_paise * Number(item.quantity));
      return `<tr><td><b>${esc(product.name)}</b><small class="table-sub">${esc(product.sku)} · Stock ${product.stock_quantity}</small></td><td><div class="quantity-control"><button type="button" data-qty="-1" data-index="${index}">−</button><input data-quantity="${index}" type="number" min="0.001" max="${product.stock_quantity}" step="0.001" value="${esc(item.quantity)}"><button type="button" data-qty="1" data-index="${index}">+</button></div></td><td><input class="discount-input" data-discount="${index}" type="number" min="0" max="100" step="0.01" value="${esc(item.discountPercent || 0)}">%</td><td class="money-cell">${money(line)}</td><td><button type="button" class="link-button danger-text" data-remove="${index}">Remove</button></td></tr>`;
    }).join("");
    content.innerHTML = `${pageHeader("Offline retail billing", "Quick POS", "Scan, bill, accept payment and print without internet.", `<div class="shortcut-strip"><span>F2 Search</span><span>F4 Customer</span><span>F8 Payment</span><span>F9 Pay & Print</span></div>`)}<div class="pos-layout"><section class="pos-catalog"><form id="barcode-form" class="barcode-box"><label for="barcode-input">${icon("barcode")}<span><b>Scan barcode</b><small>USB scanners work as keyboard input</small></span></label><input id="barcode-input" class="input" autocomplete="off" placeholder="Scan barcode or enter SKU" autofocus></form><label class="pos-search">${icon("search")}<input id="pos-search" value="${esc(draft.search)}" placeholder="Search product, SKU, barcode or category"></label><div class="product-results">${matches.length ? matches.map((product) => `<button type="button" data-add-product="${esc(product.id)}"><span><b>${esc(product.name)}</b><small>${esc(product.sku)}${product.barcode ? ` · ${esc(product.barcode)}` : ""}</small></span><span class="product-price">${money(product.price_in_paise)}<small>${product.stock_quantity} ${esc(product.unit)}</small></span></button>`).join("") : `<p class="empty">No available products match this search.</p>`}</div>${heldBills.length ? `<div class="held-panel"><div class="surface-head"><h3>Held bills</h3><span>${heldBills.length}</span></div>${heldBills.map((bill) => `<button type="button" data-resume="${esc(bill.id)}"><span><b>${esc(bill.label)}</b><small>${date(bill.updated_at, true)}</small></span><span>Resume</span></button>`).join("")}</div>` : ""}</section><form id="pos-checkout" class="pos-cart"><div class="pos-customer"><label class="field"><span>Customer</span><select class="select" id="pos-customer"><option value="" ${!draft.customerId ? "selected" : ""}>Walk-in customer</option>${customers.map((customer) => `<option value="${esc(customer.id)}" ${draft.customerId === customer.id ? "selected" : ""}>${esc(customer.name)} · ${esc(customer.phone)}</option>`).join("")}</select></label>${!draft.customerId ? `<div class="walkin-inline">${field("Customer name", "posWalkInName", draft.walkInName, { required: true })}${field("Mobile number", "posWalkInPhone", draft.walkInPhone, { required: true })}</div>` : ""}</div><div class="pos-cart-table"><table><thead><tr><th>Item</th><th>Qty</th><th>Discount</th><th>Amount</th><th></th></tr></thead><tbody>${itemRows || `<tr><td colspan="5" class="empty">Scan or select a product to begin.</td></tr>`}</tbody></table></div><div class="pos-totals"><div><span>Subtotal</span><b>${money(sum.subtotal)}</b></div><div><span>Discount</span><b>− ${money(sum.discount)}</b></div><div><span>GST</span><b>${money(sum.tax)}</b></div><div class="grand"><span>Grand total</span><b>${money(sum.total)}</b></div></div><div class="payment-box"><label class="field"><span>Payment method</span><select id="pos-payment" class="select"><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option><option value="BANK_TRANSFER">Bank transfer</option><option value="CREDIT">Credit / Pay later</option><option value="OTHER">Other</option></select></label>${draft.paymentMethod !== "CREDIT" ? field("Amount received (₹)", "posAmountReceived", draft.amountReceived, { type: "number", step: "0.01", min: 0, required: true }) : `<p class="notice">This invoice will remain due and can be paid later.</p>`}<label class="field"><span>Tax type</span><select id="pos-tax-type" class="select"><option value="INTRA_STATE">CGST + SGST</option><option value="INTER_STATE">IGST</option></select></label></div>${draft.paymentMethod === "UPI" ? (paymentQr.configured ? `<div class="upi-checkout"><img src="${paymentQr.dataUrl}" alt="Business UPI payment QR"><div><b>Scan to pay ${money(sum.total)}</b><p class="muted">Confirm receipt before completing the sale.</p></div></div>` : `<p class="notice">Add a payment QR in Settings to show it during UPI checkout.</p>`) : ""}<div class="hold-row"><input id="hold-label" class="input" placeholder="Hold label, e.g. Counter 2"><button type="button" id="hold-bill" class="button secondary">Hold bill</button></div><div class="pos-actions"><button type="submit" class="button secondary" data-print="false">Complete sale</button><button type="submit" class="button" data-print="true">Pay & Print <kbd>F9</kbd></button></div></form></div>`;
    document.getElementById("pos-payment").value = draft.paymentMethod;
    bind();
    if (focus === "search") document.getElementById("pos-search")?.focus();
    if (focus === "barcode") document.getElementById("barcode-input")?.focus();
  }

  function bind() {
    document.getElementById("barcode-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const value = document.getElementById("barcode-input").value.trim().toLowerCase();
      const product = products.find((row) => String(row.barcode || "").toLowerCase() === value || row.sku.toLowerCase() === value);
      if (!product) {
        playPosSound(false);
        return notify("No active in-stock product matches that barcode or SKU.", true);
      }
      addProduct(product);
    });
    document.getElementById("pos-search").addEventListener("input", (event) => { draft.search = event.target.value; paint("search"); });
    content.querySelectorAll("[data-add-product]").forEach((button) => button.addEventListener("click", () => addProduct(products.find((row) => row.id === button.dataset.addProduct))));
    content.querySelectorAll("[data-qty]").forEach((button) => button.addEventListener("click", () => { const item = draft.items[Number(button.dataset.index)]; const product = products.find((row) => row.id === item.productId); item.quantity = Math.max(.001, Math.min(product.stock_quantity, Number(item.quantity) + Number(button.dataset.qty))); draft.amountReceived = ""; paint(); }));
    content.querySelectorAll("[data-quantity]").forEach((input) => input.addEventListener("change", () => { const item = draft.items[Number(input.dataset.quantity)]; const product = products.find((row) => row.id === item.productId); item.quantity = Math.max(.001, Math.min(product.stock_quantity, Number(input.value) || 1)); draft.amountReceived = ""; paint(); }));
    content.querySelectorAll("[data-discount]").forEach((input) => input.addEventListener("change", () => { draft.items[Number(input.dataset.discount)].discountPercent = Math.max(0, Math.min(100, Number(input.value) || 0)); draft.amountReceived = ""; paint(); }));
    content.querySelectorAll("[data-remove]").forEach((button) => button.addEventListener("click", () => { draft.items.splice(Number(button.dataset.remove), 1); draft.amountReceived = ""; paint(); }));
    document.getElementById("pos-customer").addEventListener("change", (event) => { draft.customerId = event.target.value; paint(); });
    document.querySelector('[name="posWalkInName"]')?.addEventListener("input", (event) => { draft.walkInName = event.target.value; });
    document.querySelector('[name="posWalkInPhone"]')?.addEventListener("input", (event) => { draft.walkInPhone = event.target.value; });
    document.getElementById("pos-payment").addEventListener("change", (event) => { draft.paymentMethod = event.target.value; draft.amountReceived = ""; paint(); });
    document.querySelector('[name="posAmountReceived"]')?.addEventListener("input", (event) => { draft.amountReceived = event.target.value; });
    document.getElementById("hold-bill").addEventListener("click", async () => { try { const result = await invoke("billing:hold-bill", { ...draft, label: document.getElementById("hold-label").value }); notify(result.message); state.posDraft = { items: [], customerId: "", walkInName: "", walkInPhone: "", paymentMethod: "CASH", amountReceived: "", search: "", heldBillId: null }; await navigate("pos"); } catch (error) { notify(error.message, true); } });
    content.querySelectorAll("[data-resume]").forEach((button) => button.addEventListener("click", () => { const held = heldBills.find((bill) => bill.id === button.dataset.resume); Object.assign(draft, held.payload, { heldBillId: held.id, search: "" }); paint("barcode"); }));
    document.getElementById("pos-checkout").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!draft.items.length) return notify("Add at least one product.", true);
      const button = event.submitter;
      button.disabled = true;
      const payload = { ...draft, walkInName: draft.walkInName, walkInPhone: draft.walkInPhone, items: draft.items, taxType: document.getElementById("pos-tax-type").value };
      try {
        const result = await invoke("billing:create-pos-sale", payload);
        if (draft.heldBillId) await invoke("billing:delete-held-bill", { id: draft.heldBillId });
        state.posDraft = { items: [], customerId: "", walkInName: "", walkInPhone: "", paymentMethod: "CASH", amountReceived: "", search: "", heldBillId: null };
        state.autoPrintInvoice = button.dataset.print === "true";
        notify(`Sale ${result.invoiceNumber} completed${result.changeInPaise ? `. Change: ${money(result.changeInPaise)}` : "."}`);
        await navigate("invoice-view", result.id);
      } catch (error) { notify(error.message, true); button.disabled = false; }
    });
  }

  state.pageKeyHandler = (event) => {
    if (event.key === "F2") { event.preventDefault(); document.getElementById("pos-search")?.focus(); }
    if (event.key === "F4") { event.preventDefault(); document.getElementById("pos-customer")?.focus(); }
    if (event.key === "F8") { event.preventDefault(); document.getElementById("pos-payment")?.focus(); }
    if (event.key === "F9") { event.preventDefault(); document.querySelector('#pos-checkout [data-print="true"]')?.click(); }
  };
  document.addEventListener("keydown", state.pageKeyHandler);
  paint("barcode");
}

function invoiceTable(invoices) {
  if (!invoices.length) return `<p class="empty">No invoices saved on this computer yet.</p>`;
  return `<div class="table-wrap"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Total</th><th>Paid</th><th>Status</th><th></th></tr></thead><tbody>${invoices.map((row) => `<tr data-filter-row><td><button class="link-button" data-invoice="${esc(row.id)}">${esc(row.invoice_number)}</button></td><td>${esc(row.customer_name)}</td><td>${date(row.issued_at)}</td><td>${money(row.total_in_paise)}</td><td>${money(row.paid_in_paise)}</td><td>${status(row.status)}</td><td class="actions"><button class="link-button" data-invoice="${esc(row.id)}">View / Print</button></td></tr>`).join("")}</tbody></table></div>`;
}
function bindInvoiceLinks(container) { container.querySelectorAll("[data-invoice]").forEach((button) => button.addEventListener("click", () => navigate("invoice-view", button.dataset.invoice))); }

async function renderCustomers(content) {
  const rows = await invoke("billing:customers");
  content.innerHTML = `${pageHeader("Local records", "Customers", "Customer information stored only on this computer.", `<div class="invoice-actions"><button class="button secondary" id="excel-template-customers">Template</button><button class="button secondary" id="excel-import-customers">Import Excel</button><button class="button secondary" id="excel-export-customers">Export Excel</button><button class="button" id="new-customer">Add customer</button></div>`)}<section class="surface">${rows.length ? `<div class="table-wrap"><table><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>GSTIN</th><th>Invoices</th><th>Status</th><th></th></tr></thead><tbody>${rows.map((row) => `<tr data-filter-row><td><b>${esc(row.name)}</b></td><td>${esc(row.phone || "—")}</td><td>${esc(row.email || "—")}</td><td>${esc(row.gstin || "—")}</td><td>${row.invoice_count}</td><td>${status(row.status)}</td><td class="actions"><button class="link-button" data-edit-customer="${esc(row.id)}">Edit</button> <button class="link-button danger-text" data-delete-customer="${esc(row.id)}" data-name="${esc(row.name)}">Delete</button></td></tr>`).join("")}</tbody></table></div>` : `<p class="empty">No local customers yet.</p>`}</section>`;
  document.getElementById("new-customer").addEventListener("click", () => navigate("customer-form"));
  document.getElementById("excel-template-customers").addEventListener("click", async () => {
    try {
      const result = await invoke("excel:download-customers-template");
      if (!result.canceled) notify(`Customers template saved to ${result.path}`);
    } catch (error) { notify(error.message, true); }
  });
  document.getElementById("excel-export-customers").addEventListener("click", async () => {
    try {
      const result = await invoke("excel:export-customers");
      if (!result.canceled) notify(`Customers exported to ${result.path}`);
    } catch (error) { notify(error.message, true); }
  });
  document.getElementById("excel-import-customers").addEventListener("click", async () => {
    try {
      const result = await invoke("excel:import-customers");
      if (result.canceled) return;
      let msg = `Excel import finished: ${result.addedCount} added, ${result.updatedCount} updated.`;
      if (result.errors && result.errors.length) {
        msg += ` (${result.errors.length} error(s): ${result.errors.slice(0, 3).join("; ")})`;
      }
      notify(msg, Boolean(result.errors && result.errors.length && !result.addedCount && !result.updatedCount));
      await renderCustomers(content);
    } catch (error) { notify(error.message, true); }
  });
  content.querySelectorAll("[data-edit-customer]").forEach((button) => button.addEventListener("click", () => navigate("customer-form", rows.find((row) => row.id === button.dataset.editCustomer))));
  content.querySelectorAll("[data-delete-customer]").forEach((button) => button.addEventListener("click", async () => { if (!await confirmAction(`Delete ${button.dataset.name}?`, "Customers used by invoices will be archived so accounting history remains intact.")) return; try { const result=await invoke("billing:delete-customer",{id:button.dataset.deleteCustomer}); notify(result.message); await navigate("customers"); } catch(error){notify(error.message,true);} }));
}

async function renderCustomerForm(content, customer = {}) {
  content.innerHTML = `${pageHeader("Local customer", customer.id ? "Edit customer" : "Add customer", "Changes are saved immediately to SQLite.")}<form id="customer-form" class="panel form-grid"><input type="hidden" name="id" value="${esc(customer.id || "")}">${field("Name","name",customer.name,{required:true})}${field("Phone","phone",customer.phone)}${field("Email","email",customer.email,{type:"email"})}${field("GSTIN","gstin",customer.gstin)}${field("Address","address",customer.address,{textarea:true,full:true})}<label class="field"><span>Status</span><select class="select" name="status"><option value="ACTIVE" ${customer.status !== "INACTIVE" ? "selected" : ""}>Active</option><option value="INACTIVE" ${customer.status === "INACTIVE" ? "selected" : ""}>Inactive</option></select></label><div class="form-actions field full"><button type="button" class="button secondary" id="cancel">Cancel</button><button class="button">${customer.id ? "Update customer" : "Create customer"}</button></div></form>`;
  document.getElementById("cancel").addEventListener("click",()=>navigate("customers"));
  document.getElementById("customer-form").addEventListener("submit",async(event)=>{event.preventDefault();const form=event.currentTarget;if(customer.id&&!await confirmAction("Update customer?","Save these changes to the local customer record?"))return;try{const result=await invoke("billing:save-customer",Object.fromEntries(new FormData(form)));notify(result.message);await navigate("customers");}catch(error){notify(error.message,true);}});
}

async function renderProducts(content) {
  const rows=await invoke("billing:products");
  const visibleRows=rows.filter(row=>row.status==="ACTIVE"||row.invoice_count===0);
  const maxProducts = state.license?.maxProducts ?? null;
  const quotaNotice = maxProducts !== null
    ? `<div class="notice ${rows.length >= maxProducts ? "error" : ""}">Free Starter Plan: <b>${rows.length} / ${maxProducts}</b> products used.${rows.length >= maxProducts ? " Upgrade to a paid plan to add more products." : ""}</div>`
    : "";
  content.innerHTML=`${pageHeader("Local inventory","Products","Barcode-ready products, pricing, GST and stock stored in SQLite.",`<div class="invoice-actions"><button class="button secondary" id="excel-template-products">Template</button><button class="button secondary" id="excel-import-products">Import Excel</button><button class="button secondary" id="excel-export-products">Export Excel</button><button class="button" id="new-product">Add product</button></div>`)}${quotaNotice}<section class="surface">${visibleRows.length?`<div class="table-wrap"><table><thead><tr><th>Product</th><th>SKU / Barcode</th><th>Category</th><th>Purchase</th><th>Selling</th><th>GST</th><th>Stock</th><th>Status</th><th></th></tr></thead><tbody>${visibleRows.map(row=>`<tr data-filter-row><td><b>${esc(row.name)}</b><small class="table-sub">${esc(row.hsn_sac?`HSN/SAC ${row.hsn_sac}`:row.description||"")}</small></td><td><span class="mono">${esc(row.sku)}</span><small class="table-sub mono">${esc(row.barcode||"No barcode")}</small></td><td>${esc(row.category||"—")}</td><td>${money(row.purchase_price_in_paise)}</td><td><b>${money(row.price_in_paise)}</b></td><td>${row.tax_rate_basis_points/100}%</td><td>${row.stock_quantity} ${esc(row.unit)}</td><td>${status(row.status)}</td><td class="actions"><button class="link-button" data-edit-product="${esc(row.id)}">Edit</button> <button class="link-button danger-text" data-delete-product="${esc(row.id)}" data-name="${esc(row.name)}">Delete</button></td></tr>`).join("")}</tbody></table></div>`:`<p class="empty">No active products in the catalogue.</p>`}</section>`;
  document.getElementById("new-product").addEventListener("click",()=>navigate("product-form"));
  document.getElementById("excel-template-products").addEventListener("click", async () => {
    try {
      const result = await invoke("excel:download-products-template");
      if (!result.canceled) notify(`Products template saved to ${result.path}`);
    } catch (error) { notify(error.message, true); }
  });
  document.getElementById("excel-export-products").addEventListener("click", async () => {
    try {
      const result = await invoke("excel:export-products");
      if (!result.canceled) notify(`Products exported to ${result.path}`);
    } catch (error) { notify(error.message, true); }
  });
  document.getElementById("excel-import-products").addEventListener("click", async () => {
    try {
      const result = await invoke("excel:import-products");
      if (result.canceled) return;
      let msg = `Excel import finished: ${result.addedCount} added, ${result.updatedCount} updated.`;
      if (result.errors && result.errors.length) {
        msg += ` (${result.errors.length} error(s): ${result.errors.slice(0, 3).join("; ")})`;
      }
      notify(msg, Boolean(result.errors && result.errors.length && !result.addedCount && !result.updatedCount));
      await renderProducts(content);
    } catch (error) { notify(error.message, true); }
  });
  content.querySelectorAll("[data-edit-product]").forEach(button=>button.addEventListener("click",()=>navigate("product-form",visibleRows.find(row=>row.id===button.dataset.editProduct))));
  content.querySelectorAll("[data-delete-product]").forEach(button=>button.addEventListener("click",async()=>{if(!await confirmAction(`Delete ${button.dataset.name}?`,"If this product has no invoice history it will be permanently deleted. Otherwise it will be removed from the catalogue while historical invoices remain intact."))return;try{const result=await invoke("billing:delete-product",{id:button.dataset.deleteProduct});notify(result.message);await navigate("products");}catch(error){notify(error.message,true);}}));
}

async function renderProductForm(content, product={}) {
  const generatedSku=product.id?product.sku:await invoke("billing:generate-sku");
  content.innerHTML=`${pageHeader("Local inventory",product.id?"Edit product":"Add product","Configure barcode, purchase and selling prices, GST, HSN/SAC and traceable opening stock.")}<form id="product-form" class="panel form-grid"><input type="hidden" name="id" value="${esc(product.id||"")}">${field("Product name","name",product.name,{required:true})}${field("SKU","sku",generatedSku,{required:true})}${field("Barcode","barcode",product.barcode)}${field("Category","category",product.category)}${field("HSN / SAC","hsnSac",product.hsn_sac)}${field("Unit","unit",product.unit||"unit",{required:true})}${field("Purchase price (₹)","purchasePrice",product.purchase_price_in_paise!==undefined?product.purchase_price_in_paise/100:"",{type:"number",step:"0.01",min:0})}${field("Selling price (₹)","price",product.price_in_paise!==undefined?product.price_in_paise/100:"",{type:"number",step:"0.01",min:0,required:true})}${field("GST rate (%)","taxRate",product.tax_rate_basis_points!==undefined?product.tax_rate_basis_points/100:0,{type:"number",step:"0.01",min:0,required:true})}${field(product.id?"Current stock":"Opening stock","stockQuantity",product.stock_quantity??0,{type:"number",step:"0.001",min:0,required:true})}${field("Low-stock threshold","lowStockThreshold",product.low_stock_threshold??"",{type:"number",step:"0.001",min:0})}<label class="field"><span>Status</span><select class="select" name="status"><option value="ACTIVE" ${product.status!=="INACTIVE"?"selected":""}>Active</option><option value="INACTIVE" ${product.status==="INACTIVE"?"selected":""}>Inactive</option></select></label>${field("Description","description",product.description,{textarea:true,full:true})}<div class="form-actions field full"><button type="button" class="button secondary" id="cancel">Cancel</button><button class="button">${product.id?"Update product":"Create product"}</button></div></form>`;
  document.getElementById("cancel").addEventListener("click",()=>navigate("products"));
  document.getElementById("product-form").addEventListener("submit",async(event)=>{event.preventDefault();const form=event.currentTarget;if(product.id&&!await confirmAction("Update product?","Save these product and stock changes locally?"))return;try{const result=await invoke("billing:save-product",Object.fromEntries(new FormData(form)));notify(result.message);await navigate("products");}catch(error){notify(error.message,true);}});
}

async function renderInventory(content) {
  const data = await invoke("billing:inventory");
  const activeProducts = data.products.filter((row) => row.status === "ACTIVE");
  content.innerHTML = `${pageHeader("Traceable local stock", "Inventory", "Purchases, returns and corrections create an auditable movement instead of silently overwriting stock.")}<section class="panel"><form id="stock-form" class="form-grid"><label class="field full"><span>Product</span><select class="select" name="productId" required><option value="">Select product</option>${activeProducts.map((row) => `<option value="${esc(row.id)}">${esc(row.name)} · ${esc(row.sku)} · ${row.stock_quantity} ${esc(row.unit)}</option>`).join("")}</select></label><label class="field"><span>Movement</span><select class="select" name="movementType"><option value="PURCHASE">Purchase / Stock in</option><option value="RETURN">Sales return / Stock in</option><option value="ADJUSTMENT">Set counted stock</option></select></label>${field("Quantity", "quantity", "", { type: "number", step: "0.001", min: 0, required: true })}${field("Reference", "reference")}${field("Notes", "notes") }<div class="form-actions field full"><button class="button">Update stock</button></div></form></section><section class="surface"><div class="surface-head"><h2>Current stock</h2><span class="muted">${data.products.length} products</span></div><div class="table-wrap"><table><thead><tr><th>Product</th><th>Category</th><th>Current stock</th><th>Low-stock level</th><th>Value at cost</th><th>Status</th></tr></thead><tbody>${data.products.map((row) => `<tr data-filter-row><td><b>${esc(row.name)}</b><small class="table-sub mono">${esc(row.sku)}</small></td><td>${esc(row.category || "—")}</td><td class="${row.stock_quantity <= row.effective_low_stock_threshold ? "low-stock" : ""}">${row.stock_quantity} ${esc(row.unit)}</td><td>${row.effective_low_stock_threshold} ${esc(row.unit)}</td><td>${money(row.purchase_price_in_paise * row.stock_quantity)}</td><td>${status(row.status)}</td></tr>`).join("")}</tbody></table></div></section><section class="surface"><div class="surface-head"><h2>Stock movement history</h2><span class="muted">Latest 250 entries</span></div>${data.movements.length ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Product</th><th>Type</th><th>Change</th><th>Balance</th><th>Reference / Notes</th></tr></thead><tbody>${data.movements.map((row) => `<tr data-filter-row><td>${date(row.created_at, true)}</td><td><b>${esc(row.product_name)}</b><small class="table-sub mono">${esc(row.sku)}</small></td><td>${status(row.movement_type)}</td><td class="${row.quantity_change > 0 ? "stock-in" : "stock-out"}">${row.quantity_change > 0 ? "+" : ""}${row.quantity_change} ${esc(row.unit)}</td><td>${row.quantity_after} ${esc(row.unit)}</td><td>${esc([row.reference_id, row.notes].filter(Boolean).join(" · ") || "—")}</td></tr>`).join("")}</tbody></table></div>` : `<p class="empty">No stock movements yet.</p>`}</section>`;
  document.getElementById("stock-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const label = data.movementType === "ADJUSTMENT" ? "Set counted stock?" : "Record stock movement?";
    if (!await confirmAction(label, "This change will update current stock and add a permanent inventory history entry.")) return;
    try { const result = await invoke("billing:adjust-stock", data); notify(result.message); await navigate("inventory"); } catch (error) { notify(error.message, true); }
  });
}

async function renderInvoices(content) {
  const rows=await invoke("billing:invoices");content.innerHTML=`${pageHeader("Local sales","Invoices","Create, view and print invoices without internet.",`<button class="button" id="new-invoice">Create invoice</button>`)}<section class="surface">${invoiceTable(rows)}</section>`;document.getElementById("new-invoice").addEventListener("click",()=>navigate("invoice-form"));bindInvoiceLinks(content);
}

async function renderInvoiceForm(content) {
  const [customers,products,business]=await Promise.all([invoke("billing:customers"),invoke("billing:products"),invoke("billing:settings")]);
  const activeCustomers=customers.filter(row=>row.status==="ACTIVE"),activeProducts=products.filter(row=>row.status==="ACTIVE"&&row.stock_quantity>0);
  if(!activeProducts.length){content.innerHTML=`${pageHeader("Local invoice","Products required","Add an active product with available stock before creating an invoice.",`<button class="button" id="go-products">Open products</button>`)}`;document.getElementById("go-products").addEventListener("click",()=>navigate("products"));return;}
  const productOptions=(selected="")=>`<option value="">Select product</option>${activeProducts.map(row=>`<option value="${esc(row.id)}" ${selected===row.id?"selected":""}>${esc(row.name)} · ${esc(row.sku)} · ${money(row.price_in_paise)} · Stock ${row.stock_quantity}</option>`).join("")}`;
  content.innerHTML=`${pageHeader("Local invoice","Create professional invoice","Stock, GST split and invoice numbering are committed in one SQLite transaction.")}<form id="invoice-form" class="panel"><div class="form-grid"><label class="field"><span>Customer type</span><select class="select" id="customer-mode"><option value="saved">Saved customer</option><option value="walkin">Walk-in customer</option></select></label><label class="field" id="saved-customer"><span>Customer</span><select class="select" name="customerId"><option value="">Select customer</option>${activeCustomers.map(row=>`<option value="${esc(row.id)}">${esc(row.name)} · ${esc(row.phone)}</option>`).join("")}</select></label><div id="walkin-fields" class="field full" hidden><div class="form-grid">${field("Customer name","walkInName")}${field("Mobile number","walkInPhone")}</div></div>${field("Invoice date","issuedAt",today(),{type:"date",required:true})}${field("Due date","dueAt",inputDate(7),{type:"date"})}<label class="field"><span>GST treatment</span><select class="select" name="taxType" id="invoice-tax-type"><option value="INTRA_STATE">Intra-state · CGST + SGST</option><option value="INTER_STATE">Inter-state · IGST</option></select></label>${field("Shipping address","shippingAddress","",{textarea:true,full:true})}${field("Notes","notes","",{textarea:true,full:true})}${field("Terms & conditions","terms",business.invoice_terms||"",{textarea:true,full:true})}</div><div class="surface" style="margin-top:22px"><div class="surface-head"><h2>Invoice items</h2><button type="button" class="button secondary" id="add-line">Add line</button></div><div id="invoice-lines" class="invoice-lines" style="padding:16px"></div></div><div id="invoice-preview" class="invoice-total"></div><div class="form-actions"><button type="button" class="button secondary" id="cancel">Cancel</button><button class="button">Create invoice</button></div></form>`;
  const lines=document.getElementById("invoice-lines");
  function addLine(selected="",quantity=1,discount=0){const wrapper=document.createElement("div");wrapper.className="invoice-line";wrapper.innerHTML=`<select class="select product-select" required>${productOptions(selected)}</select><input class="input quantity" aria-label="Quantity" type="number" min="0.001" step="0.001" value="${quantity}" required><input class="input discount" aria-label="Discount percentage" title="Discount %" type="number" min="0" max="100" step="0.01" value="${discount}"><button type="button" class="button danger remove-line">×</button>`;lines.append(wrapper);wrapper.querySelector(".remove-line").addEventListener("click",()=>{if(lines.children.length>1){wrapper.remove();preview();}});wrapper.querySelectorAll("select,input").forEach(element=>element.addEventListener("input",preview));}
  function preview(){let subtotal=0,discount=0,tax=0;lines.querySelectorAll(".invoice-line").forEach(line=>{const product=activeProducts.find(row=>row.id===line.querySelector("select").value);const quantity=Number(line.querySelector(".quantity").value)||0;const discountPercent=Math.min(100,Math.max(0,Number(line.querySelector(".discount").value)||0));if(product){const base=Math.round(product.price_in_paise*quantity);const reduction=Math.round(base*discountPercent/100);subtotal+=base;discount+=reduction;tax+=Math.round((base-reduction)*product.tax_rate_basis_points/10000);}});document.getElementById("invoice-preview").innerHTML=`<div><span>Subtotal</span><b>${money(subtotal)}</b></div><div><span>Discount</span><b>− ${money(discount)}</b></div><div><span>GST</span><b>${money(tax)}</b></div><div class="grand"><span>Total</span><b>${money(subtotal-discount+tax)}</b></div>`;}
  addLine();preview();document.getElementById("add-line").addEventListener("click",()=>addLine());document.getElementById("cancel").addEventListener("click",()=>navigate("invoices"));document.getElementById("customer-mode").addEventListener("change",event=>{const walkin=event.target.value==="walkin";document.getElementById("walkin-fields").hidden=!walkin;document.getElementById("saved-customer").hidden=walkin;});
  document.getElementById("invoice-form").addEventListener("submit",async(event)=>{event.preventDefault();const form=Object.fromEntries(new FormData(event.currentTarget));const walkin=document.getElementById("customer-mode").value==="walkin";const items=[...lines.querySelectorAll(".invoice-line")].map(line=>({productId:line.querySelector("select").value,quantity:line.querySelector(".quantity").value,discountPercent:line.querySelector(".discount").value}));try{const result=await invoke("billing:create-invoice",{...form,customerId:walkin?null:form.customerId,walkInName:walkin?form.walkInName:null,walkInPhone:walkin?form.walkInPhone:null,items});notify(`Invoice ${result.invoiceNumber} created.`);await navigate("invoice-view",result.id);}catch(error){notify(error.message,true);}});
}

async function renderInvoice(content,id){
  const [invoice,business,paymentQr]=await Promise.all([invoke("billing:invoice",{id}),invoke("billing:settings"),invoke("payment-qr:get")]);
  if(!invoice)throw new Error("Invoice not found.");
  const balance=invoice.total_in_paise-invoice.paid_in_paise;
  const cgst=invoice.items.reduce((sum,item)=>sum+Number(item.cgst_in_paise||0),0),sgst=invoice.items.reduce((sum,item)=>sum+Number(item.sgst_in_paise||0),0),igst=invoice.items.reduce((sum,item)=>sum+Number(item.igst_in_paise||0),0);
  const action=`<div class="screen-only invoice-actions"><button class="button secondary" id="back">Back</button><button class="button secondary" id="share-whatsapp">WhatsApp</button><button class="button secondary" id="share-email">Email</button><button class="button secondary" id="save-pdf">Save PDF</button><button class="button secondary" id="print-thermal">Print ${business.thermal_paper_width||80}mm</button><button class="button" id="print-a4">Print A4</button></div>`;
  const itemRows=invoice.items.map(item=>`<tr><td><b>${esc(item.description)}</b><small class="table-sub">${esc(item.sku)}${item.hsn_sac?` · HSN/SAC ${esc(item.hsn_sac)}`:""}</small></td><td>${item.quantity} ${esc(item.unit)}</td><td>${money(item.unit_price_in_paise)}</td><td>${money(item.discount_in_paise||0)}</td><td>${item.tax_rate_basis_points/100}%</td><td>${money(Number(item.taxable_in_paise||item.line_subtotal_in_paise)+item.line_tax_in_paise)}</td></tr>`).join("");
  const thermalItems=invoice.items.map(item=>`<tr><td>${esc(item.description)}<small>${item.quantity} × ${money(item.unit_price_in_paise)}</small></td><td>${money(Number(item.taxable_in_paise||item.line_subtotal_in_paise)+item.line_tax_in_paise)}</td></tr>`).join("");
  content.innerHTML=`${pageHeader("Customer invoice",invoice.invoice_number,`${invoice.customer_name} · ${date(invoice.issued_at)}`,action)}<article class="surface invoice-sheet a4-invoice"><header class="gst-invoice-head"><div><p class="eyebrow">Tax invoice</p><h1>${esc(business.company_name)}</h1><p>${esc(business.address)}</p><p>${esc([business.phone,business.email].filter(Boolean).join(" · "))}</p>${business.gstin?`<p><b>GSTIN:</b> ${esc(business.gstin)}</p>`:""}</div><div class="invoice-number"><span>Invoice number</span><b>${esc(invoice.invoice_number)}</b><span>Invoice date</span><b>${date(invoice.issued_at)}</b><span>Due date</span><b>${invoice.due_at?date(invoice.due_at):"On receipt"}</b></div></header><section class="invoice-addresses"><div><p class="eyebrow">Bill to</p><h2>${esc(invoice.customer_name)}</h2><p>${esc(invoice.customer_phone)}</p><p>${esc(invoice.customer_address)}</p>${invoice.customer_gstin?`<p><b>GSTIN:</b> ${esc(invoice.customer_gstin)}</p>`:""}</div><div><p class="eyebrow">Ship to</p><p>${esc(invoice.shipping_address||invoice.customer_address||"Same as billing address")}</p><p><b>GST treatment:</b> ${invoice.tax_type==="INTER_STATE"?"Inter-state (IGST)":"Intra-state (CGST + SGST)"}</p></div></section><div class="table-wrap invoice-items-table"><table><thead><tr><th>Product / HSN</th><th>Qty</th><th>Rate</th><th>Discount</th><th>GST</th><th>Total</th></tr></thead><tbody>${itemRows}</tbody></table></div><div class="invoice-total"><div><span>Subtotal</span><b>${money(invoice.subtotal_in_paise)}</b></div>${invoice.discount_in_paise?`<div><span>Discount</span><b>− ${money(invoice.discount_in_paise)}</b></div>`:""}${cgst?`<div><span>CGST</span><b>${money(cgst)}</b></div><div><span>SGST</span><b>${money(sgst)}</b></div>`:""}${igst?`<div><span>IGST</span><b>${money(igst)}</b></div>`:""}<div class="grand"><span>Grand total</span><b>${money(invoice.total_in_paise)}</b></div><div><span>Paid</span><b>${money(invoice.paid_in_paise)}</b></div><div><span>Balance</span><b>${money(balance)}</b></div></div>${paymentQr.configured&&balance>0?`<section class="invoice-payment-qr"><img src="${paymentQr.dataUrl}" alt="UPI payment QR"><div><b>Scan to pay ${money(balance)}</b><p>Use this QR for the outstanding invoice balance.</p></div></section>`:""}${invoice.notes?`<section class="invoice-copy"><b>Notes</b><p>${esc(invoice.notes)}</p></section>`:""}${invoice.terms?`<section class="invoice-copy"><b>Terms & conditions</b><p>${esc(invoice.terms)}</p></section>`:""}${business.invoice_footer?`<footer class="invoice-footer">${esc(business.invoice_footer)}</footer>`:""}</article><article class="thermal-receipt receipt-${business.thermal_paper_width===58?58:80}"><header><h1>${esc(business.company_name)}</h1><p>${esc(business.address)}</p>${business.gstin?`<p>GSTIN: ${esc(business.gstin)}</p>`:""}<p>${esc(business.phone)}</p></header><div class="receipt-rule"></div><p><b>${esc(invoice.invoice_number)}</b><br>${date(invoice.issued_at,true)}<br>Customer: ${esc(invoice.customer_name)} · ${esc(invoice.customer_phone)}</p><div class="receipt-rule"></div><table><tbody>${thermalItems}</tbody></table><div class="receipt-rule"></div><dl><div><dt>Subtotal</dt><dd>${money(invoice.subtotal_in_paise)}</dd></div>${invoice.discount_in_paise?`<div><dt>Discount</dt><dd>− ${money(invoice.discount_in_paise)}</dd></div>`:""}<div><dt>GST</dt><dd>${money(invoice.tax_in_paise)}</dd></div><div class="receipt-grand"><dt>Total</dt><dd>${money(invoice.total_in_paise)}</dd></div><div><dt>Paid</dt><dd>${money(invoice.paid_in_paise)}</dd></div><div><dt>Balance</dt><dd>${money(balance)}</dd></div></dl><div class="receipt-rule"></div><footer>${esc(business.invoice_footer||"Thank you for your business.")}</footer></article>${balance>0?`<div class="screen-only" style="margin-top:18px"><button class="button" id="record-payment">Record payment</button></div>`:""}`;
  function printMode(mode){document.body.dataset.printMode=mode;window.print();}
  document.getElementById("back").addEventListener("click",()=>navigate("invoices"));
  document.getElementById("print-a4").addEventListener("click",()=>printMode("a4"));
  document.getElementById("print-thermal").addEventListener("click",()=>printMode("thermal"));
  document.getElementById("save-pdf").addEventListener("click",async()=>{document.body.dataset.printMode="a4";try{const result=await invoke("document:save-pdf",{fileName:invoice.invoice_number,pageSize:"A4",kind:"invoice"});if(!result.canceled)notify(`Invoice PDF saved to ${result.path}`);}catch(error){notify(error.message,true);}finally{delete document.body.dataset.printMode;}});
  const shareMessage=`Hello ${invoice.customer_name},\n\nYour invoice ${invoice.invoice_number} from ${business.company_name} is ready.\nTotal: ${money(invoice.total_in_paise)}\nPayment status: ${invoice.status}\n\nThank you.`;
  document.getElementById("share-whatsapp").addEventListener("click",async()=>{try{await invoke("external:whatsapp",{phone:invoice.customer_phone,message:shareMessage,invoiceNumber:invoice.invoice_number});}catch(error){notify(error.message,true);}});
  document.getElementById("share-email").addEventListener("click",async()=>{try{await invoke("external:email",{email:invoice.customer_email,subject:`Invoice ${invoice.invoice_number} from ${business.company_name}`,body:shareMessage,invoiceNumber:invoice.invoice_number});}catch(error){notify(error.message,true);}});
  document.getElementById("record-payment")?.addEventListener("click",()=>navigate("payment-form",id));
  if(state.autoPrintInvoice){state.autoPrintInvoice=false;setTimeout(()=>printMode(invoice.sale_mode==="POS"?"thermal":"a4"),250);}
}

async function renderPayments(content){const rows=await invoke("billing:payments");content.innerHTML=`${pageHeader("Local receipts","Payments","Payments are reconciled against local invoices.",`<button class="button" id="new-payment">Record payment</button>`)}<section class="surface">${rows.length?`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>Method</th><th>Reference</th><th>Amount</th></tr></thead><tbody>${rows.map(row=>`<tr data-filter-row><td>${date(row.paid_at)}</td><td>${esc(row.invoice_number)}</td><td>${esc(row.customer_name)}</td><td>${esc(row.method.replaceAll("_"," "))}</td><td>${esc(row.reference||"—")}</td><td><b>${money(row.amount_in_paise)}</b></td></tr>`).join("")}</tbody></table></div>`:`<p class="empty">No local payments yet.</p>`}</section>`;document.getElementById("new-payment").addEventListener("click",()=>navigate("payment-form"));}

async function renderPaymentForm(content,selectedId=""){const invoices=(await invoke("billing:invoices")).filter(row=>!["PAID","CANCELLED"].includes(row.status)&&row.total_in_paise>row.paid_in_paise);if(!invoices.length){content.innerHTML=pageHeader("Local receipts","No unpaid invoices","All invoices are paid or no invoices have been created.");return;}content.innerHTML=`${pageHeader("Local receipt","Record payment","Selecting an invoice fills its outstanding balance automatically.")}<form id="payment-form" class="panel form-grid"><label class="field full"><span>Invoice</span><select class="select" name="invoiceId" id="payment-invoice" required><option value="">Select invoice</option>${invoices.map(row=>`<option value="${esc(row.id)}" data-balance="${(row.total_in_paise-row.paid_in_paise)/100}" ${row.id===selectedId?"selected":""}>${esc(row.invoice_number)} · ${esc(row.customer_name)} · Balance ${money(row.total_in_paise-row.paid_in_paise)}</option>`).join("")}</select></label>${field("Amount (₹)","amount","",{type:"number",step:"0.01",min:0,required:true})}<label class="field"><span>Payment method</span><select class="select" name="method"><option>CASH</option><option>UPI</option><option>CARD</option><option value="BANK_TRANSFER">Bank transfer</option><option>OTHER</option></select></label>${field("Paid date","paidAt",today(),{type:"date",required:true})}${field("Reference","reference")}${field("Notes","notes","",{textarea:true,full:true})}<div class="form-actions field full"><button type="button" id="cancel" class="button secondary">Cancel</button><button class="button">Record payment</button></div></form>`;const select=document.getElementById("payment-invoice"),amount=document.querySelector('[name="amount"]');function fill(){amount.value=select.selectedOptions[0]?.dataset.balance||"";}select.addEventListener("change",fill);if(selectedId)fill();document.getElementById("cancel").addEventListener("click",()=>navigate("payments"));document.getElementById("payment-form").addEventListener("submit",async event=>{event.preventDefault();try{const result=await invoke("billing:record-payment",Object.fromEntries(new FormData(event.currentTarget)));notify(result.message);await navigate("payments");}catch(error){notify(error.message,true);}});}

async function renderReports(content, range = {}) {
  const defaultFrom = new Date(); defaultFrom.setDate(1);
  const from = range.from || defaultFrom.toISOString().slice(0, 10);
  const to = range.to || today();
  const data = await invoke("billing:reports", { from, to });
  const max = Math.max(...data.monthly.map((row) => row.sales), 1);
  const invoiceRows = data.invoices.map((row) => `<tr><td>${date(row.issued_at)}</td><td>${esc(row.invoice_number)}</td><td>${esc(row.customer_name)}</td><td>${status(row.status)}</td><td>${money(row.total_in_paise)}</td><td>${money(row.paid_in_paise)}</td><td>${money(row.total_in_paise-row.paid_in_paise)}</td></tr>`).join("");
  content.innerHTML = `${pageHeader("Local analytics","Reports & exports",`Sales from ${date(from)} to ${date(to)}.`)}<form id="report-range" class="panel report-controls screen-only"><div class="report-filter">${field("From", "from", from, { type: "date", required: true })}${field("To", "to", to, { type: "date", required: true })}<button class="button">Apply</button></div><div class="invoice-actions"><button type="button" class="button secondary" data-export="csv">CSV</button><button type="button" class="button secondary" data-export="xls">Excel</button><button type="button" class="button" id="report-pdf">Save PDF</button></div></form><section class="cards"><article class="card"><small>Total sales</small><strong>${money(data.totals.sales)}</strong></article><article class="card"><small>Collected</small><strong>${money(data.totals.received)}</strong></article><article class="card"><small>Outstanding</small><strong>${money(data.totals.outstanding)}</strong></article><article class="card"><small>Invoices</small><strong>${data.totals.invoices}</strong></article></section><div class="dashboard-grid"><section class="surface"><div class="surface-head"><h2>Monthly sales</h2></div>${data.monthly.length?`<div class="trend-chart">${data.monthly.map(row=>`<div class="trend-row"><span>${esc(row.month)}</span><i><b style="width:${Math.max(2,row.sales/max*100)}%"></b></i><strong>${money(row.sales)}</strong></div>`).join("")}</div>`:`<p class="empty">No sales data in this period.</p>`}</section><section class="surface"><div class="surface-head"><h2>Payment summary</h2></div>${data.paymentMethods.length?`<div class="compact-list">${data.paymentMethods.map(row=>`<div><span><b>${esc(row.method.replaceAll("_"," "))}</b><small>${row.payment_count} payment${row.payment_count===1?"":"s"}</small></span><strong>${money(row.amount_in_paise)}</strong></div>`).join("")}</div>`:`<p class="empty">No payments in this period.</p>`}</section></div><section class="surface report-invoices"><div class="surface-head"><h2>Invoices</h2><span>${data.invoices.length} records</span></div>${data.invoices.length?`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>Status</th><th>Total</th><th>Collected</th><th>Balance</th></tr></thead><tbody>${invoiceRows}</tbody></table></div>`:`<p class="empty">No invoices in this period.</p>`}</section>`;
  document.getElementById("report-range").addEventListener("submit", (event) => { event.preventDefault(); renderReports(content, Object.fromEntries(new FormData(event.currentTarget))); });
  function csvCell(value) { return `"${String(value ?? "").replaceAll('"', '""')}"`; }
  const exportRows = [["Date","Invoice","Customer","Status","Total (INR)","Collected (INR)","Balance (INR)"], ...data.invoices.map((row) => [row.issued_at.slice(0,10),row.invoice_number,row.customer_name,row.status,(row.total_in_paise/100).toFixed(2),(row.paid_in_paise/100).toFixed(2),((row.total_in_paise-row.paid_in_paise)/100).toFixed(2)])];
  content.querySelectorAll("[data-export]").forEach((button) => button.addEventListener("click", async () => {
    try {
      const format = button.dataset.export;
      const contentValue = format === "csv" ? `\ufeff${exportRows.map((row) => row.map(csvCell).join(",")).join("\r\n")}` : `\ufeff<html><head><meta charset="utf-8"></head><body><table>${exportRows.map((row,index)=>`<tr>${row.map((cell)=>`<${index?"td":"th"}>${esc(cell)}</${index?"td":"th"}>`).join("")}</tr>`).join("")}</table></body></html>`;
      const result = await invoke("file:save-export", { format, content: contentValue, fileName: `sales-report-${from}-to-${to}` });
      if (!result.canceled) notify(`Report saved to ${result.path}`);
    } catch (error) { notify(error.message, true); }
  }));
  document.getElementById("report-pdf").addEventListener("click", async () => { try { const result = await invoke("document:save-pdf", { fileName: `sales-report-${from}-to-${to}`, pageSize: "A4", kind: "report" }); if (!result.canceled) notify(`Report PDF saved to ${result.path}`); } catch (error) { notify(error.message, true); } });
}

async function renderCalculator(content) {
  content.innerHTML = `${pageHeader("Utility Tools", "GST Calculator", "Offline GST calculator with price breakup, standard tax slabs, and inclusive/exclusive calculation.")}
  <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 24px; max-width: 960px;">
    <section class="card" style="padding: 24px;">
      <div style="display: flex; gap: 8px; margin-bottom: 20px; background: #f2f4f7; padding: 4px; border-radius: 4px;">
        <button type="button" id="calc-exclusive" class="button" style="flex: 1; font-size: 12px; padding: 8px;">Exclusive (+ Add GST)</button>
        <button type="button" id="calc-inclusive" class="button secondary" style="flex: 1; font-size: 12px; padding: 8px;">Inclusive (− Remove GST)</button>
      </div>

      <label class="field" style="margin-bottom: 16px;">
        <span id="calc-amount-label">Base Price / Amount (₹)</span>
        <div style="position: relative; display: flex; align-items: center;">
          <span style="position: absolute; left: 12px; font-weight: 600; color: #667085;">₹</span>
          <input type="number" id="calc-amount" class="input" value="1000" min="0" step="any" style="padding-left: 28px; font-size: 16px; font-weight: 600; height: 44px;">
        </div>
        <div style="display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap;">
          <button type="button" class="button secondary" data-add="100" style="padding: 3px 8px; font-size: 11px;">+100</button>
          <button type="button" class="button secondary" data-add="500" style="padding: 3px 8px; font-size: 11px;">+500</button>
          <button type="button" class="button secondary" data-add="1000" style="padding: 3px 8px; font-size: 11px;">+1,000</button>
          <button type="button" class="button secondary" data-add="5000" style="padding: 3px 8px; font-size: 11px;">+5,000</button>
        </div>
      </label>

      <label class="field" style="margin-bottom: 16px;">
        <span>GST Rate Slab (%)</span>
        <div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-top: 4px;">
          <button type="button" class="button secondary" data-rate="0" style="padding: 8px 4px; font-size: 11px;">0%</button>
          <button type="button" class="button secondary" data-rate="5" style="padding: 8px 4px; font-size: 11px;">5%</button>
          <button type="button" class="button secondary" data-rate="12" style="padding: 8px 4px; font-size: 11px;">12%</button>
          <button type="button" class="button" data-rate="18" style="padding: 8px 4px; font-size: 11px;">18%</button>
          <button type="button" class="button secondary" data-rate="28" style="padding: 8px 4px; font-size: 11px;">28%</button>
        </div>
        <div style="display: flex; align-items: center; gap: 8px; margin-top: 8px;">
          <span style="font-size: 11px; color: #667085;">Custom rate:</span>
          <input type="number" id="calc-custom-rate" class="input" value="18" min="0" max="100" step="0.1" style="width: 80px; height: 32px; font-size: 12px;">
          <span style="font-size: 12px; color: #667085;">%</span>
        </div>
      </label>

      <div style="margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--line);">
        <span style="font-size: 12px; font-weight: 600; color: #475467; display: block; margin-bottom: 6px;">Tax Treatment</span>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
          <button type="button" id="calc-intra" class="button" style="text-align: left; padding: 8px 12px; font-size: 11px;">
            <b>Intra-State</b><br><small style="color: rgba(255,255,255,0.8);">CGST + SGST (50% each)</small>
          </button>
          <button type="button" id="calc-inter" class="button secondary" style="text-align: left; padding: 8px 12px; font-size: 11px;">
            <b>Inter-State</b><br><small class="muted">IGST (Full rate)</small>
          </button>
        </div>
      </div>

      <div style="display: flex; justify-content: flex-end; margin-top: 16px;">
        <button type="button" id="calc-reset" class="button secondary" style="font-size: 11px;">Reset</button>
      </div>
    </section>

    <section class="card" style="padding: 24px; display: flex; flex-direction: column; justify-content: space-between;">
      <div>
        <div style="display: flex; justify-content: space-between; align-items: center; padding-bottom: 12px; border-bottom: 1px solid var(--line);">
          <div>
            <p class="eyebrow" style="margin: 0; color: var(--brand);">Calculated Result</p>
            <h3 style="margin: 4px 0 0; font-size: 18px;">Price Breakup</h3>
          </div>
          <span id="calc-badge-rate" class="status active" style="font-weight: 700;">18% GST</span>
        </div>

        <div style="margin-top: 20px; display: flex; flex-direction: column; gap: 12px;">
          <div style="display: flex; justify-content: space-between; font-size: 13px;">
            <span class="muted">Base / Net Price</span>
            <b id="calc-out-base">₹0.00</b>
          </div>
          <div id="calc-cgst-row" style="display: flex; justify-content: space-between; font-size: 12px; padding-left: 12px; color: #475467;">
            <span id="calc-cgst-label">• CGST (9.0%)</span>
            <span id="calc-out-cgst">₹0.00</span>
          </div>
          <div id="calc-sgst-row" style="display: flex; justify-content: space-between; font-size: 12px; padding-left: 12px; color: #475467;">
            <span id="calc-sgst-label">• SGST (9.0%)</span>
            <span id="calc-out-sgst">₹0.00</span>
          </div>
          <div id="calc-igst-row" style="display: none; justify-content: space-between; font-size: 12px; padding-left: 12px; color: #475467;">
            <span id="calc-igst-label">• IGST (18%)</span>
            <span id="calc-out-igst">₹0.00</span>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 13px; padding-top: 8px; border-top: 1px dashed var(--line);">
            <span style="font-weight: 600;">Total GST Amount</span>
            <b id="calc-out-gst" style="color: var(--brand);">+ ₹0.00</b>
          </div>

          <div style="margin-top: 16px; padding: 16px; background: #eef7f5; border: 1px solid #bddbd7; border-radius: 4px;">
            <div style="display: flex; justify-content: space-between; align-items: baseline;">
              <div>
                <small style="text-transform: uppercase; letter-spacing: 0.1em; color: var(--brand); font-weight: 700; font-size: 10px;">Final Payable Amount</small>
                <h2 id="calc-out-total" style="margin: 4px 0 0; font-size: 24px; color: var(--ink);">₹0.00</h2>
              </div>
              <small id="calc-out-mode" class="muted" style="font-size: 11px;">GST Added</small>
            </div>
          </div>
        </div>
      </div>

      <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--line);">
        <button type="button" id="calc-copy" class="button" style="width: 100%; justify-content: center;">Copy Calculation Breakdown</button>
      </div>
    </section>
  </div>`;

  let isInclusive = false;
  let taxType = "INTRA";
  let rate = 18;

  const amountInput = document.getElementById("calc-amount");
  const customRateInput = document.getElementById("calc-custom-rate");
  const exclusiveBtn = document.getElementById("calc-exclusive");
  const inclusiveBtn = document.getElementById("calc-inclusive");
  const intraBtn = document.getElementById("calc-intra");
  const interBtn = document.getElementById("calc-inter");
  const amountLabel = document.getElementById("calc-amount-label");

  function calculate() {
    const rawAmount = Math.max(0, parseFloat(amountInput.value) || 0);
    const effectiveRate = Math.max(0, rate || 0);

    let baseAmount = 0;
    let totalGst = 0;
    let finalAmount = 0;

    if (isInclusive) {
      baseAmount = effectiveRate === 0 ? rawAmount : (rawAmount * 100) / (100 + effectiveRate);
      totalGst = rawAmount - baseAmount;
      finalAmount = rawAmount;
    } else {
      baseAmount = rawAmount;
      totalGst = (rawAmount * effectiveRate) / 100;
      finalAmount = baseAmount + totalGst;
    }

    const halfGst = totalGst / 2;

    document.getElementById("calc-badge-rate").textContent = `${effectiveRate}% GST`;
    document.getElementById("calc-out-base").textContent = money(Math.round(baseAmount * 100));
    document.getElementById("calc-out-gst").textContent = `+ ${money(Math.round(totalGst * 100))}`;
    document.getElementById("calc-out-total").textContent = money(Math.round(finalAmount * 100));
    document.getElementById("calc-out-mode").textContent = isInclusive ? "GST Included" : "GST Added";

    if (taxType === "INTRA") {
      document.getElementById("calc-cgst-row").style.display = "flex";
      document.getElementById("calc-sgst-row").style.display = "flex";
      document.getElementById("calc-igst-row").style.display = "none";
      document.getElementById("calc-cgst-label").textContent = `• CGST (${(effectiveRate / 2).toFixed(1)}%)`;
      document.getElementById("calc-sgst-label").textContent = `• SGST (${(effectiveRate / 2).toFixed(1)}%)`;
      document.getElementById("calc-out-cgst").textContent = money(Math.round(halfGst * 100));
      document.getElementById("calc-out-sgst").textContent = money(Math.round(halfGst * 100));
    } else {
      document.getElementById("calc-cgst-row").style.display = "none";
      document.getElementById("calc-sgst-row").style.display = "none";
      document.getElementById("calc-igst-row").style.display = "flex";
      document.getElementById("calc-igst-label").textContent = `• IGST (${effectiveRate}%)`;
      document.getElementById("calc-out-igst").textContent = money(Math.round(totalGst * 100));
    }
  }

  exclusiveBtn.addEventListener("click", () => {
    isInclusive = false;
    exclusiveBtn.className = "button";
    inclusiveBtn.className = "button secondary";
    amountLabel.textContent = "Base Price / Amount (₹)";
    calculate();
  });

  inclusiveBtn.addEventListener("click", () => {
    isInclusive = true;
    inclusiveBtn.className = "button";
    exclusiveBtn.className = "button secondary";
    amountLabel.textContent = "Total Amount (₹ with GST)";
    calculate();
  });

  intraBtn.addEventListener("click", () => {
    taxType = "INTRA";
    intraBtn.className = "button";
    intraBtn.querySelector("small").style.color = "rgba(255,255,255,0.8)";
    interBtn.className = "button secondary";
    interBtn.querySelector("small").style.color = "";
    calculate();
  });

  interBtn.addEventListener("click", () => {
    taxType = "INTER";
    interBtn.className = "button";
    interBtn.querySelector("small").style.color = "rgba(255,255,255,0.8)";
    intraBtn.className = "button secondary";
    intraBtn.querySelector("small").style.color = "";
    calculate();
  });

  amountInput.addEventListener("input", calculate);
  customRateInput.addEventListener("input", (e) => {
    rate = parseFloat(e.target.value) || 0;
    content.querySelectorAll("[data-rate]").forEach((btn) => {
      btn.className = parseFloat(btn.dataset.rate) === rate ? "button" : "button secondary";
    });
    calculate();
  });

  content.querySelectorAll("[data-rate]").forEach((btn) => {
    btn.addEventListener("click", () => {
      rate = parseFloat(btn.dataset.rate);
      customRateInput.value = rate;
      content.querySelectorAll("[data-rate]").forEach((b) => {
        b.className = b === btn ? "button" : "button secondary";
      });
      calculate();
    });
  });

  content.querySelectorAll("[data-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const add = parseFloat(btn.dataset.add) || 0;
      const current = parseFloat(amountInput.value) || 0;
      amountInput.value = Math.round(current + add);
      calculate();
    });
  });

  document.getElementById("calc-reset").addEventListener("click", () => {
    amountInput.value = "1000";
    rate = 18;
    customRateInput.value = 18;
    content.querySelectorAll("[data-rate]").forEach((b) => {
      b.className = parseFloat(b.dataset.rate) === 18 ? "button" : "button secondary";
    });
    isInclusive = false;
    exclusiveBtn.className = "button";
    inclusiveBtn.className = "button secondary";
    amountLabel.textContent = "Base Price / Amount (₹)";
    taxType = "INTRA";
    intraBtn.className = "button";
    intraBtn.querySelector("small").style.color = "rgba(255,255,255,0.8)";
    interBtn.className = "button secondary";
    interBtn.querySelector("small").style.color = "";
    calculate();
  });

  document.getElementById("calc-copy").addEventListener("click", () => {
    const rawAmount = Math.max(0, parseFloat(amountInput.value) || 0);
    const effectiveRate = Math.max(0, rate || 0);
    const baseAmount = isInclusive ? (effectiveRate === 0 ? rawAmount : (rawAmount * 100) / (100 + effectiveRate)) : rawAmount;
    const totalGst = isInclusive ? (rawAmount - baseAmount) : ((rawAmount * effectiveRate) / 100);
    const finalAmount = isInclusive ? rawAmount : (baseAmount + totalGst);

    const text = [
      `GST Calculation (${isInclusive ? "GST Inclusive" : "GST Exclusive"}):`,
      `Base / Net Amount: ₹${baseAmount.toFixed(2)}`,
      `GST Rate: ${effectiveRate}%`,
      taxType === "INTRA"
        ? `CGST (${(effectiveRate / 2).toFixed(1)}%): ₹${(totalGst / 2).toFixed(2)}\nSGST (${(effectiveRate / 2).toFixed(1)}%): ₹${(totalGst / 2).toFixed(2)}`
        : `IGST (${effectiveRate}%): ₹${totalGst.toFixed(2)}`,
      `Total GST: ₹${totalGst.toFixed(2)}`,
      `Total Final Amount: ₹${finalAmount.toFixed(2)}`,
    ].join("\n");

    navigator.clipboard.writeText(text).then(() => {
      notify("Calculation breakdown copied to clipboard.");
    }).catch(() => {});
  });

  calculate();
}

async function renderSettings(content){const [business,security,paymentQr,activity]=await Promise.all([invoke("billing:settings"),invoke("security:status"),invoke("payment-qr:get"),invoke("activity:list")]);state.security=security;  const cloudLocked = Boolean(state.license?.isFreePlan || state.license?.allowCloudBackup === false);
  const cloudSection = cloudLocked
    ? `<section class="surface" style="padding:24px"><p class="eyebrow">Paid plan feature</p><h2 style="margin-top:7px">Cloud backup, Online Billing &amp; Swiggy/Zomato Sync</h2><p class="muted">You are currently on the <b>${esc(state.license?.planName || "Free Starter")}</b> plan (Unlimited offline validity${state.license?.maxProducts ? `, up to ${state.license.maxProducts} products` : ""}). Upgrade to a paid plan to unlock encrypted Cloud Backup &amp; Restore, Online Billing, and Gmail delivery order sync.</p><div class="form-actions"><button type="button" class="button" id="upgrade-cloud-plan">Upgrade to Paid Plan</button><button class="button secondary" id="validate-license">Validate license online</button></div></section>`
    : `<section class="surface" style="padding:24px"><p class="eyebrow">Optional online migration</p><h2 style="margin-top:7px">Cloud backup and restore</h2><p class="muted">Local SQLite remains the source of truth. Each explicit backup creates a separate encrypted recovery point.</p><p class="warning">Restoring replaces the current local billing database. A complete SQLite safety copy is created automatically before replacement.</p><div id="cloud-status" class="notice">Cloud status has not been checked.</div><div id="cloud-history"></div><div class="cloud-grid"><article class="cloud-card"><h3>Backup to cloud</h3><p class="muted">Upload a new encrypted version without deleting earlier recovery points.</p><button class="button" id="cloud-backup">Backup local data</button></article><article class="cloud-card"><h3>Restore from cloud</h3><p class="muted">Choose a recovery point above, then restore it after activating this computer.</p><button class="button secondary" id="cloud-restore">Restore selected backup</button></article></div><div class="form-actions"><button class="button secondary" id="validate-license">Validate license online</button></div></section>`;
  content.innerHTML=`${pageHeader("This computer","Settings","Business identity, security, payment, invoice and encrypted cloud configuration.")}<form id="settings-form" class="panel form-grid">${field("Business name","companyName",business.company_name,{required:true})}${field("Contact person","contactPerson",business.contact_person)}${field("Email","email",business.email,{type:"email"})}${field("Phone","phone",business.phone)}${field("GSTIN","gstin",business.gstin)}${field("State code","stateCode",business.state_code)}${field("Invoice prefix","invoicePrefix",business.invoice_prefix,{required:true})}${field("Low-stock threshold","lowStockThreshold",business.low_stock_threshold,{type:"number",step:"0.001",min:0})}<label class="field"><span>Thermal receipt width</span><select class="select" name="thermalPaperWidth"><option value="80" ${business.thermal_paper_width!==58?"selected":""}>80 mm</option><option value="58" ${business.thermal_paper_width===58?"selected":""}>58 mm</option></select></label>${field("Address","address",business.address,{textarea:true,full:true})}${field("Default invoice terms","invoiceTerms",business.invoice_terms,{textarea:true,full:true})}${field("Invoice / receipt footer","invoiceFooter",business.invoice_footer,{textarea:true,full:true})}<div class="form-actions field full"><button class="button">Save local settings</button></div></form><div class="settings-grid"><section class="surface settings-card"><p class="eyebrow">Software</p><h2>Software updates</h2><p class="muted">Check for updates to AV Smartbilling Desktop.</p><div id="update-status" class="notice">AV Smartbilling Desktop v0.3.0 is installed.</div><div class="form-actions"><button class="button secondary" id="check-update-btn">Check for updates</button></div></section><section class="surface settings-card"><p class="eyebrow">Payment</p><h2>UPI payment QR</h2><p class="muted">Show your business QR during UPI checkout and on invoices with an outstanding balance.</p>${paymentQr.configured?`<img class="settings-qr" src="${paymentQr.dataUrl}" alt="Configured payment QR">`:"<p class=\"notice\">No payment QR configured.</p>"}<div class="form-actions"><button class="button" id="pick-payment-qr">${paymentQr.configured?"Replace":"Choose"} QR image</button>${paymentQr.configured?`<button class="button secondary" id="remove-payment-qr">Remove</button>`:""}</div></section><section class="surface settings-card"><p class="eyebrow">Security</p><h2>Application lock</h2><p class="muted">Protect local billing records with a 6-digit PIN and automatic inactivity lock.</p>${security.enabled?`<p class="notice">App lock is enabled · ${security.inactivityMinutes}-minute timeout${security.touchIdAvailable?" · Touch ID available":""}.</p><form id="disable-lock-form">${field("Current PIN","pin","",{type:"password",required:true,full:true})}<div class="form-actions"><button type="button" class="button secondary" id="lock-now">Lock now</button><button class="button danger">Disable lock</button></div></form>`:`<form id="enable-lock-form">${field("New 6-digit PIN","pin","",{type:"password",required:true,full:true})}<label class="field full"><span>Lock after inactivity</span><select class="select" name="inactivityMinutes"><option value="1">1 minute</option><option value="5" selected>5 minutes</option><option value="15">15 minutes</option><option value="30">30 minutes</option></select></label><div class="form-actions"><button class="button">Enable application lock</button></div></form>`}</section></div>${cloudSection}<section class="surface"><div class="surface-head"><h2>Security & activity history</h2><span>Latest ${activity.length}</span></div>${activity.length?`<div class="activity-list">${activity.slice(0,30).map(row=>`<div><span><b>${esc(row.action.replaceAll("_"," "))}</b><small>${esc(row.details||"Local desktop action")}</small></span><time>${date(row.createdAt,true)}</time></div>`).join("")}</div>`:`<p class="empty">No desktop activity recorded yet.</p>`}</section>`;
  document.getElementById("settings-form").addEventListener("submit",async event=>{event.preventDefault();try{const result=await invoke("billing:save-settings",Object.fromEntries(new FormData(event.currentTarget)));notify(result.message);state.business=await invoke("billing:settings");}catch(error){notify(error.message,true);}});
  document.getElementById("pick-payment-qr").addEventListener("click",async()=>{try{const result=await invoke("payment-qr:pick");if(!result.canceled){notify("Payment QR updated.");await renderSettings(content);}}catch(error){notify(error.message,true);}});
  document.getElementById("remove-payment-qr")?.addEventListener("click",async()=>{if(!await confirmAction("Remove payment QR?","The QR will no longer appear in UPI checkout or invoices."))return;try{await invoke("payment-qr:remove");notify("Payment QR removed.");await renderSettings(content);}catch(error){notify(error.message,true);}});
  document.getElementById("check-update-btn")?.addEventListener("click", async (event) => {
    event.currentTarget.disabled = true;
    event.currentTarget.textContent = "Checking…";
    const statusBox = document.getElementById("update-status");
    try {
      const res = await invoke("app:check-update");
      if (res.hasUpdate) {
        statusBox.className = "notice";
        statusBox.innerHTML = `<b>Update available: v${esc(res.latestVersion)}</b> (installed: v${esc(res.currentVersion)}).<br><small>${esc(res.releaseNotes || "A newer desktop version is available.")}</small>${res.updateUrl ? `<br><a href="${esc(res.updateUrl)}" target="_blank" style="color:#004d40;font-weight:600;margin-top:6px;display:inline-block">Download installer</a>` : ""}`;
        notify(`New version v${res.latestVersion} is available!`);
      } else {
        statusBox.className = "notice";
        statusBox.textContent = `You are on the latest version (v${res.currentVersion}).`;
        notify("You are using the latest version.");
      }
    } catch (err) {
      statusBox.className = "notice error";
      statusBox.textContent = `Update check failed: ${err.message}`;
      notify(err.message, true);
    } finally {
      event.currentTarget.disabled = false;
      event.currentTarget.textContent = "Check for updates";
    }
  });
  document.querySelectorAll('#enable-lock-form [name="pin"],#disable-lock-form [name="pin"]').forEach(input=>{input.inputMode="numeric";input.maxLength=6;input.pattern="[0-9]{6}";});
  document.getElementById("enable-lock-form")?.addEventListener("submit",async event=>{event.preventDefault();try{state.security=await invoke("security:configure",Object.fromEntries(new FormData(event.currentTarget)));state.unlocked=true;notify("Application lock enabled.");resetInactivityTimer();await renderSettings(content);}catch(error){notify(error.message,true);}});
  document.getElementById("disable-lock-form")?.addEventListener("submit",async event=>{event.preventDefault();try{state.security=await invoke("security:disable",Object.fromEntries(new FormData(event.currentTarget)));clearTimeout(state.inactivityTimer);notify("Application lock disabled.");await renderSettings(content);}catch(error){notify(error.message,true);}});
  document.getElementById("lock-now")?.addEventListener("click",lockApplication);
  document.getElementById("upgrade-cloud-plan")?.addEventListener("click", async () => {
    await invoke("app:open-external", { url: `${state.applicationUrl || "https://av-smart-billing.vercel.app"}/subscribe` }).catch(() => {});
  });
  const cloudStatus=document.getElementById("cloud-status");if(cloudStatus){invoke("cloud:status").then(result=>{cloudStatus.textContent=result.available?`Latest cloud backup: ${date(result.metadata.backedUpAt,true)} from ${result.metadata.deviceName}. ${result.metadata.counts.invoices} invoices, ${result.metadata.counts.products} products.`:"No cloud backup exists for this license yet.";document.getElementById("cloud-history").innerHTML=result.available?`<label class="field"><span>Available recovery points</span><select class="select" id="backup-version">${result.backups.map(row=>`<option value="${esc(row.id)}">${date(row.backedUpAt,true)} · ${esc(row.deviceName)} · ${row.counts.invoices} invoices · v${esc(row.appVersion)}</option>`).join("")}</select></label>`:"";}).catch(error=>{cloudStatus.textContent=`Cloud unavailable: ${error.message}`;cloudStatus.classList.add("error");});}
  document.getElementById("cloud-backup")?.addEventListener("click",async event=>{if(!await confirmAction("Create a new cloud backup?","A new encrypted recovery point will be added. Earlier backup versions will remain available."))return;event.currentTarget.disabled=true;event.currentTarget.textContent="Uploading…";try{const result=await invoke("cloud:backup");notify(result.message||"Encrypted cloud backup completed.");await renderSettings(content);}catch(error){notify(error.message,true);event.currentTarget.disabled=false;event.currentTarget.textContent="Backup local data";}});
  document.getElementById("cloud-restore")?.addEventListener("click",async event=>{const id=document.getElementById("backup-version")?.value;if(!id){notify("Create or select a cloud backup first.",true);return;}if(!await confirmAction("Replace local data from selected backup?","A local safety copy will be created first. Current records will then be replaced by the selected recovery point."))return;event.currentTarget.disabled=true;event.currentTarget.textContent="Restoring…";try{const result=await invoke("cloud:restore",{id});notify(`${result.message} Safety copy: ${result.backupPath}`);await navigate("dashboard");}catch(error){notify(error.message,true);event.currentTarget.disabled=false;event.currentTarget.textContent="Restore selected backup";}});
  document.getElementById("validate-license").addEventListener("click",async event=>{event.currentTarget.disabled=true;event.currentTarget.textContent="Validating…";try{state.license=await invoke("license:validate");notify(state.license.isFreePlan?"Free Starter plan verified.":`License valid until ${date(state.license.validUntil,true)}.`);}catch(error){notify(error.message,true);}finally{event.currentTarget.disabled=false;event.currentTarget.textContent="Validate license online";}});
}

boot();
