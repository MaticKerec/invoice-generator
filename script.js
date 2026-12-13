const STORAGE_KEYS = {
  counter: "invoiceGeneratorCounter",
  history: "invoiceGeneratorHistory"
};

const VAT_RATES = [22, 9.5, 5];

const $ = (id) => document.getElementById(id);

let items = [];
let editingInvoiceId = null;

document.addEventListener("DOMContentLoaded", init);

function init() {
  setDefaultDates();
  $("invoiceNumber").value = getNextInvoiceNumber();
  addItem();
  bindEvents();
  renderPreview();
  renderHistory();
}

function bindEvents() {
  const liveFields = [
    "invoiceNumber", "issueDate", "dueDate", "issuePlace",
    "sellerName", "sellerAddress", "sellerCity", "sellerTax",
    "sellerIban", "sellerEmail", "clientName", "clientAddress",
    "clientCity", "clientTax", "clientEmail", "notes"
  ];

  liveFields.forEach(id => {
    $(id).addEventListener("input", () => {
      renderPreview();
      markUnsaved();
    });
  });

  $("addItemBtn").addEventListener("click", () => addItem());
  $("saveInvoiceBtn").addEventListener("click", saveInvoice);
  $("printBtn").addEventListener("click", printInvoice);
  $("printBtnBottom").addEventListener("click", printInvoice);
  $("newInvoiceBtn").addEventListener("click", createNewInvoice);
  $("historySearch").addEventListener("input", renderHistory);
  $("exportCsvBtn").addEventListener("click", exportHistoryCsv);
}

function setDefaultDates() {
  const today = new Date();
  const due = new Date(today);
  due.setDate(due.getDate() + 8);
  $("issueDate").value = toDateInputValue(today);
  $("dueDate").value = toDateInputValue(due);
}

function toDateInputValue(date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
}

function getNextInvoiceNumber() {
  const counter = Number(localStorage.getItem(STORAGE_KEYS.counter) || 0) + 1;
  return `${new Date().getFullYear()}-${String(counter).padStart(4, "0")}`;
}

function addItem(item = {}) {
  const row = document.createElement("div");
  row.className = "item-row";
  row.innerHTML = `
    <label>Opis<input class="item-description" placeholder="Opis storitve ali izdelka" value="${escapeAttribute(item.description || "")}"></label>
    <label>Količina<input class="item-quantity" type="number" min="0" step="0.01" value="${item.quantity ?? 1}"></label>
    <label>Cena (€)<input class="item-price" type="number" min="0" step="0.01" value="${item.price ?? ""}" placeholder="0,00"></label>
    <label>DDV<select class="item-vat">${VAT_RATES.map(rate => `<option value="${rate}" ${Number(item.vat ?? 22) === rate ? "selected" : ""}>${formatNumber(rate)} %</option>`).join("")}</select></label>
    <button class="remove-item" type="button" aria-label="Odstrani postavko">×</button>
  `;
  $("itemsContainer").appendChild(row);

  row.querySelectorAll("input, select").forEach(control => {
    control.addEventListener("input", () => {
      renderPreview();
      markUnsaved();
    });
    control.addEventListener("change", () => {
      renderPreview();
      markUnsaved();
    });
  });

  row.querySelector(".remove-item").addEventListener("click", () => {
    row.remove();
    if ($("itemsContainer").children.length === 0) addItem();
    renderPreview();
    markUnsaved();
  });

  renderPreview();
}

function readItems() {
  return [...$("itemsContainer").querySelectorAll(".item-row")].map(row => ({
    description: row.querySelector(".item-description").value.trim(),
    quantity: Math.max(0, Number(row.querySelector(".item-quantity").value) || 0),
    price: Math.max(0, Number(row.querySelector(".item-price").value) || 0),
    vat: Number(row.querySelector(".item-vat").value)
  }));
}

