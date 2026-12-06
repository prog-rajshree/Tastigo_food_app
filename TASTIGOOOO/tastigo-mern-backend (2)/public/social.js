// The Social Fridge: split-bill tables and hostel/PG delivery pools.
// Loaded after script.js, so it can use that file's globals (auth, state, foods, restaurants, esc, money, showToast, openModal, closeAll, openOrdersModal).

const social = {
  code: null,        // group currently open in the modal
  view: null,        // last server view of that group
  items: new Map(),  // my items (id -> qty): local copy so +/- feels instant
  pending: 0,        // unsent edits
  saveTimer: null,
  poll: null,
  tick: null,
  listPoll: null,
  mode: null         // 'create' | 'group' | 'join'
};

const $s = sel => document.querySelector(sel);
const fmtClock = secs => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
const KIND_LABEL = { pool: "🏠 Hostel / PG pool", table: "🍕 Table" };

function needSignIn(message) {
  closeAll();
  openAuthModal("login");
  showToast(message || "Sign in to order together");
}

/* ---------------- building ---------------- */

async function saveBuilding() {
  if (!auth.user) return needSignIn("Sign in to save your hostel / PG");
  const value = $s("#buildingInput").value.trim();
  try {
    const { user } = await Api.patch("/auth/me", { building: value });
    auth.user = user;
    showToast(value ? "Hostel / PG saved" : "Cleared", "success");
    refreshHappening();
  } catch (err) {
    showToast(err.message);
  }
}

/* ---------------- "Happening now" cards ---------------- */

async function refreshHappening() {
  const box = $s("#happeningNow");
  const list = $s("#happeningList");
  if (!box || !list) return;

  if (!auth.user) {
    box.classList.add("hidden");
    return;
  }

  let pools = [];
  let mine = [];

  try {
    [{ pools }, { groups: mine }] = await Promise.all([Api.get("/groups/open"), Api.get("/groups/mine")]);
  } catch {
    return; // keep whatever is on screen
  }

  const mineCodes = new Set(mine.map(g => g.code));
  const others = pools.filter(p => !mineCodes.has(p.code));

  const card = (g, label) => `
    <div class="happening-card" data-open-group="${esc(g.code)}">
      <div>
        <strong>${esc(g.restaurant ? g.restaurant.name : "Group")}</strong>
        <small>${esc(KIND_LABEL[g.kind])} · host ${esc(g.host)} · ${g.activeCount}/${g.minMembers} ${g.kind === "pool" ? "ready" : "with items"}</small>
      </div>
      ${g.kind === "pool" && g.status === "open" ? `<span class="count-chip" data-until="${esc(g.expiresAt)}">${fmtClock(g.secondsLeft)}</span>` : ""}
      <button class="primary-btn small">${label}</button>
    </div>`;

  const html =
    mine.map(g => card(g, g.status === "ordered" ? "View" : "Open")).join("") +
    others.map(g => card(g, "Join")).join("");

  list.innerHTML = html;
  box.classList.toggle("hidden", !html);
}

function startListPolling() {
  clearInterval(social.listPoll);
  refreshHappening();
  social.listPoll = setInterval(() => {
    if (!document.hidden && auth.user) refreshHappening();
  }, 10000);
}

function stopListPolling() {
  clearInterval(social.listPoll);
  const box = $s("#happeningNow");
  if (box) box.classList.add("hidden");
}

/* ---------------- create / join ---------------- */

function openCreate(kind) {
  if (!auth.user) return needSignIn();

  social.mode = "create";
  social.code = null;

  const options = restaurants
    .map(r => `<option value="${r.id}">${esc(r.name)} · ${esc(r.cuisine)}</option>`)
    .join("");

  const isPool = kind === "pool";

  $s("#groupModalBody").innerHTML = `
    <div class="modal-icon">${isPool ? "🏠" : "🍕"}</div>
    <span class="mini-label">${isPool ? "HOSTEL / PG POOL" : "SPLIT WITH FRIENDS"}</span>
    <h2>${isPool ? "Start a pool" : "Start a table"}</h2>
    <p class="muted">${isPool
      ? "Neighbours get 7 minutes to join. With 3 or more people, everyone pays 60% less delivery and it arrives together."
      : "Friends join with a code or link and add their own items. Delivery is shared and the bill splits automatically."}</p>
    <form id="createGroupForm" class="group-form" data-kind="${kind}">
      <label>Restaurant<select id="gRestaurant" required>${options}</select></label>
      ${isPool
        ? `<label>Hostel / PG / building<input id="gBuilding" type="text" maxlength="80" required value="${esc(auth.user.building || "")}" placeholder="e.g. Raj PG, Pratap Nagar"></label>`
        : `<label>Delivery address<input id="gAddress" type="text" maxlength="200" required value="${esc(currentAddress())}"></label>`}
      <label>Your room / flat (optional)<input id="gRoom" type="text" maxlength="60" placeholder="e.g. B-12"></label>
      <p class="auth-error hidden" id="gError" role="alert"></p>
      <button class="primary-btn" type="submit">${isPool ? "Open the pool →" : "Create table →"}</button>
    </form>`;

  openModal("#groupModal");
}

