const eventLabels = {
  temperature: "温度超标",
  delay: "配送延误",
  package_damage: "包装破损",
  shortage: "缺货少件",
};

const statusLabels = {
  pending: "待处理",
  approved: "已通过",
  rejected: "已驳回",
  more_info: "补充资料",
};

const TEMPLATE_STORAGE_KEY = "claim_templates";
const MAX_TEMPLATES = 10;

const state = {
  claims: [],
  templates: [],
};

const claimForm = document.querySelector("#claimForm");
const formMessage = document.querySelector("#formMessage");
const claimList = document.querySelector("#claimList");
const statusFilter = document.querySelector("#statusFilter");
const eventFilter = document.querySelector("#eventFilter");
const template = document.querySelector("#claimTemplate");
const templateSelect = document.querySelector("#templateSelect");
const saveTemplateBtn = document.querySelector("#saveTemplateBtn");
const deleteTemplateBtn = document.querySelector("#deleteTemplateBtn");

function migrateTemplate(raw) {
  if (typeof raw !== "object" || raw === null) {
    return { name: "", storeName: "", contactName: "", eventType: "" };
  }
  return {
    name: raw.name || "",
    storeName: raw.storeName || "",
    contactName: raw.contactName || "",
    eventType: raw.eventType || "",
  };
}

function loadTemplates() {
  try {
    const stored = localStorage.getItem(TEMPLATE_STORAGE_KEY);
    if (!stored) {
      state.templates = [];
      return;
    }
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) {
      state.templates = [];
      return;
    }
    state.templates = parsed.map(migrateTemplate);
  } catch {
    state.templates = [];
  }
}

function saveTemplates() {
  localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(state.templates));
}

function renderTemplateOptions() {
  const currentValue = templateSelect.value;
  templateSelect.innerHTML = '<option value="">选择模板快速填入</option>';
  state.templates.forEach((tpl, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = tpl.name || "(未命名模板)";
    templateSelect.appendChild(option);
  });
  templateSelect.value = currentValue;
  deleteTemplateBtn.disabled = templateSelect.value === "";
}

function applyTemplate(index) {
  const tpl = state.templates[index];
  if (!tpl) return;
  claimForm.elements.storeName.value = tpl.storeName || "";
  claimForm.elements.contactName.value = tpl.contactName || "";
  claimForm.elements.eventType.value = tpl.eventType || "temperature";
}

function saveCurrentAsTemplate() {
  const storeName = claimForm.elements.storeName.value.trim();
  const contactName = claimForm.elements.contactName.value.trim();
  const eventType = claimForm.elements.eventType.value;

  if (!storeName && !contactName) {
    setMessage("门店和联系人不能同时为空。", "error");
    return;
  }

  const name = window.prompt("请输入模板名称：", "");
  if (name === null) return;
  const trimmedName = name.trim();
  if (!trimmedName) {
    setMessage("模板名称不能为空。", "error");
    return;
  }

  const existingIndex = state.templates.findIndex((t) => t.name === trimmedName);
  if (existingIndex !== -1) {
    const confirmed = window.confirm(`模板"${trimmedName}"已存在，是否覆盖？`);
    if (!confirmed) return;
    state.templates[existingIndex] = {
      name: trimmedName,
      storeName,
      contactName,
      eventType,
    };
    saveTemplates();
    renderTemplateOptions();
    setMessage(`模板"${trimmedName}"已更新。`, "success");
    return;
  }

  if (state.templates.length >= MAX_TEMPLATES) {
    setMessage(`模板数量已达上限（${MAX_TEMPLATES}条），请先删除部分模板。`, "error");
    return;
  }

  state.templates.push({
    name: trimmedName,
    storeName,
    contactName,
    eventType,
  });
  saveTemplates();
  renderTemplateOptions();
  setMessage(`模板"${trimmedName}"已保存。`, "success");
}

function deleteCurrentTemplate() {
  const index = Number(templateSelect.value);
  if (Number.isNaN(index) || !state.templates[index]) return;

  const tpl = state.templates[index];
  const confirmed = window.confirm(`确定删除模板"${tpl.name}"吗？`);
  if (!confirmed) return;

  state.templates.splice(index, 1);
  saveTemplates();
  templateSelect.value = "";
  renderTemplateOptions();
  setMessage(`模板"${tpl.name}"已删除。`, "success");
}

templateSelect.addEventListener("change", () => {
  const index = Number(templateSelect.value);
  deleteTemplateBtn.disabled = templateSelect.value === "";
  if (!Number.isNaN(index) && state.templates[index]) {
    applyTemplate(index);
  }
});

saveTemplateBtn.addEventListener("click", saveCurrentAsTemplate);
deleteTemplateBtn.addEventListener("click", deleteCurrentTemplate);

claimForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(claimForm);
  const payload = {
    shipmentNo: form.get("shipmentNo"),
    storeName: form.get("storeName"),
    contactName: form.get("contactName"),
    eventType: form.get("eventType"),
    temperatureCelsius: Number(form.get("temperatureCelsius")),
    requestedAmount: Number(form.get("requestedAmount")),
    description: form.get("description"),
  };

  setMessage("正在提交...", "");
  try {
    const response = await fetch("/api/claims", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "提交失败");
    }
    claimForm.reset();
    claimForm.elements.temperatureCelsius.value = "8.5";
    setMessage("赔付申请已创建。", "success");
    await loadClaims();
  } catch (error) {
    setMessage(error.message, "error");
  }
});

statusFilter.addEventListener("change", loadClaims);
eventFilter.addEventListener("change", loadClaims);

async function loadClaims() {
  const query = new URLSearchParams();
  if (statusFilter.value) query.set("status", statusFilter.value);
  if (eventFilter.value) query.set("eventType", eventFilter.value);

  try {
    const response = await fetch(`/api/claims?${query.toString()}`);
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "读取失败");
    }
    state.claims = result;
    renderClaims();
    renderSummary();
  } catch (error) {
    claimList.innerHTML = `<div class="empty">${escapeHTML(error.message)}</div>`;
  }
}

function renderClaims() {
  claimList.replaceChildren();
  if (state.claims.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "暂无符合条件的赔付申请";
    claimList.append(empty);
    return;
  }

  state.claims.forEach((claim) => {
    const node = template.content.firstElementChild.cloneNode(true);
    node.querySelector("h3").textContent = `${claim.shipmentNo} · ${claim.storeName}`;
    node.querySelector(".meta").textContent = `${eventLabels[claim.eventType]} · ${claim.contactName} · ${formatTime(claim.createdAt)}`;
    node.querySelector(".amount-block strong").textContent = formatMoney(claim.requestedAmount);
    node.querySelector(".description").textContent = claim.description;

    const status = node.querySelector(".status-pill");
    status.textContent = statusLabels[claim.status];
    status.classList.add(`status-${claim.status}`);

    const details = node.querySelector(".details");
    details.append(
      detailItem("到货温度", `${claim.temperatureCelsius.toFixed(1)} C`),
      detailItem("处理状态", statusLabels[claim.status]),
      detailItem("赔付金额", formatMoney(claim.approvedAmount)),
      detailItem("处理说明", claim.handlerNote || "未处理")
    );

    const resolveForm = node.querySelector(".resolve-form");
    if (claim.status !== "pending") {
      resolveForm.hidden = true;
    } else {
      resolveForm.addEventListener("submit", (event) => resolveClaim(event, claim.id));
      resolveForm.elements.status.addEventListener("change", () => syncApprovedAmount(resolveForm));
      syncApprovedAmount(resolveForm);
    }

    claimList.append(node);
  });
}

async function resolveClaim(event, id) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = form.elements.status.value;
  const payload = {
    status,
    approvedAmount: status === "approved" ? Number(form.elements.approvedAmount.value) : 0,
    handlerNote: form.elements.handlerNote.value,
  };

  try {
    const response = await fetch(`/api/claims/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "处理失败");
    }
    setMessage("处理结果已保存。", "success");
    await loadClaims();
  } catch (error) {
    setMessage(error.message, "error");
  }
}

function syncApprovedAmount(form) {
  const approved = form.elements.status.value === "approved";
  form.elements.approvedAmount.disabled = !approved;
  form.elements.approvedAmount.required = approved;
  if (!approved) {
    form.elements.approvedAmount.value = "";
  }
}

function renderSummary() {
  const allClaims = state.claims;
  const pending = allClaims.filter((claim) => claim.status === "pending").length;
  const approvedAmount = allClaims.reduce((sum, claim) => sum + claim.approvedAmount, 0);
  document.querySelector("#totalCount").textContent = String(allClaims.length);
  document.querySelector("#pendingCount").textContent = String(pending);
  document.querySelector("#approvedAmount").textContent = formatMoney(approvedAmount);
}

function detailItem(label, value) {
  const item = document.createElement("span");
  const title = document.createElement("strong");
  title.textContent = label;
  item.append(title, document.createTextNode(value));
  return item;
}

function formatMoney(value) {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency: "CNY",
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function setMessage(text, type) {
  formMessage.textContent = text;
  formMessage.className = `message ${type || ""}`.trim();
}

function escapeHTML(value) {
  return value.replace(/[&<>"']/g, (char) => {
    const replacements = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return replacements[char];
  });
}

loadTemplates();
renderTemplateOptions();
loadClaims();