function calculateTotals(lineItems) {
  const result = { subtotal: 0, vat: 0, total: 0, vatBreakdown: {} };

  lineItems.forEach(item => {
    const net = roundMoney(item.quantity * item.price);
    const tax = roundMoney(net * item.vat / 100);
    result.subtotal += net;
    result.vat += tax;
    result.vatBreakdown[item.vat] = (result.vatBreakdown[item.vat] || 0) + tax;
  });

  result.subtotal = roundMoney(result.subtotal);
  result.vat = roundMoney(result.vat);
  result.total = roundMoney(result.subtotal + result.vat);
  return result;
}

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function renderPreview() {
  const lineItems = readItems();
  const totals = calculateTotals(lineItems);

  $("previewNumber").textContent = $("invoiceNumber").value || "—";
  $("previewSellerName").textContent = $("sellerName").value || "Ime podjetja";
  $("previewSellerDetails").textContent = [$("sellerAddress").value, $("sellerCity").value, $("sellerEmail").value].filter(Boolean).join("\n") || "Naslov podjetja";
  $("previewClientName").textContent = $("clientName").value || "Ime stranke";
  $("previewClientDetails").textContent = [$("clientAddress").value, $("clientCity").value, $("clientEmail").value].filter(Boolean).join("\n") || "Naslov stranke";
  $("previewIssueDate").textContent = formatDate($("issueDate").value);
  $("previewDueDate").textContent = formatDate($("dueDate").value);
  $("previewPlace").textContent = $("issuePlace").value || "—";
  $("previewPayment").textContent = `IBAN: ${$("sellerIban").value || "—"}`;
  $("previewTax").textContent = `Davčna številka: ${$("sellerTax").value || "—"}`;
  $("previewNotes").textContent = $("notes").value || "—";

  $("previewItems").innerHTML = lineItems.map(item => {
    const amount = roundMoney(item.quantity * item.price);
    return `<tr>
      <td>${escapeHtml(item.description || "—")}</td>
      <td>${formatNumber(item.quantity)}</td>
      <td>${formatCurrency(item.price)}</td>
      <td>${formatNumber(item.vat)} %</td>
      <td>${formatCurrency(amount)}</td>
    </tr>`;
  }).join("");

  $("previewSubtotal").textContent = formatCurrency(totals.subtotal);
  $("previewVat").textContent = formatCurrency(totals.vat);
  $("previewTotal").textContent = formatCurrency(totals.total);
}

function collectInvoice() {
  const fields = [
    "invoiceNumber", "issueDate", "dueDate", "issuePlace",
    "sellerName", "sellerAddress", "sellerCity", "sellerTax",
    "sellerIban", "sellerEmail", "clientName", "clientAddress",
    "clientCity", "clientTax", "clientEmail", "notes"
  ];
  const data = {};
  fields.forEach(id => data[id] = $(id).value.trim());

  const lineItems = readItems();
  return {
    id: editingInvoiceId || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
    ...data,
    items: lineItems,
    totals: calculateTotals(lineItems),
    updatedAt: new Date().toISOString()
  };
}

function saveInvoice() {
  const invoice = collectInvoice();
  if (!invoice.sellerName || !invoice.clientName) {
    alert("Vnesi vsaj naziv izdajatelja in prejemnika računa.");
    return;
  }
  if (!invoice.items.some(item => item.description && item.quantity > 0)) {
    alert("Dodaj vsaj eno postavko z opisom in količino.");
    return;
  }

  const history = getHistory();
  const existingIndex = history.findIndex(entry => entry.id === invoice.id);
  if (existingIndex >= 0) history[existingIndex] = invoice;
  else history.unshift(invoice);

  localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));

  if (!editingInvoiceId) {
    const currentCounter = Number(localStorage.getItem(STORAGE_KEYS.counter) || 0);
    localStorage.setItem(STORAGE_KEYS.counter, String(currentCounter + 1));
  }

  editingInvoiceId = invoice.id;
  $("saveStatus").textContent = "Shranjeno";
  renderHistory();
}

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.history) || "[]");
  } catch {
    return [];
  }
}