function showJoinCard(g) {
  social.mode = "join";
  social.code = g.code;

  $s("#groupModalBody").innerHTML = `
    <div class="modal-icon">${g.kind === "pool" ? "🏠" : "🍕"}</div>
    <span class="mini-label">${esc(KIND_LABEL[g.kind]).toUpperCase()}</span>
    <h2>${esc(g.host)} invited you</h2>
    <p class="muted">${esc(g.restaurant ? g.restaurant.name : "")} · ${g.memberCount} joined${g.kind === "pool" ? ` · ${esc(g.building)}` : ""}</p>
    ${g.kind === "pool" && g.status === "open" ? `<p class="countdown big" data-until="${esc(g.expiresAt)}">${fmtClock(g.secondsLeft)} left</p>` : ""}
    ${g.status !== "open"
      ? `<p class="muted">This group has closed.</p>`
      : `<form id="joinGroupForm" class="group-form">
           <label>Your room / flat (optional)<input id="jRoom" type="text" maxlength="60" placeholder="e.g. B-12"></label>
           <p class="auth-error hidden" id="gError" role="alert"></p>
           <button class="primary-btn" type="submit">Join ${esc(g.host)}'s ${g.kind === "pool" ? "pool" : "table"} →</button>
         </form>`}`;

  openModal("#groupModal");
}

async function openGroup(code) {
  if (!auth.user) return needSignIn("Sign in to join");

  try {
    const { group } = await Api.get(`/groups/${encodeURIComponent(code)}`);
    social.items = new Map();
    social.pending = 0;
    social.view = group;
    social.code = group.code;

    if (!group.joined) return showJoinCard(group);

    social.mode = "group";
    social.items = new Map((group.me ? group.me.items : []).map(i => [i.id, i.qty]));
    renderGroup(group);
    openModal("#groupModal");
    startGroupPolling();

  } catch (err) {
    showToast(err.message);
  }
}

/* ---------------- group view ---------------- */

function myDraftTotals(view) {
  // Subtotal from local (possibly unsaved) items so the bill reacts instantly.
  const menu = foods.filter(f => f.restaurantId === view.restaurant.id);
  const byId = new Map(menu.map(f => [f.id, f]));
  let subtotal = 0;
  for (const [id, qty] of social.items) {
    const f = byId.get(id);
    if (f) subtotal += f.price * qty;
  }
  return subtotal;
}

