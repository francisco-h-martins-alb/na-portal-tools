"use strict";

const $ = (id) => document.getElementById(id);
const pages = {
  "api-explorer": ["API Explorer", "Run the documented NA-PORTAL REST operations against the selected backend."],
  "health-check": ["Health check", "Check the selected backend's HTTP health endpoint or test TCP connectivity separately."],
  entities: ["List entities", "Browse your catalogs and choose an entity to work with."],
  entries: ["List entries", "Explore the entries belonging to a discovered entity."],
  "insert-entity": ["Insert entity", "Create a catalog entity from a JSON definition."],
  "delete-entity": ["Delete entity", "Remove a selected catalog entity from the portal."],
  "insert-entry": ["Insert entry", "Create entries in the selected catalog."],
  "delete-entries": ["Delete all entries", "Clear every entry in the selected catalog."],
  "mpt-families": ["MPT families", "List families or narrow the results with optional query parameters."],
  "mpt-operations": ["MPT operations", "List operations, search operation headers, or look up headers by operation ID."],
  "mpt-states": ["MPT bulk states", "List the possible states of bulk operations."],
  "mpt-bulk-files": ["MPT bulk files", "Download an input or output file by bulk ID and file type."],
  "mpt-nodes": ["MPT nodes", "List, create, update, or remove nodes on the selected backend."],
  "go-catalog": ["GO catalog", "Browse families, RFSs, and catalog templates."],
  "go-templates": ["GO templates", "Search, create, update, activate, or remove templates."],
  "go-operations": ["GO operations", "Search operations, create an operation, or view operation details."],
};
const workflowRoutes = {
  "mpt-families": { tag: "MPT", path: /^\/na-portal-mpt-rest-interface\/restful\/naportal\/mpt\/families$/ },
  "mpt-operations": { tag: "MPT", path: /^\/na-portal-mpt-rest-interface\/restful\/naportal\/mpt\/operations(?:\/(?:\{id\}\/)?hdrs)?$/ },
  "mpt-states": { tag: "MPT", path: /^\/na-portal-mpt-rest-interface\/restful\/naportal\/mpt\/states$/ },
  "mpt-bulk-files": { tag: "MPT", path: /^\/na-portal-mpt-rest-interface\/restful\/naportal\/mpt\/bulks\/\{id\}\/\{type\}$/ },
  "mpt-nodes": { tag: "MPT", path: /^\/na-portal-mpt-rest-interface\/restful\/naportal\/nodes(?:\/\{endpointName\})?$/ },
  "go-catalog": { tag: "GO", path: /^\/na-portal-go-rest-interface\/restful\/naportal\/go\/catalog\/(?:families|rfs|templates)$/ },
  "go-templates": { tag: "GO", path: /^\/na-portal-go-rest-interface\/restful\/naportal\/go\/(?:templates(?:\/\{id\}(?:\/(?:child|onoff))?)?|catalog\/templates\/\{id\}\/definition)$/ },
  "go-operations": { tag: "GO", path: /^\/na-portal-(?:mpt|go)-rest-interface\/restful\/naportal\/go\/operations(?:\/\{id\}\/details)?$/ },
};
const operationId = (operation) => `${operation.method} ${operation.path}`;
const state = {
  page: "api-explorer", entities: [], selected: null, entries: [], entriesLoaded: false,
  apiOperations: [], apiOperationsStatus: "loading", token: null, busy: false,
  callCount: 0,
};

function status(message, kind = "") {
  $("status").hidden = false;
  $("status").className = kind;
  $("status").textContent = message;
}

function bindCopyButton(button, source) {
  button.title = button.getAttribute("aria-label") ?? button.textContent;
  button.classList.add("copy-button");
  button.append($("copy-icon").content.cloneNode(true));
  let reset;
  button.onclick = async () => {
    const text = source.value ?? source.textContent;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      if (source instanceof HTMLTextAreaElement) {
        source.focus();
        source.select();
      } else {
        const range = document.createRange();
        range.selectNodeContents(source);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      status("Clipboard unavailable. Copy the selected text with Ctrl+C or Cmd+C.", "error");
      return;
    }
    clearTimeout(reset);
    button.classList.add("copied");
    reset = setTimeout(() => { button.classList.remove("copied"); }, 1500);
  };
}