function renderHistory() {
  const query = $("historySearch").value.trim().toLowerCase();
  const filtered = getHistory().filter(invoice =>
    invoice.invoiceNumber.toLowerCase().includes(query) ||
    invoice.clientName.toLowerCase().includes(query)
  );

  if (!filtered.length) {
    $("historyList").innerHTML = `<p class="empty-state">Ni računov, ki bi ustrezali iskanju.</p>`;
    return;
  }

  $("historyList").innerHTML = filtered.map(invoice => `
    <div class="history-entry">
      <div><strong>${escapeHtml(invoice.invoiceNumber)} · ${escapeHtml(invoice.clientName)}</strong>
        <small>${formatDate(invoice.issueDate)} · ${formatCurrency(invoice.totals.total)}</small></div>
      <div class="history-buttons">
        <button type="button" data-load="${escapeAttribute(invoice.id)}">Odpri</button>
        <button type="button" data-delete="${escapeAttribute(invoice.id)}">Izbriši</button>
      </div>
    </div>
  `).join("");

  $("historyList").querySelectorAll("[data-load]").forEach(button => {
    button.addEventListener("click", () => loadInvoice(button.dataset.load));
  });
  $("historyList").querySelectorAll("[data-delete]").forEach(button => {
    button.addEventListener("click", () => deleteInvoice(button.dataset.delete));
  });
}

function loadInvoice(id) {
  const invoice = getHistory().find(entry => entry.id === id);
  if (!invoice) return;

  Object.keys(invoice).forEach(key => {
    if ($(key) && typeof invoice[key] === "string") $(key).value = invoice[key];
  });

  $("itemsContainer").innerHTML = "";
  invoice.items.forEach(item => addItem(item));
  editingInvoiceId = invoice.id;
  $("saveStatus").textContent = "Urejaš shranjen račun";
  renderPreview();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function deleteInvoice(id) {
  if (!confirm("Ali res želiš izbrisati ta račun iz zgodovine?")) return;
  const updated = getHistory().filter(invoice => invoice.id !== id);
  localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(updated));
  if (editingInvoiceId === id) editingInvoiceId = null;
  renderHistory();
}

function createNewInvoice() {
  const fieldIds = [
    "issuePlace", "sellerName", "sellerAddress", "sellerCity", "sellerTax",
    "sellerIban", "sellerEmail", "clientName", "clientAddress", "clientCity",
    "clientTax", "clientEmail", "notes"
  ];
  fieldIds.forEach(id => $(id).value = "");
  setDefaultDates();
  $("invoiceNumber").value = getNextInvoiceNumber();
  $("itemsContainer").innerHTML = "";
  addItem();
  editingInvoiceId = null;
  $("saveStatus").textContent = "Nov račun";
  renderPreview();
}

function printInvoice() {
  renderPreview();
  window.print();
}

function exportHistoryCsv() {
  const history = getHistory();
  if (!history.length) {
    alert("Za izvoz še ni shranjenih računov.");
    return;
  }

  const rows = [
    ["Številka računa", "Datum izdaje", "Prejemnik", "Osnova EUR", "DDV EUR", "Skupaj EUR"],
    ...history.map(invoice => [
      invoice.invoiceNumber, invoice.issueDate, invoice.clientName,
      invoice.totals.subtotal.toFixed(2), invoice.totals.vat.toFixed(2),
      invoice.totals.total.toFixed(2)
    ])
  ];
  const csv = "\uFEFF" + rows.map(row => row.map(csvEscape).join(";")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "zgodovina-racunov.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function csvEscape(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function formatCurrency(value) {
  return new Intl.NumberFormat("sl-SI", { style: "currency", currency: "EUR" }).format(value || 0);
}

function formatNumber(value) {
  return new Intl.NumberFormat("sl-SI", { maximumFractionDigits: 2 }).format(value || 0);
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("sl-SI").format(new Date(`${value}T00:00:00`));
}

function markUnsaved() {
  $("saveStatus").textContent = "Spremembe niso shranjene";
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, "&#096;");
}