function renderGroup(view) {

  if (social.mode !== "group" || social.code !== view.code) return;

  const body = $s("#groupModalBody");
  const isPool = view.kind === "pool";
  const link = `${location.origin}/?join=${view.code}`;

  const progress = Math.min(100, Math.round((view.activeCount / view.minMembers) * 100));

  const banner = !isPool
    ? `<div class="banner neutral">Delivery is one shared charge, split equally.${view.unlocked ? "" : " Add at least two people with items to place the order."}</div>`
    : view.unlocked
      ? `<div class="banner win">🎉 Unlocked! Delivery is 60% off for everyone in the pool.</div>`
      : `<div class="banner">${view.needMore} more ${view.needMore === 1 ? "person needs" : "people need"} to add items to unlock <strong>60% off delivery</strong>.
           <div class="bar"><span style="width:${progress}%"></span></div></div>`;

  const members = view.members.map(m => `
    <div class="member ${m.isMe ? "me" : ""}">
      <div>
        <strong>${esc(m.name)}${m.isMe ? " (you)" : ""}</strong>
        ${m.room ? `<small> · ${esc(m.room)}</small>` : ""}
        <div class="member-items">${m.items.length
          ? m.items.map(i => `${esc(i.name)} × ${i.qty}`).join(", ")
          : "<em>No items yet</em>"}</div>
      </div>
      <div class="member-amount">${m.items.length ? money(m.total) : "–"}</div>
    </div>`).join("");

  let editor = "";
  let bill = "";

  if (view.status === "open") {

    const menu = foods.filter(f => f.restaurantId === view.restaurant.id);

    editor = `
      <h3 class="group-sub">Your order</h3>
      <div class="menu-list">${menu.map(f => {
        const qty = social.items.get(f.id) || 0;
        return `
          <div class="menu-row">
            <img src="${esc(f.img)}" alt="">
            <div><strong>${esc(f.name)}</strong><small>${money(f.price)}</small></div>
            <div class="qty">
              <button type="button" data-g-qty="${f.id}" data-change="-1" ${qty ? "" : "disabled"}>−</button>
              <span>${qty}</span>
              <button type="button" data-g-qty="${f.id}" data-change="1">+</button>
            </div>
          </div>`;
      }).join("")}</div>
      <div class="group-opts">
        <label>Room / flat<input id="gMyRoom" type="text" maxlength="60" value="${esc(view.me.room || "")}"></label>
        <label>Payment
          <select id="gPay">
            <option value="cod" ${view.me.paymentMethod === "cod" ? "selected" : ""}>Cash on delivery</option>
            <option value="demo_online" ${view.me.paymentMethod === "demo_online" ? "selected" : ""}>Pay online (demo)</option>
          </select>
        </label>
      </div>`;

    const draft = myDraftTotals(view);
    const me = view.me;
    const synced = social.pending === 0;
    const sub = synced ? me.subtotal : draft;

    bill = `
      <div class="bill-box">
        <div class="bill-line"><span>Your items</span><span>${money(sub)}</span></div>
        <div class="bill-line"><span>Your share of delivery</span><span>${synced
          ? (me.deliverySaving > 0 ? `<s>${money(me.deliveryFee + me.deliverySaving)}</s> ${money(me.deliveryFee)}` : (me.deliveryFee ? money(me.deliveryFee) : "FREE"))
          : "…"}</span></div>
        ${synced && me.deliverySaving > 0 ? `<div class="bill-line discount"><span>You save on delivery</span><span>${money(me.deliverySaving)}</span></div>` : ""}
        <div class="bill-line total"><span>You pay</span><span>${synced ? money(me.total) : "…"}</span></div>
      </div>`;
  }

  const ended = {
    ordered: `<div class="banner win">✅ Ordered together! ${view.orderNos.length ? "Your food is on its way with the group." : "You had no items, so you weren't charged."}</div>
              ${view.skipped && view.skipped.length ? `<p class="muted">Left out because items became unavailable: ${esc(view.skipped.join(", "))}.</p>` : ""}
              ${view.orderNos.length ? `<button class="primary-btn" id="gTrack">Track my order →</button>` : ""}`,
    expired: `<div class="banner">${isPool
      ? `The window closed before ${view.minMembers} people had items, so no orders were placed and nobody was charged.`
      : "This table timed out. Nobody was charged."}</div>`,
    cancelled: `<div class="banner">The host cancelled this group. Nobody was charged.</div>`,
    processing: `<div class="banner">Placing the group order…</div>`
  }[view.status] || "";

  const actions = view.status === "open"
    ? `<div class="group-actions">
         ${view.isHost
           ? `<button class="primary-btn" id="gPlace">${isPool ? "Close early & order" : "Place group order"}</button>
              <button class="ghost-btn" id="gCancel">Cancel group</button>`
           : `<button class="ghost-btn" id="gLeave">Leave group</button>`}
       </div>`
    : "";

  body.innerHTML = `
    <div class="group-top">
      <div>
        <span class="mini-label">${esc(KIND_LABEL[view.kind]).toUpperCase()}</span>
        <h2>${esc(view.restaurant.name)}</h2>
        <small class="muted">${isPool ? `📍 ${esc(view.address)}` : `📍 ${esc(view.address)}`} · host ${esc(view.host)}</small>
      </div>
      ${isPool && view.status === "open" ? `<div class="countdown" data-until="${esc(view.expiresAt)}">${fmtClock(view.secondsLeft)}</div>` : ""}
    </div>

    ${view.status === "open" ? `
      <div class="invite">
        <div><small>Invite code</small><strong class="code">${esc(view.code)}</strong></div>
        <button class="ghost-btn" id="gCopy" data-link="${esc(link)}">Copy link</button>
        <a class="ghost-btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Join my Tastigo ${isPool ? "pool" : "table"} for ${view.restaurant.name}: ${link}`)}">WhatsApp</a>
      </div>` : ""}

    ${view.status === "open" ? banner : ended}

    <h3 class="group-sub">Who's in (${view.members.length})</h3>
    <div class="members">${members}</div>
    ${editor}
    ${bill}
    ${actions}`;
}