function checkingHealth() {
  return state.page === "health-check"
    || (state.page === "api-explorer" && $("api-group").value === "Health Check");
}

function connectionProfile() {
  if (checkingHealth()) return $("health-backend").value;
  if (state.page === "api-explorer") {
    return ["GO", "MPT"].includes($("api-group").value) ? "go-mpt" : "data";
  }
  return workflowRoutes[state.page] ? "go-mpt" : "data";
}

function renderConnection() {
  const profile = connectionProfile();
  $("health-backend-label").hidden = !checkingHealth();
  for (const name of ["data", "go-mpt"]) {
    $(`${name}-connection-info`).hidden = $(`${name}-connection`).hidden = profile !== name;
  }
}

function endpoint() {
  const profile = connectionProfile();
  return { host: $(`${profile}-host`).value.trim(), port: $(`${profile}-port`).value };
}

function requireEntity() {
  if (!state.selected) throw new Error("Discover entities and select an entity first.");
  return state.selected;
}

function entityTarget({ name, id }) {
  return { entity: name, entity_id: id };
}

async function api(action, extra = {}) {
  const backend = endpoint();
  if (!state.token) {
    const response = await fetch("/api/session", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not initialize the session. Reload the page.");
    state.token = (await response.json()).token;
  }
  const response = await fetch("/api/action", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Portal-Token": state.token },
    body: JSON.stringify({ ...backend, action, ...extra }),
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The UI server returned an invalid response. Check its terminal.");
  }
  recordOperation(action, result, response.ok);
  if (!response.ok) throw new Error(result.error || `Request failed (HTTP ${response.status}).`);
  return result;
}

function scrollTerminalToLatest() {
  const terminal = $("terminal-output");
  terminal.scrollTop = terminal.scrollHeight;
}

function recordOperation(action, result, ok) {
  const { calls = [], ...output } = result;
  const title = `[${new Date().toLocaleTimeString()}] ${action.replaceAll("_", " ")}`;
  let text;
  if (!ok) text = `ERROR: ${output.error}`;
  else if (action === "entities") {
    text = output.entities.map((entity) => `${entity.id} : ${entity.name}`).join("\n") || "No entities found.";
  } else if (action === "entries") {
    text = JSON.stringify({ nacatalogs: output.entries }, null, 2);
  } else {
    text = output.message || JSON.stringify(output, null, 2);
    if (output.response !== undefined && output.response !== null) {
      const response = output.response;
      text += response && response._download
        ? `\nFile response (${response._download.content_type}); sent to the browser's downloads.`
        : "\n" + (typeof response === "string" ? response : JSON.stringify(response, null, 2));
    }
  }
  if (!calls.length) text += "\n(No HTTP call: local operation or validation.)";
  $("terminal-output").value += `${title}\n${text}\n\n`;
  scrollTerminalToLatest();
  if (!calls.length) return;

  const callList = $("api-calls");
  if (state.callCount === 0) callList.replaceChildren();
  for (const previous of callList.querySelectorAll(".api-call[open]")) previous.open = false;
  for (const [index, call] of calls.entries()) {
    state.callCount += 1;
    const details = document.createElement("details");
    details.className = "api-call";
    details.open = index === calls.length - 1;
    const summary = document.createElement("summary");
    const url = document.createElement("span");
    url.textContent = call.url;
    summary.append(`#${state.callCount} ${call.method} `, url, ` / ${call.status ?? "NETWORK ERROR"} / ${call.duration_ms} ms`);
    details.append(summary);
    const curlLabel = document.createElement("label");
    curlLabel.textContent = "Editable curl command";
    const curl = document.createElement("textarea");
    curl.className = "curl-command";
    curl.rows = 1;
    curl.spellcheck = false;
    curl.value = call.curl;
    curlLabel.append(curl);
    const copyActions = document.createElement("div");
    copyActions.className = "api-call-copy-actions";
    for (const [label, source] of [["Copy curl", curl], ["Copy URL", url]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary";
      button.textContent = label;
      bindCopyButton(button, source);
      copyActions.append(button);
    }
    details.append(copyActions, curlLabel);
    const responseLabel = document.createElement("label");
    responseLabel.textContent = "Response body (text preview)";
    const responseText = document.createElement("textarea");
    responseText.className = "raw-response terminal";
    responseText.rows = 8;
    responseText.readOnly = true;
    responseText.spellcheck = false;
    const headers = call.headers.map(([key, value]) => `${key}: ${value}`).join("\n");
    responseText.value = [
      call.status === null ? "No HTTP response" : `HTTP ${call.status}`,
      headers, "", call.response,
      call.error ? `\nERROR: ${call.error}` : "",
    ].join("\n");
    responseLabel.append(responseText);
    details.append(responseLabel);
    callList.prepend(details);
  }
}

async function task(label, work) {
  if (state.busy) return;
  state.busy = true;
  const controls = [...document.querySelectorAll("button, input, textarea, select, summary")];
  const disabled = controls.map((element) => element.disabled);
  controls.forEach((element) => { element.disabled = true; });
  document.body.setAttribute("aria-busy", "true");
  status(label, "busy");
  try {
    await work();
  } catch (error) {
    status(error.message, "error");
  } finally {
    state.busy = false;
    controls.forEach((element, index) => { element.disabled = disabled[index]; });
    document.querySelectorAll(".entity-button").forEach((button) => {
      button.disabled = false;
    });
    document.body.removeAttribute("aria-busy");
    updateButtons();
  }
}

function updateButtons() {
  $("download-entries").disabled = !state.entriesLoaded;
  $("execute-mpt-operation").disabled = state.busy || !$("mpt-operation").value;
  $("load-mpt-example").disabled = state.busy;
}

function clearEntries() {
  state.entries = [];
  state.entriesLoaded = false;
  renderEntries();
  updateButtons();
}

function selectEntity(entity) {
  if (state.busy) return;
  if (!state.selected || String(state.selected.id) !== String(entity.id)
      || state.selected.name !== entity.name) {
    clearEntries();
    $("entry-json").value = "";
    $("entry-file").value = "";
  }
  state.selected = entity;
  $("result-panel").hidden = true;
  renderEntities();
  if (state.page === "entries") loadEntries();
}

function renderEntities() {
  const list = $("entity-list");
  list.replaceChildren();
  const search = $("entity-search").value.toLowerCase();
  const filtered = state.entities.filter((entity) =>
    `${entity.name} ${entity.id}`.toLowerCase().includes(search));
  for (const entity of filtered) {
    const button = document.createElement("button");
    const selected = state.selected && state.selected.name === entity.name;
    button.className = "entity-button" + (selected ? " selected" : "");
    button.setAttribute("aria-pressed", String(Boolean(selected)));
    button.textContent = entity.name;
    const subtitle = document.createElement("small");
    subtitle.textContent = `ID ${entity.id}${selected ? " / SELECTED" : ""}`;
    button.append(subtitle);
    button.addEventListener("click", () => selectEntity(entity));
    button.disabled = state.busy;
    list.append(button);
  }
  if (!filtered.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = state.entities.length ? "No entities match your filter."
      : "No entities loaded. Click Discover entities to get started.";
    list.append(empty);
  }
  $("entity-count").textContent = `${state.entities.length} discovered`;
  $("selection").hidden = !state.selected;
  $("selection-empty").hidden = Boolean(state.selected);
  $("selected-entity-name").textContent = state.selected?.name ?? "";
  $("selected-entity-id").textContent = state.selected?.id ?? "";
  $("refresh-entities").textContent = state.entities.length ? "Refresh entities" : "Discover entities";
}

function renderEntries() {
  const output = $("entries-output");
  output.replaceChildren();
  const search = $("entry-search").value.toLowerCase();
  const entries = state.entries.filter((entry) => JSON.stringify(entry).toLowerCase().includes(search));
  $("entry-count").textContent = `${entries.length} / ${state.entries.length} entries`;
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = state.entriesLoaded ? "No entries found." : "Entries will appear here.";
    output.append(empty);
    return;
  }
  const columns = [...new Set(entries.flatMap(Object.keys))];
  const table = document.createElement("table");
  const head = table.createTHead().insertRow();
  for (const column of columns) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = column;
    head.append(cell);
  }
  const body = table.createTBody();
  for (const entry of entries) {
    const row = body.insertRow();
    for (const column of columns) {
      const value = entry[column];
      row.insertCell().textContent = value === undefined ? ""
        : typeof value === "object" ? JSON.stringify(value) : String(value);
    }
  }
  output.append(table);
}