/* ---------------- polling & countdown ---------------- */

function startGroupPolling() {
  clearInterval(social.poll);
  clearInterval(social.tick);

  social.poll = setInterval(async () => {

    const modal = $s("#groupModal");

    if (!modal || !modal.classList.contains("open") || social.mode !== "group") {
      clearInterval(social.poll);
      clearInterval(social.tick);
      return;
    }

    // Don't wipe the screen while the person is typing or has unsent +/- taps.
    const typing = modal.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName);
    if (typing || social.pending) return;

    await refreshGroup();

  }, 4000);

  social.tick = setInterval(updateCountdowns, 1000);
}

async function refreshGroup(force = false) {
  try {
    const { group } = await Api.get(`/groups/${encodeURIComponent(social.code)}`);
    const was = social.view && social.view.status;
    social.view = group;
    if (!social.pending || force) {
      social.items = new Map((group.me ? group.me.items : []).map(i => [i.id, i.qty]));
    }
    renderGroup(group);
    if (was === "open" && group.status === "ordered") {
      showToast("Group order placed. It all arrives together!", "success");
      refreshHappening();
    }
  } catch (err) {
    if (err.status === 401) handleSessionExpired();
  }
}

function updateCountdowns() {
  document.querySelectorAll("[data-until]").forEach(el => {
    const secs = Math.max(0, Math.ceil((new Date(el.dataset.until) - Date.now()) / 1000));
    el.textContent = el.classList.contains("big") ? `${fmtClock(secs)} left` : fmtClock(secs);
  });

  // When the clock hits zero, ask the server straight away: it closes overdue pools on read.
  const v = social.view;
  if (v && v.status === "open" && v.kind === "pool" && new Date(v.expiresAt) <= Date.now() && !social.closing) {
    social.closing = true;
    refreshGroup(true).finally(() => { social.closing = false; });
  }
}

/* ---------------- saving my items ---------------- */

function queueItemSave() {
  social.pending++;
  clearTimeout(social.saveTimer);
  social.saveTimer = setTimeout(saveMyItems, 450);
}

async function saveMyItems() {
  const sent = social.pending;
  const payload = {
    items: [...social.items].filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty })),
    paymentMethod: $s("#gPay") ? $s("#gPay").value : undefined,
    room: $s("#gMyRoom") ? $s("#gMyRoom").value : undefined
  };

  try {
    const { group } = await Api.put(`/groups/${encodeURIComponent(social.code)}/items`, payload);
    social.pending = Math.max(0, social.pending - sent);
    social.view = group;
    if (!social.pending) social.items = new Map(group.me.items.map(i => [i.id, i.qty]));
    renderGroup(group);
  } catch (err) {
    social.pending = 0;
    showToast(err.message);
    refreshGroup(true);
  }
}

/* ---------------- events ---------------- */

document.addEventListener("click", async event => {

  const t = event.target;

  const start = t.closest("[data-social-start]");
  if (start) return openCreate(start.dataset.socialStart);

  const open = t.closest("[data-open-group]");
  if (open) return openGroup(open.dataset.openGroup);

  if (t.id === "saveBuilding") return saveBuilding();

  const qtyBtn = t.closest("[data-g-qty]");
  if (qtyBtn && social.view && social.view.status === "open") {
    const id = Number(qtyBtn.dataset.gQty);
    const next = Math.max(0, Math.min(20, (social.items.get(id) || 0) + Number(qtyBtn.dataset.change)));
    social.items.set(id, next);
    queueItemSave();
    renderGroup(social.view);
    return;
  }

  if (t.id === "gCopy") {
    try {
      await navigator.clipboard.writeText(t.dataset.link);
      showToast("Invite link copied", "success");
    } catch {
      showToast(t.dataset.link);
    }
    return;
  }

  if (t.id === "gTrack") {
    closeAll();
    return openOrdersModal();
  }

  if (t.id === "gLeave") {
    try {
      await Api.post(`/groups/${encodeURIComponent(social.code)}/leave`);
      closeAll();
      showToast("You left the group");
      refreshHappening();
    } catch (err) { showToast(err.message); }
    return;
  }

  if (t.id === "gCancel") {
    try {
      const { group } = await Api.post(`/groups/${encodeURIComponent(social.code)}/cancel`);
      social.view = group;
      renderGroup(group);
      refreshHappening();
    } catch (err) { showToast(err.message); }
    return;
  }

  if (t.id === "gPlace") {
    t.disabled = true;
    try {
      // Flush any unsent edits first so the order matches what's on screen.
      clearTimeout(social.saveTimer);
      if (social.pending) await saveMyItems();
      const { group } = await Api.post(`/groups/${encodeURIComponent(social.code)}/place`);
      social.view = group;
      renderGroup(group);
      showToast("Group order placed!", "success");
      refreshHappening();
    } catch (err) {
      t.disabled = false;
      showToast(err.message);
      refreshGroup(true);
    }
  }
});

document.addEventListener("change", event => {
  if (event.target.id === "gPay" || event.target.id === "gMyRoom") queueItemSave();
});

document.addEventListener("submit", async event => {

  const form = event.target;

  if (form.id === "createGroupForm") {
    event.preventDefault();
    const err = $s("#gError");
    const kind = form.dataset.kind;
    try {
      const body = {
        kind,
        restaurantId: Number($s("#gRestaurant").value),
        room: $s("#gRoom").value.trim() || undefined
      };
      if (kind === "pool") body.building = $s("#gBuilding").value.trim();
      else body.address = $s("#gAddress").value.trim();

      const { group } = await Api.post("/groups", body);

      if (kind === "pool" && auth.user) auth.user.building = group.building;

      social.mode = "group";
      social.code = group.code;
      social.view = group;
      social.items = new Map();
      renderGroup(group);
      startGroupPolling();
      refreshHappening();
    } catch (e) {
      err.textContent = e.message;
      err.classList.remove("hidden");
    }
  }

  if (form.id === "joinGroupForm") {
    event.preventDefault();
    try {
      const { group } = await Api.post(`/groups/${encodeURIComponent(social.code)}/join`, { room: $s("#jRoom").value.trim() || undefined });
      social.mode = "group";
      social.view = group;
      social.items = new Map();
      renderGroup(group);
      startGroupPolling();
      refreshHappening();
    } catch (e) {
      const err = $s("#gError");
      err.textContent = e.message;
      err.classList.remove("hidden");
    }
  }

  if (form.id === "joinCodeForm") {
    event.preventDefault();
    const code = $s("#joinCodeInput").value.trim().toUpperCase();
    if (!/^[A-HJKMNP-Z2-9]{6}$/.test(code)) return showToast("Codes are 6 letters or numbers");
    $s("#joinCodeInput").value = "";
    openGroup(code);
  }
});

/* ---------------- hooks into script.js ---------------- */

// Wrap (not edit) the sign-in/out functions from script.js so the Social Fridge reacts to them.
const _onSignedIn = window.onSignedIn;
window.onSignedIn = async function (user, opts) {
  await _onSignedIn(user, opts);
  const input = $s("#buildingInput");
  if (input) input.value = user.building || "";
  startListPolling();
  if (social.pendingJoin) {
    const code = social.pendingJoin;
    social.pendingJoin = null;
    openGroup(code);
  }
};

const _setSignedOutUI = window.setSignedOutUI;
window.setSignedOutUI = function () {
  _setSignedOutUI();
  stopListPolling();
  clearInterval(social.poll);
  clearInterval(social.tick);
  const input = $s("#buildingInput");
  if (input) input.value = "";
};

// Invite links look like /?join=ABC123
(async function handleInviteLink() {
  const code = (new URLSearchParams(location.search).get("join") || "").toUpperCase();
  if (!/^[A-HJKMNP-Z2-9]{6}$/.test(code)) return;
  await window.tastigoReady;
  history.replaceState(null, "", location.pathname);
  if (auth.user) openGroup(code);
  else {
    social.pendingJoin = code;
    openAuthModal("login");
    showToast("Sign in to join the group");
  }
})();