function selectedOperation(selectId = "api-operation") {
  const selected = $(selectId).value;
  return state.apiOperations.find((operation) => operationId(operation) === selected);
}

function renderApiOperations() {
  const group = $("api-group");
  const operationSelect = $("api-operation");
  const previousGroup = group.value;
  const previousOperation = operationSelect.value;
  const groups = [...new Set(state.apiOperations.map((operation) => operation.tag))];
  group.replaceChildren();
  for (const tag of groups) {
    const option = document.createElement("option");
    option.value = tag;
    option.textContent = tag;
    group.append(option);
  }
  if (groups.includes(previousGroup)) group.value = previousGroup;
  const operations = state.apiOperations.filter((operation) => operation.tag === group.value);
  operationSelect.replaceChildren();
  for (const operation of operations) {
    const option = document.createElement("option");
    option.value = operationId(operation);
    option.textContent = `${option.value} — ${operation.summary}`;
    operationSelect.append(option);
  }
  if (operations.some((operation) => operationId(operation) === previousOperation)) {
    operationSelect.value = previousOperation;
  }
  renderPathParameters();
  if (state.page === "api-explorer") renderConnection();
}

function renderPathParameters() {
  const operation = selectedOperation();
  const container = $("api-path-params");
  container.replaceChildren();
  $("api-query").value = "{}";
  $("api-body").value = "";
  $("api-query-hint").textContent = "";
  $("api-body-label").textContent = "Request body (JSON)";
  $("load-api-example").disabled = true;
  $("api-example-note").textContent = "";
  if (!operation) {
    $("api-operation-summary").textContent = "No documented operations are available.";
    return;
  }
  $("api-operation-summary").textContent =
    `${operation.method} ${operation.path} — ${operation.summary}`;
  const hasExample = Boolean(operation.body) || operation.parameters.some((p) => "example" in p);
  $("load-api-example").disabled = !hasExample;
  $("api-example-note").textContent = !hasExample ? "No request example is defined for this operation."
    : operation.body?.schemaDerived ? "The body example is built from the schema and may contain placeholders."
      : "Loading an example fills the editors but does not send a request.";
  const query = operation.parameters.filter((p) => p.in === "query");
  $("api-query-hint").textContent = query.length
    ? `Documented: ${query.map((p) => `${p.name} (${p.type}${p.required ? ", required" : ""})`).join(", ")}`
    : "No query parameters documented.";
  $("api-body-label").textContent = operation.body
    ? `Request body (${operation.body.required ? "required" : "optional"} JSON)`
    : "Request body (none documented)";
  const parameters = [...operation.path.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]);
  for (const parameter of parameters) {
    const metadata = operation.parameters.find((p) => p.in === "path" && p.name === parameter);
    const label = document.createElement("label");
    label.textContent = `Path parameter: ${parameter} (${metadata?.type || "string"}, required)`;
    const input = document.createElement("input");
    input.dataset.pathParameter = parameter;
    input.autocomplete = "off";
    input.required = true;
    if (metadata && "example" in metadata) input.placeholder = `Example: ${metadata.example}`;
    label.append(input);
    container.append(label);
  }
}

function loadApiExample() {
  const operation = selectedOperation();
  if (!operation) return;
  const examples = operation.parameters.filter((parameter) => "example" in parameter);
  for (const input of $("api-path-params").querySelectorAll("[data-path-parameter]")) {
    const parameter = examples.find((p) => p.in === "path" && p.name === input.dataset.pathParameter);
    if (parameter) input.value = String(parameter.example);
  }
  const query = Object.fromEntries(examples.filter((p) => p.in === "query").map((p) => [p.name, p.example]));
  if (Object.keys(query).length) $("api-query").value = JSON.stringify(query, null, 2);
  if (operation.body) $("api-body").value = JSON.stringify(operation.body.example, null, 2);
}

async function loadApiOperations() {
  try {
    const response = await fetch("/api/operations", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load the documented API operations.");
    state.apiOperations = await response.json();
    state.apiOperationsStatus = "ready";
    renderApiOperations();
  } catch (error) {
    state.apiOperationsStatus = "failed";
    status(error.message, "error");
  }
  if (workflowRoutes[state.page]) renderWorkflowOperations();
}

function renderWorkflowOperations() {
  const select = $("mpt-operation");
  const route = workflowRoutes[state.page];
  select.replaceChildren();
  for (const operation of state.apiOperations) {
    if (operation.tag !== route.tag || !route.path.test(operation.path)) continue;
    const option = document.createElement("option");
    option.value = operationId(operation);
    option.textContent = `${operation.method} — ${operation.summary}`;
    select.append(option);
  }
  $("mpt-operation-label").hidden = select.options.length < 2;
  renderMptFields();
}

function renderMptFields() {
  const operation = selectedOperation("mpt-operation");
  const summary = $("mpt-operation-summary");
  const fields = $("mpt-parameters");
  const body = $("mpt-body");
  fields.replaceChildren();
  body.value = "";
  body.required = Boolean(operation?.body?.required);
  $("mpt-body-label").hidden = !operation?.body;
  $("mpt-body-label").firstElementChild.textContent =
    `Request body (${body.required ? "required" : "optional"} JSON)`;
  $("load-mpt-example").hidden =
    !operation || !(operation.body || operation.parameters.some((parameter) => "example" in parameter));
  $("result-panel").hidden = true;
  updateButtons();
  if (!operation) {
    summary.textContent = {
      loading: "Loading MPT operations...",
      failed: "Could not load MPT operations. Reload the page to try again.",
      ready: "No documented operations are available for this workflow.",
    }[state.apiOperationsStatus];
    return;
  }
  summary.textContent = operationId(operation);
  const button = $("execute-mpt-operation");
  button.textContent = operation.method !== "GET" ? "Review and send"
    : state.page === "mpt-bulk-files" ? "Download file" : "Run request";
  for (const parameter of operation.parameters) {
    if (parameter.in !== "path" && parameter.in !== "query") continue;
    const label = document.createElement("label");
    label.textContent = `${parameter.name}${parameter.required ? " (required)" : ""}`;
    const input = document.createElement("input");
    input.autocomplete = "off";
    input.required = parameter.required;
    input.dataset.parameter = parameter.name;
    input.dataset.location = parameter.in;
    if ("example" in parameter) input.placeholder = `Example: ${parameter.example}`;
    label.append(input);
    fields.append(label);
  }
}

function loadMptExample() {
  const operation = selectedOperation("mpt-operation");
  if (!operation) return;
  for (const input of $("mpt-parameters").querySelectorAll("input")) {
    const parameter = operation.parameters.find((p) =>
      p.name === input.dataset.parameter && p.in === input.dataset.location);
    if (parameter && "example" in parameter) input.value = String(parameter.example);
  }
  if (operation.body) $("mpt-body").value = JSON.stringify(operation.body.example, null, 2);
  status("Example loaded. Review sample values before sending.");
}

async function executeMptOperation(event) {
  event.preventDefault();
  const operation = selectedOperation("mpt-operation");
  if (!operation) { status("Choose a documented MPT operation first.", "error"); return; }
  const params = { path: {}, query: {} };
  let payload;
  try {
    for (const input of $("mpt-parameters").querySelectorAll("input")) {
      const value = input.value.trim();
      if (!value && input.required) throw new Error(`Enter a value for ${input.dataset.parameter}.`);
      if (value) params[input.dataset.location][input.dataset.parameter] = value;
    }
    if (operation.body && $("mpt-body").value.trim()) payload = parseEditor("mpt-body");
  } catch (error) {
    status(error.message, "error");
    return;
  }
  await runApiOperation(operation, params.path, params.query, payload);
}

function downloadResponse(download) {
  const binary = atob(download.data);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const blob = new Blob([bytes], { type: download.content_type || "application/octet-stream" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = "na-portal-response.bin";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function executeApiOperation() {
  const operation = selectedOperation();
  if (!operation) { status("Choose a documented operation first.", "error"); return; }
  let query, payload;
  try {
    query = JSON.parse($("api-query").value || "{}");
    if (!query || Array.isArray(query) || typeof query !== "object") {
      throw new Error("Query parameters must be a JSON object.");
    }
    if ($("api-body").value.trim()) payload = JSON.parse($("api-body").value);
  } catch (error) {
    status(error.message === "Unexpected end of JSON input"
      ? "Provide valid JSON for the query parameters or request body." : error.message, "error");
    return;
  }
  const pathParams = Object.fromEntries([...$("api-path-params").querySelectorAll("[data-path-parameter]")]
    .map((input) => [input.dataset.pathParameter, input.value]));
  await runApiOperation(operation, pathParams, query, payload);
}

async function runApiOperation(operation, pathParams, query, payload) {
  if (state.busy) return;
  if (operation.body?.required && (payload === undefined || payload === null)) {
    status("This operation requires a JSON request body.", "error");
    return;
  }
  const request = { operation: operationId(operation), path_params: pathParams, query };
  if (payload !== undefined) request.payload = payload;
  if (operation.method !== "GET") {
    if (!await confirmOperation(
      `Send ${operation.method} ${operation.path} to ${endpoint().host}:${endpoint().port}?`,
      "", request,
    )) return;
    request.confirm = true;
  }
  await task("Calling documented API operation...", async () => {
    $("result-panel").hidden = true;
    const result = await api("api_request", request);
    if (result.response && result.response._download) downloadResponse(result.response._download);
    showResult(result);
  });
}

function showPage(page) {
  if (state.busy) return;
  state.page = page;
  renderConnection();
  const [title, description] = pages[page];
  $("status").hidden = true;
  $("page-title").textContent = title;
  $("page-description").textContent = description;
  document.querySelectorAll(".feature-nav button[data-page]").forEach((button) => {
    const active = button.dataset.page === page;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  document.querySelectorAll(".feature-nav button[aria-controls]").forEach((button) => {
    const nav = $(button.getAttribute("aria-controls"));
    nav.hidden = !nav.querySelector(".active");
    button.setAttribute("aria-expanded", String(!nav.hidden));
  });
  for (const id of ["api-explorer", "health-check", "entries", "insert-entity", "insert-entry", "delete"]) {
    $(id + "-panel").hidden = id !== page;
  }
  $("result-panel").hidden = true;
  $("mpt-panel").hidden = !workflowRoutes[page];
  if (workflowRoutes[page]) renderWorkflowOperations();
  $("entity-picker").hidden = !["entities", "entries", "insert-entry", "delete-entity", "delete-entries"].includes(page);
  $("entity-count").hidden = $("entity-picker").hidden;
  if (page.startsWith("delete-")) {
    $("delete-panel").hidden = false;
    $("delete-title").textContent = page === "delete-entity" ? "Delete selected entity" : "Delete all catalog entries";
    $("delete-description").textContent = page === "delete-entity"
      ? "This permanently deletes the selected entity definition. This operation cannot be undone here."
      : "This permanently deletes every entry in the selected entity. Download a JSON backup from List entries first. The entity definition is kept.";
  }
  if (page === "entries" && state.selected) loadEntries();
}

async function discoverEntities() {
  await task("Discovering entities...", async () => {
    const result = await api("entities");
    state.entities = result.entities;
    if (state.selected) {
      state.selected = state.entities.find((e) => e.name === state.selected.name
        && String(e.id) === String(state.selected.id)) || null;
    }
    clearEntries();
    renderEntities();
    status(`${state.entities.length} entities discovered. Click an entity to select it.`);
  });
}

function loadEntries() {
  return task("Loading entries...", async () => {
    const entity = requireEntity();
    clearEntries();
    const result = await api("entries", entityTarget(entity));
    state.entries = result.entries;
    state.entriesLoaded = true;
    renderEntries();
    status(`Loaded ${state.entries.length} entries for ${entity.name}.`);
  });
}

function confirmOperation(message, expectedName = "", preview = null) {
  $("confirm-text").textContent = message;
  $("confirm-name").value = "";
  $("confirm-name-label").hidden = !expectedName;
  $("confirm-preview").hidden = preview === null;
  $("confirm-preview").textContent = preview === null ? "" : JSON.stringify(preview, null, 2);
  $("accept-confirm").disabled = Boolean(expectedName);
  $("confirm-name").oninput = () => {
    $("accept-confirm").disabled = $("confirm-name").value !== expectedName;
  };
  return new Promise((resolve) => {
    const dialog = $("confirm-dialog");
    dialog.returnValue = "";
    $("cancel-confirm").onclick = () => dialog.close("cancel");
    $("accept-confirm").onclick = () => dialog.close("confirm");
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
    dialog.showModal();
  });
}

function showResult(result, kind = "") {
  const { calls, ...output } = result;
  if (output.response && output.response._download) {
    output.response = {
      content_type: output.response._download.content_type,
      downloaded: true,
    };
  }
  $("result-panel").hidden = false;
  $("result").textContent = JSON.stringify(output, null, 2);
  status(result.message || "Operation completed.", kind);
}

function parseEditor(id) {
  try {
    return JSON.parse($(id).value);
  } catch {
    throw new Error("Provide valid JSON in the editor before continuing.");
  }
}

async function insertEntries() {
  let entity, payload;
  try {
    entity = requireEntity();
    payload = parseEditor("entry-json");
    if (payload && !Array.isArray(payload) && Array.isArray(payload.nacatalogs)) {
      payload = payload.nacatalogs;
    }
    const items = Array.isArray(payload) ? payload : [payload];
    if (!items.length || items.some((item) => !item || typeof item !== "object"
        || Array.isArray(item) || !Object.keys(item).length)) {
      throw new Error("Provide an entry object or a non-empty array of entry objects.");
    }
  } catch (error) { status(error.message, "error"); return; }
  const count = Array.isArray(payload) ? payload.length : 1;
  if (!await confirmOperation(`Insert ${count} entries into ${entity.name} on ${endpoint().host}:${endpoint().port}? Existing entries will remain.`, "", payload)) return;
  await task("Inserting entries...", async () => {
    clearEntries();
    showResult(await api("insert_entries", { ...entityTarget(entity), payload, confirm: true }));
    $("entry-json").value = "";
    $("entry-file").value = "";
  });
}

document.querySelectorAll(".feature-nav button[data-page]").forEach((button) => {
  button.addEventListener("click", () => showPage(button.dataset.page));
});
document.querySelectorAll(".feature-nav button[aria-controls]").forEach((button) => {
  button.addEventListener("click", () => {
    const nav = $(button.getAttribute("aria-controls"));
    if (nav.hidden) showPage(nav.querySelector("button[data-page]").dataset.page);
  });
});
$("refresh-entities").onclick = discoverEntities;
$("entity-search").oninput = renderEntities;
bindCopyButton($("copy-entity-name"), $("selected-entity-name"));
bindCopyButton($("copy-entity-id"), $("selected-entity-id"));
$("entry-search").oninput = renderEntries;
$("api-group").onchange = () => {
  $("status").hidden = true;
  $("result-panel").hidden = true;
  renderApiOperations();
};
$("api-operation").onchange = renderPathParameters;
$("load-api-example").onclick = loadApiExample;
$("execute-api-operation").onclick = executeApiOperation;
$("mpt-operation").onchange = () => {
  $("status").hidden = true;
  renderMptFields();
};
$("load-mpt-example").onclick = loadMptExample;
$("mpt-form").onsubmit = executeMptOperation;
$("health-backend").onchange = () => {
  $("status").hidden = true;
  $("result-panel").hidden = true;
  renderConnection();
};
$("run-health-check").onclick = () => task("Checking backend health...", async () => {
  $("result-panel").hidden = true;
  showResult(await api("health_check"));
});
$("run-connectivity-check").onclick = () => task("Checking TCP connectivity...", async () => {
  $("result-panel").hidden = true;
  const result = await api("connectivity_check");
  showResult(result, result.response?.reachable === false ? "error" : "");
});
$("load-entries").onclick = loadEntries;
$("insert-entries").onclick = insertEntries;

for (const profile of ["data", "go-mpt"]) {
  for (const field of ["host", "port"]) {
    const input = $(`${profile}-${field}`);
    const key = `na-portal-tools.${profile}.${field}`;
    try {
      input.value = localStorage.getItem(key) ?? input.value;
    } catch {
      $("connection-storage-warning").hidden = false;
    }
    input.addEventListener("input", () => {
      try {
        localStorage.setItem(key, input.value);
      } catch {
        $("connection-storage-warning").hidden = false;
      }
      if (profile === "data") {
        state.entities = [];
        state.selected = null;
        clearEntries();
        $("entry-json").value = "";
        $("entry-file").value = "";
        renderEntities();
      }
      $("result-panel").hidden = true;
      $("status").hidden = true;
    });
  }
}

for (const [fileId, editorId] of [["entity-file", "entity-json"], ["entry-file", "entry-json"]]) {
  $(fileId).onchange = () => task("Reading JSON file...", async () => {
    const file = $(fileId).files[0];
    if (!file) { status("No file selected."); return; }
    if (file.size > 3 * 1024 * 1024) throw new Error("Choose a JSON file smaller than 3 MB.");
    const text = await file.text();
    try { JSON.parse(text); } catch { throw new Error("The selected file is not valid JSON."); }
    $(editorId).value = text;
    status(`Loaded ${file.name}. Review the JSON before inserting.`);
  });
}

$("insert-entity").onclick = async () => {
  let payload;
  try {
    payload = parseEditor("entity-json");
    if (!payload || Array.isArray(payload) || typeof payload !== "object" || !Object.keys(payload).length) {
      throw new Error("Entity definition must be a non-empty JSON object.");
    }
  } catch (error) { status(error.message, "error"); return; }
  if (!await confirmOperation(`Insert this entity definition on ${endpoint().host}:${endpoint().port}?`, "", payload)) return;
  await task("Inserting entity definition...", async () => {
    showResult(await api("insert_entity", { payload, confirm: true }));
    state.entities = [];
    state.selected = null;
    clearEntries();
    renderEntities();
    $("entity-json").value = "";
    $("entity-file").value = "";
  });
};

$("delete-action").onclick = async () => {
  let entity;
  try { entity = requireEntity(); } catch (error) { status(error.message, "error"); return; }
  const action = state.page === "delete-entity" ? "delete_entity" : "delete_entries";
  const operation = action === "delete_entity" ? "Permanently delete entity" : "Permanently delete ALL entries in";
  if (!await confirmOperation(`${operation} ${entity.name} on ${endpoint().host}:${endpoint().port}? This cannot be undone.`, entity.name)) return;
  await task("Deleting...", async () => {
    clearEntries();
    showResult(await api(action, { ...entityTarget(entity), confirm: true }));
    if (action === "delete_entity") {
      state.entities = state.entities.filter((e) => e.name !== entity.name);
      state.selected = null;
      renderEntities();
    }
  });
};

$("download-entries").onclick = () => {
  if (!state.entriesLoaded) return;
  const blob = new Blob([JSON.stringify({ nacatalogs: state.entries }, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `${state.selected.name.replace(/[^a-zA-Z0-9._-]/g, "_")}-entries.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

loadApiOperations();
showPage("api-explorer");

for (const panel of [$("api-console"), $("terminal-output-panel")]) {
  panel.addEventListener("toggle", () => {
    if (panel.open) scrollTerminalToLatest();
  });
}

$("clear-console").onclick = () => {
  $("terminal-output").value = "";
  state.callCount = 0;
  $("api-calls").replaceChildren();
  const empty = document.createElement("p");
  empty.className = "empty";
  empty.textContent = "No API calls yet.";
  $("api-calls").append(empty);
};
