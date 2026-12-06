// ============================================================
// TASTIGO - PHASE 1
// Expanded restaurants, food menu, search, filters,
// restaurant menus, favourites and cart
// ============================================================


// ============================================================
// RESTAURANTS
// ============================================================

// Catalog data now comes from the backend (GET /api/restaurants, /api/foods).
let restaurants = [];
let foods = [];


// ============================================================
// APPLICATION STATE
// ============================================================

let state = {
  mood: "all",
  budget: 500,
  cuisine: "all",
  diet: "all",
  search: "",
  selectedRestaurant: "all",
  coupon: "",
  quote: null,

  cart: JSON.parse(
    localStorage.getItem("tastigo-cart") || "[]"
  ),

  favorites: JSON.parse(
    localStorage.getItem("tastigo-favorites") || "[]"
  )
};


// ============================================================
// SHORT DOM HELPERS
// ============================================================

const $ = selector => document.querySelector(selector);

const $$ = selector => [
  ...document.querySelectorAll(selector)
];


// ============================================================
// SAVE LOCAL DATA
// ============================================================

function saveState() {
  localStorage.setItem(
    "tastigo-cart",
    JSON.stringify(state.cart)
  );

  localStorage.setItem(
    "tastigo-favorites",
    JSON.stringify(state.favorites)
  );

  queueSync();
}


// ============================================================
// TOAST MESSAGE
// ============================================================

function showToast(message, type = "normal") {

  const container = $("#toast-container");

  if (!container) return;

  const toast = document.createElement("div");

  toast.className = `toast ${type}`;

  const icon = document.createElement("span");
  icon.textContent = type === "success" ? "✓" : "i";
  toast.append(icon, document.createTextNode(" " + message));

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add("show");
  }, 20);

  setTimeout(() => {

    toast.classList.remove("show");

    setTimeout(() => {
      toast.remove();
    }, 250);

  }, 2800);
}


// ============================================================
// FILTER MATCHING
// ============================================================

function matchesFilters(food) {

  const query = state.search
    .trim()
    .toLowerCase();

  const searchableText =
    `${food.name}
     ${food.restaurant}
     ${food.cuisine}
     ${food.tags.join(" ")}`
      .toLowerCase();

  const searchOk =
    !query ||
    searchableText.includes(query);

  const moodOk =
    state.mood === "all" ||
    food.moods.includes(state.mood);

  const cuisineOk =
    state.cuisine === "all" ||
    food.cuisine === state.cuisine;

  const dietOk =
    state.diet === "all" ||
    food.diet === state.diet;

  const restaurantOk =
    state.selectedRestaurant === "all" ||
    food.restaurantId ===
      Number(state.selectedRestaurant);

  const budgetOk =
    food.price <= state.budget;

  return (
    searchOk &&
    moodOk &&
    cuisineOk &&
    dietOk &&
    restaurantOk &&
    budgetOk
  );
}


// ============================================================
// RENDER FOOD ITEMS
// ============================================================

function renderFoods() {

  const grid = $("#foodGrid");

  if (!grid) return;

  const list =
    foods.filter(matchesFilters);

  const count =
    $("#resultCount");

  if (count) {
    count.textContent = list.length;
  }

  const moodNames = {
    all: "Top picks for your mood",
    comfort: "Comfort food picks",
    spicy: "Spicy picks",
    healthy: "Healthy picks",
    sweet: "Sweet cravings",
    quick: "Quick bite picks",
    party: "Party-ready picks"
  };

  const heading =
    $("#resultHeading");

  if (heading) {

    if (
      state.selectedRestaurant !== "all"
    ) {

      const restaurant =
        restaurants.find(
          r =>
            r.id ===
            Number(
              state.selectedRestaurant
            )
        );

      heading.textContent =
        restaurant
          ? `${restaurant.name} — Menu`
          : "Restaurant Menu";

    } else {

      heading.textContent =
        state.search
          ? `Results for “${state.search}”`
          : moodNames[state.mood];
    }
  }

  const emptyState =
    $("#emptyState");

  if (emptyState) {
    emptyState.classList.toggle(
      "hidden",
      list.length !== 0
    );
  }

  grid.innerHTML =
    list.map(foodCard).join("");
}


// ============================================================
// FOOD CARD
// ============================================================

function foodCard(food) {

  const favourite =
    state.favorites.includes(food.id);

  return `
    <article class="food-card">

      <div
        class="food-image-wrap"
        data-open-item="${food.id}"
      >

        <img
          src="${food.img}"
          alt="${food.name}"
          loading="lazy"
        >

        <span class="food-badge">
          ${food.tags[0]}
        </span>

        <span
          class="veg-dot"
          title="${
            food.diet === "veg"
              ? "Vegetarian"
              : "Non-vegetarian"
          }"
        ></span>

        <button
          class="fav-btn ${
            favourite ? "active" : ""
          }"
          data-fav="${food.id}"
          aria-label="Favourite"
        >
          ${favourite ? "♥" : "♡"}
        </button>

      </div>

      <div class="food-info">

        <h3>${food.name}</h3>

        <div class="food-sub">
          ${food.restaurant}
          ·
          ${food.cuisine}
        </div>

        <div class="food-meta">

          <span class="rating">
            ★ ${food.rating}
          </span>

          <span>
            ${food.time}
          </span>

          <strong class="price">
            ₹${food.price}
          </strong>

        </div>

        <button
          class="add-btn"
          data-add="${food.id}"
        >
          + Add to cart
        </button>

      </div>

    </article>
  `;
}


// ============================================================
// RENDER RESTAURANTS
// ============================================================

function renderRestaurants(showAll = false) {

  const grid =
    $("#restaurantGrid");

  if (!grid) return;

  const list =
    showAll
      ? restaurants
      : restaurants.slice(0, 6);

  grid.innerHTML =
    list.map(restaurant => {

      return `
        <article
          class="restaurant-card"
          data-restaurant="${restaurant.id}"
          role="button"
          tabindex="0"
        >

          <img
            src="${restaurant.img}"
            alt="${restaurant.name}"
            loading="lazy"
          >

          <div class="restaurant-info">

            <h3>
              ${restaurant.name}
            </h3>

            <p>
              ${restaurant.cuisine}
            </p>

            <div class="restaurant-line">

              <span class="restaurant-rating">
                ★ ${restaurant.rating}
              </span>

              <span>
                ⏱ ${restaurant.time}
              </span>

            </div>

            <button
              class="text-btn restaurant-menu-btn"
              data-restaurant="${restaurant.id}"
            >
              View menu →
            </button>

          </div>

        </article>
      `;

    }).join("");
}


// ============================================================
// OPEN RESTAURANT MENU
// ============================================================

function openRestaurantMenu(id) {

  const restaurant =
    restaurants.find(
      r => r.id === Number(id)
    );

  if (!restaurant) return;

  state.selectedRestaurant =
    restaurant.id;

  state.search = "";

  if ($("#globalSearch")) {
    $("#globalSearch").value = "";
  }

  if ($("#heroSearch")) {
    $("#heroSearch").value = "";
  }

  if ($("#clearSearch")) {
    $("#clearSearch").style.display =
      "none";
  }

  renderFoods();

  const section =
    $("#recommendationSection");

  if (section) {

    section.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  }

  showToast(
    `${restaurant.name} menu opened`,
    "success"
  );
}


// ============================================================
// CLEAR RESTAURANT
// ============================================================

function clearRestaurantSelection() {

  state.selectedRestaurant =
    "all";

  renderFoods();
}


// ============================================================
// ADD TO CART
// ============================================================

function addToCart(id) {

  const food =
    foods.find(
      item => item.id === id
    );

  if (!food) return;

  const existing =
    state.cart.find(
      item => item.id === id
    );

  if (existing) {

    existing.qty++;

  } else {

    state.cart.push({
      id: id,
      qty: 1
    });

  }

  saveState();

  renderCart();

  updateCartCount();

  showToast(
    `${food.name} added to your cart`,
    "success"
  );
}


// ============================================================
// CART COUNT
// ============================================================

function updateCartCount() {

  const cartCount =
    $("#cartCount");

  if (!cartCount) return;

  cartCount.textContent =
    state.cart.reduce(
      (total, item) =>
        total + item.qty,
      0
    );
}


// ============================================================
// RENDER CART
// ============================================================

function renderCart() {

  const body =
    $("#cartBody");

  const footer =
    $("#cartFooter");

  if (!body || !footer) return;

  if (!state.cart.length) {

    body.innerHTML = `
      <div class="cart-empty">

        <div>🛒</div>

        <h3>
          Your cart is waiting
        </h3>

        <p>
          Add something delicious
          to get started.
        </p>

      </div>
    `;

    footer.innerHTML = "";

    return;
  }

  body.innerHTML =
    state.cart.map(item => {

      const food =
        foods.find(
          f => f.id === item.id
        );

      if (!food) return "";

      return `
        <div class="cart-item">

          <img
            src="${food.img}"
            alt="${food.name}"
          >

          <div>

            <h4>
              ${food.name}
            </h4>

            <small>
              ₹${food.price}
              ·
              ${food.restaurant}
            </small>

            <div class="qty">

              <button
                data-qty="${food.id}"
                data-change="-1"
              >
                −
              </button>

              <span>
                ${item.qty}
              </span>

              <button
                data-qty="${food.id}"
                data-change="1"
              >
                +
              </button>

            </div>

          </div>

          <strong>
            ₹${food.price * item.qty}
          </strong>

        </div>
      `;

    }).join("");

  const subtotal =
    state.cart.reduce(
      (total, item) => {

        const food =
          foods.find(
            f => f.id === item.id
          );

        return total +
          (
            food
              ? food.price * item.qty
              : 0
          );

      },
      0
    );

  const delivery =
    subtotal >= 399
      ? 0
      : 35;

  // A server quote only counts while it matches the current cart (otherwise it is stale).
  const quoteIsFresh =
    state.quote && state.quote.subtotal === subtotal;

  const discount =
    quoteIsFresh ? state.quote.discount : 0;

  const total =
    subtotal + delivery - discount;

  footer.innerHTML = `

    <div class="coupon-row">
      <input
        id="couponInput"
        type="text"
        maxlength="30"
        placeholder="Coupon code"
        value="${esc(state.coupon)}"
      >
      <button type="button" id="applyCoupon">
        ${state.coupon && quoteIsFresh ? "Applied ✓" : "Apply"}
      </button>
    </div>

    <div class="bill-line">
      <span>Item total</span>
      <span>₹${subtotal}</span>
    </div>

    <div class="bill-line">
      <span>Delivery fee</span>
      <span>
        ${
          delivery === 0
            ? "FREE"
            : "₹35"
        }
      </span>
    </div>

    ${
      discount
        ? `<div class="bill-line discount">
             <span>Coupon ${esc(state.quote.couponCode)}</span>
             <span>−₹${discount}</span>
           </div>`
        : ""
    }

    <div class="bill-line total">
      <span>Total</span>
      <span>₹${total}</span>
    </div>

    <select id="paymentMethod" class="pay-select" aria-label="Payment method">
      <option value="cod">Cash on delivery</option>
      <option value="demo_online">Pay online (demo)</option>
    </select>

    <button
      class="checkout-btn"
      id="checkoutBtn"
    >
      ${auth.user ? "Place order →" : "Sign in to order →"}
    </button>
  `;
}


// ============================================================
// PANELS / MODALS
// ============================================================

function openPanel(id) {

  const overlay =
    $("#overlay");

  const panel =
    $(id);

  if (overlay) {
    overlay.classList.add("active");
  }

  if (panel) {
    panel.classList.add("open");
  }
}


function closeAll() {

  const overlay =
    $("#overlay");

  if (overlay) {
    overlay.classList.remove(
      "active"
    );
  }

  $$(".side-panel, .modal")
    .forEach(element => {
      element.classList.remove(
        "open"
      );
    });
}


function openModal(id) {

  closeAll();

  const modal =
    $(id);

  if (modal) {
    modal.classList.add("open");
  }
}


// ============================================================
// FOOD DETAILS
// ============================================================

function showItem(id) {

  const food =
    foods.find(
      item => item.id === id
    );

  if (!food) return;

  const content =
    $("#itemModalContent");

  if (!content) return;

  content.innerHTML = `

    <img
      class="item-modal-hero"
      src="${food.img}"
      alt="${food.name}"
    >

    <div class="item-modal-info">

      <span class="mini-label">
        ${food.restaurant.toUpperCase()}
      </span>

      <h2>
        ${food.name}
      </h2>

      <p class="muted">
        ${food.desc}
      </p>

      <div class="item-tags">

        ${food.moods.map(
          mood =>
            `<span class="item-tag">
              ${mood}
            </span>`
        ).join("")}

        <span class="item-tag">
          ${food.cuisine}
        </span>

        <span class="item-tag">
          ${
            food.diet === "veg"
              ? "Vegetarian"
              : "Non-vegetarian"
          }
        </span>

      </div>

      <div class="item-modal-bottom">

        <strong>
          ₹${food.price}
        </strong>

        <button
          class="primary-btn"
          data-add="${food.id}"
        >
          Add to cart
        </button>

      </div>

    </div>
  `;

  openModal("#itemModal");
}


// ============================================================
// APPLY FILTERS
// ============================================================

function applyFilters() {

  renderFoods();

  const section =
    $("#recommendationSection");

  if (section) {

    section.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  }

  const count =
    $("#resultCount");

  showToast(
    `${count ? count.textContent : 0} tasty matches found`,
    "success"
  );
}


// ============================================================
// SEARCH
// ============================================================

function setSearch(value) {

  state.search =
    value;

  state.selectedRestaurant =
    "all";

  if ($("#globalSearch")) {
    $("#globalSearch").value =
      value;
  }

  if ($("#heroSearch")) {
    $("#heroSearch").value =
      value;
  }

  if ($("#clearSearch")) {
    $("#clearSearch").style.display =
      value ? "block" : "none";
  }

  renderFoods();
}


// ============================================================
// RESET FILTERS
// ============================================================

function resetFilters() {

  state.mood = "all";
  state.budget = 500;
  state.cuisine = "all";
  state.diet = "all";
  state.search = "";
  state.selectedRestaurant = "all";

  if ($("#budgetSlider")) {
    $("#budgetSlider").value =
      500;
  }

  if ($("#budgetValue")) {
    $("#budgetValue").textContent =
      500;
  }

  $$(".mood-card")
    .forEach(button => {

      button.classList.toggle(
        "active",
        button.dataset.mood === "all"
      );

    });

  $$("[data-cuisine]")
    .forEach(button => {

      button.classList.toggle(
        "active",
        button.dataset.cuisine === "all"
      );

    });

  $$(".diet-pill")
    .forEach(button => {

      button.classList.remove(
        "active"
      );

    });

  if ($("#globalSearch")) {
    $("#globalSearch").value = "";
  }

  if ($("#heroSearch")) {
    $("#heroSearch").value = "";
  }

  if ($("#clearSearch")) {
    $("#clearSearch").style.display =
      "none";
  }

  renderFoods();

  showToast(
    "Filters reset"
  );
}


// ============================================================
// ADD MORE CUISINE FILTERS AUTOMATICALLY
// ============================================================

function addDynamicCuisinePills() {

  const container =
    $("#cuisinePills");

  if (!container) return;

  const cuisines =
    [
      ...new Set(
        foods.map(
          food => food.cuisine
        )
      )
    ];

  cuisines.forEach(cuisine => {

    const exists =
      [
        ...container.querySelectorAll(
          "[data-cuisine]"
        )
      ].some(
        button =>
          button.dataset.cuisine ===
          cuisine
      );

    if (exists) return;

    const button =
      document.createElement(
        "button"
      );

    button.className =
      "choice-pill";

    button.dataset.cuisine =
      cuisine;

    button.textContent =
      cuisine;

    container.appendChild(
      button
    );
  });
}


// ============================================================
// MOOD FILTER
// ============================================================

$$(".mood-card")
  .forEach(button => {

    button.addEventListener(
      "click",
      () => {

        $$(".mood-card")
          .forEach(item =>
            item.classList.remove(
              "active"
            )
          );

        button.classList.add(
          "active"
        );

        state.mood =
          button.dataset.mood;

        state.selectedRestaurant =
          "all";

        renderFoods();
      }
    );

  });


// ============================================================
// BUDGET FILTER
// ============================================================

const budgetSlider =
  $("#budgetSlider");

if (budgetSlider) {

  budgetSlider.addEventListener(
    "input",
    event => {

      state.budget =
        Number(
          event.target.value
        );

      if ($("#budgetValue")) {

        $("#budgetValue")
          .textContent =
          state.budget;

      }

      renderFoods();
    }
  );
}


// ============================================================
// GLOBAL CLICK EVENTS
// ============================================================

document.addEventListener(
  "click",
  event => {

    // -------------------------
    // Cuisine
    // -------------------------

    const cuisine =
      event.target.closest(
        "[data-cuisine]"
      );

    if (cuisine) {

      $$("[data-cuisine]")
        .forEach(button =>
          button.classList.remove(
            "active"
          )
        );

      cuisine.classList.add(
        "active"
      );

      state.cuisine =
        cuisine.dataset.cuisine;

      state.selectedRestaurant =
        "all";

      renderFoods();

      return;
    }


    // -------------------------
    // Diet
    // -------------------------

    const diet =
      event.target.closest(
        "[data-diet]"
      );

    if (diet) {

      const active =
        diet.classList.contains(
          "active"
        );

      $$(".diet-pill")
        .forEach(button =>
          button.classList.remove(
            "active"
          )
        );

      state.diet =
        active
          ? "all"
          : diet.dataset.diet;

      if (!active) {
        diet.classList.add(
          "active"
        );
      }

      renderFoods();

      return;
    }


    // -------------------------
    // Restaurant
    // -------------------------

    const restaurantButton =
      event.target.closest(
        "[data-restaurant]"
      );

    if (restaurantButton) {

      event.stopPropagation();

      openRestaurantMenu(
        restaurantButton.dataset.restaurant
      );

      return;
    }


    // -------------------------
    // Add to cart
    // -------------------------

    const add =
      event.target.closest(
        "[data-add]"
      );

    if (add) {

      addToCart(
        Number(
          add.dataset.add
        )
      );

      if (
        event.target.closest(
          "#itemModal"
        )
      ) {
        closeAll();
      }

      return;
    }


    // -------------------------
    // Favourite
    // -------------------------

    const favourite =
      event.target.closest(
        "[data-fav]"
      );

    if (favourite) {

      event.stopPropagation();

      const id =
        Number(
          favourite.dataset.fav
        );

      if (
        state.favorites.includes(
          id
        )
      ) {

        state.favorites =
          state.favorites.filter(
            item => item !== id
          );

        showToast(
          "Removed from favourites"
        );

      } else {

        state.favorites.push(
          id
        );

        showToast(
          "Added to favourites",
          "success"
        );
      }

      saveState();

      renderFoods();

      return;
    }


    // -------------------------
    // Food details
    // -------------------------

    const food =
      event.target.closest(
        "[data-open-item]"
      );

    if (
      food &&
      !event.target.closest(
        "[data-fav]"
      )
    ) {

      showItem(
        Number(
          food.dataset.openItem
        )
      );

      return;
    }


    // -------------------------
    // Cart quantity
    // -------------------------

    const quantityButton =
      event.target.closest(
        "[data-qty]"
      );

    if (quantityButton) {

      const id =
        Number(
          quantityButton.dataset.qty
        );

      const change =
        Number(
          quantityButton.dataset.change
        );

      const item =
        state.cart.find(
          cartItem =>
            cartItem.id === id
        );

      if (item) {

        item.qty += change;

        if (item.qty <= 0) {

          state.cart =
            state.cart.filter(
              cartItem =>
                cartItem.id !== id
            );
        }
      }

      saveState();

      renderCart();

      updateCartCount();
    }

  }
);


// ============================================================
// SEARCH INPUTS
// ============================================================

const globalSearch =
  $("#globalSearch");

if (globalSearch) {

  globalSearch.addEventListener(
    "input",
    event => {

      setSearch(
        event.target.value
      );

    }
  );
}


const heroSearch =
  $("#heroSearch");

if (heroSearch) {

  heroSearch.addEventListener(
    "input",
    event => {

      setSearch(
        event.target.value
      );

    }
  );
}


// ============================================================
// HERO SEARCH BUTTON
// ============================================================

const heroSearchBtn =
  $("#heroSearchBtn");

if (heroSearchBtn) {

  heroSearchBtn.addEventListener(
    "click",
    () => {

      const section =
        $("#recommendationSection");

      if (section) {

        section.scrollIntoView({
          behavior: "smooth"
        });

      }

    }
  );
}


// ============================================================
// CLEAR SEARCH
// ============================================================

const clearSearch =
  $("#clearSearch");

if (clearSearch) {

  clearSearch.addEventListener(
    "click",
    () => {

      setSearch("");

    }
  );
}


// ============================================================
// QUICK SEARCH BUTTONS
// ============================================================

$$(".quick-search")
  .forEach(button => {

    button.addEventListener(
      "click",
      () => {

        setSearch(
          button.dataset.search
        );

        const section =
          $("#recommendationSection");

        if (section) {

          section.scrollIntoView({
            behavior: "smooth"
          });

        }

      }
    );

  });


// ============================================================
// FILTER BUTTONS
// ============================================================

const applyFilter =
  $("#applyFilter");

if (applyFilter) {

  applyFilter.addEventListener(
    "click",
    applyFilters
  );
}


const resetMood =
  $("#resetMood");

if (resetMood) {

  resetMood.addEventListener(
    "click",
    resetFilters
  );
}


const emptyReset =
  $("#emptyReset");

if (emptyReset) {

  emptyReset.addEventListener(
    "click",
    resetFilters
  );
}


// ============================================================
// CART BUTTON
// ============================================================

const cartBtn =
  $("#cartBtn");

if (cartBtn) {

  cartBtn.addEventListener(
    "click",
    () => {

      renderCart();

      openPanel(
        "#cartPanel"
      );

    }
  );
}


// ============================================================
// LOGIN
// ============================================================

const loginBtn =
  $("#loginBtn");

if (loginBtn) {

  loginBtn.addEventListener(
    "click",
    () => {

      if (auth.user) {
        signOut();
        return;
      }

      openAuthModal("login");

    }
  );
}


// ============================================================
// LOCATION
// ============================================================

const locationBtn =
  $("#locationBtn");

if (locationBtn) {

  locationBtn.addEventListener(
    "click",
    () => {

      openModal(
        "#locationModal"
      );

    }
  );
}


// ============================================================
// ORDERS
// ============================================================

const ordersBtn =
  $("#ordersBtn");

if (ordersBtn) {

  ordersBtn.addEventListener(
    "click",
    () => openOrdersModal()
  );
}


// ============================================================
// OFFERS
// ============================================================

const offersBtn =
  $("#offersBtn");

if (offersBtn) {

  offersBtn.addEventListener(
    "click",
    () => {

      showToast(
        "TASTY100 gives ₹100 OFF on your first demo order",
        "success"
      );

    }
  );
}


// ============================================================
// CLAIM OFFER
// ============================================================

const claimOffer =
  $("#claimOffer");

if (claimOffer) {

  claimOffer.addEventListener(
    "click",
    async () => {

      try {

        await navigator.clipboard
          .writeText(
            "TASTY100"
          );

        showToast(
          "TASTY100 copied to clipboard",
          "success"
        );

      } catch {

        showToast(
          "Use code TASTY100 at checkout",
          "success"
        );

      }

    }
  );
}


// ============================================================
// SAVE LOCATION
// ============================================================

const saveLocation =
  $("#saveLocation");

if (saveLocation) {

  saveLocation.addEventListener(
    "click",
    () => {

      const input =
        $("#locationInput");

      const value =
        input &&
        input.value.trim()
          ? input.value.trim()
          : "Jaipur, Rajasthan";

      const locationText =
        document.querySelector(
          ".location-btn strong"
        );

      if (locationText) {

        locationText.textContent =
          value;

      }

      if (auth.user) {
        Api.patch("/auth/me", { address: value }).catch(() => {});
      }

      closeAll();

      showToast(
        `Delivery location set to ${value}`,
        "success"
      );

    }
  );
}


// ============================================================
// MOBILE MENU
// ============================================================

const mobileMenu =
  $("#mobileMenu");

if (mobileMenu) {

  mobileMenu.addEventListener(
    "click",
    () => {

      showToast(
        "Use the search and Smart Filter to explore Tastigo"
      );

    }
  );
}


// ============================================================
// OVERLAY
// ============================================================

const overlay =
  $("#overlay");

if (overlay) {

  overlay.addEventListener(
    "click",
    closeAll
  );
}


// ============================================================
// CLOSE BUTTONS
// ============================================================

$$("[data-close]")
  .forEach(button => {

    button.addEventListener(
      "click",
      closeAll
    );

  });


// ============================================================
// ESCAPE KEY
// ============================================================

document.addEventListener(
  "keydown",
  event => {

    if (event.key === "Escape") {

      closeAll();

    }

  }
);


// ============================================================
// VIEW ALL RESTAURANTS
// ============================================================

let showingAllRestaurants =
  false;

const viewAllRestaurants =
  $("#viewAllRestaurants");

if (viewAllRestaurants) {

  viewAllRestaurants.addEventListener(
    "click",
    () => {

      showingAllRestaurants =
        !showingAllRestaurants;

      renderRestaurants(
        showingAllRestaurants
      );

      viewAllRestaurants.textContent =
        showingAllRestaurants
          ? "Show fewer ↑"
          : "View all →";

      if (
        showingAllRestaurants
      ) {

        const section =
          document.querySelector(
            ".restaurant-section"
          );

        if (section) {

          section.scrollIntoView({
            behavior: "smooth",
            block: "start"
          });

        }

      }

    }
  );
}


// ============================================================
// COUPON CARD
// ============================================================

const couponCard =
  document.querySelector(
    ".coupon-card"
  );

if (couponCard) {

  couponCard.addEventListener(
    "click",
    async () => {

      try {

        await navigator.clipboard
          .writeText(
            "TASTY100"
          );

        showToast(
          "Coupon TASTY100 copied",
          "success"
        );

      } catch {

        showToast(
          "Coupon: TASTY100",
          "success"
        );

      }

    }
  );
}


// ============================================================
// BACKEND INTEGRATION
// ============================================================

const auth = { user: null, mode: "login" };

// Escape anything that did not come from our own templates before using it in innerHTML.
function esc(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])
  );
}

const money = n => `₹${n}`;

const currentAddress = () => {
  const el = document.querySelector(".location-btn strong");
  return el ? el.textContent.trim() : "";
};


// ---------- cart / favourites sync ----------

let syncTimer = null;

function queueSync() {
  if (!auth.user) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncToServer, 400);
}

const cartPayload = () =>
  state.cart.map(i => ({ id: i.id, qty: i.qty }));

async function syncToServer() {
  if (!auth.user) return;

  try {

    const res = await Api.put("/cart", { items: cartPayload() });

    // The server is the source of truth (it drops unknown items and caps quantities).
    if (JSON.stringify(res.items) !== JSON.stringify(cartPayload())) {
      state.cart = res.items.map(i => ({ id: i.id, qty: i.qty }));
      localStorage.setItem("tastigo-cart", JSON.stringify(state.cart));
      renderCart();
      updateCartCount();
    }

    await Api.put("/favorites", { ids: state.favorites });

    if (state.coupon) await refreshQuote(true);

  } catch (err) {
    if (err.status === 401) {
      handleSessionExpired();
    } else {
      console.warn("Sync failed:", err.message);
    }
  }
}

function handleSessionExpired() {
  setSignedOutUI();
  showToast("Your session expired. Please sign in again.");
}


// ---------- coupon / quote ----------

async function refreshQuote(silent = false) {

  if (!auth.user || !state.coupon || !state.cart.length) {
    state.quote = null;
    renderCart();
    return;
  }

  try {

    state.quote = await Api.post("/orders/quote", {
      items: cartPayload(),
      coupon: state.coupon
    });

  } catch (err) {

    state.quote = null;

    if (!silent) showToast(err.message);

    if (err.status === 400) state.coupon = "";

  }

  renderCart();
}

document.addEventListener("click", async event => {

  if (event.target.id !== "applyCoupon") return;

  const input = $("#couponInput");
  const code = input ? input.value.trim().toUpperCase() : "";

  if (!code) return;

  if (!auth.user) {
    closeAll();
    openAuthModal("login");
    showToast("Sign in to use a coupon");
    return;
  }

  state.coupon = code;
  await refreshQuote();

  if (state.quote) {
    showToast(`${state.quote.couponCode} applied: you save ${money(state.quote.discount)}`, "success");
  }
});


// ---------- auth ----------

function setAuthMode(mode) {

  auth.mode = mode;

  const register = mode === "register";

  $("#nameField").classList.toggle("hidden", !register);
  $("#authTitle").textContent = register ? "Create your account" : "Let's get you signed in";
  $("#authSub").textContent = register
    ? "Takes ten seconds. Your cart and orders will follow you."
    : "Sign in to sync your cart, favourites and orders.";
  $("#authSubmit").textContent = register ? "Create account →" : "Sign in →";
  $("#authSwitchText").textContent = register ? "Already have an account?" : "New to Tastigo?";
  $("#authSwitch").textContent = register ? "Sign in" : "Create an account";
  $("#authPassword").autocomplete = register ? "new-password" : "current-password";

  const err = $("#authError");
  err.textContent = "";
  err.classList.add("hidden");
}

function openAuthModal(mode = "login") {
  setAuthMode(mode);
  openModal("#loginModal");
}

function showAuthError(message) {
  const err = $("#authError");
  err.textContent = message;
  err.classList.remove("hidden");
}

function setSignedInUI(user) {
  const label = $("#loginBtn span");
  if (label) label.textContent = user.name.split(" ")[0];
  const btn = $("#loginBtn");
  if (btn) btn.title = "Click to sign out";

  const loc = document.querySelector(".location-btn strong");
  if (loc && user.address) loc.textContent = user.address;
  const locInput = $("#locationInput");
  if (locInput && user.address) locInput.value = user.address;
}

function setSignedOutUI() {
  auth.user = null;
  const label = $("#loginBtn span");
  if (label) label.textContent = "Sign in";
  const btn = $("#loginBtn");
  if (btn) btn.title = "";

  state.cart = [];
  state.favorites = [];
  state.coupon = "";
  state.quote = null;
  localStorage.removeItem("tastigo-cart");
  localStorage.removeItem("tastigo-favorites");

  renderFoods();
  renderCart();
  updateCartCount();
}

// Bring server state in. On a fresh sign-in we merge the guest cart in (max per item, so it is idempotent).
async function onSignedIn(user, { mergeGuest }) {

  auth.user = user;
  setSignedInUI(user);

  try {

    const [cart, favs] = await Promise.all([Api.get("/cart"), Api.get("/favorites")]);

    const merged = new Map(cart.items.map(i => [i.id, i.qty]));

    if (mergeGuest) {
      for (const g of state.cart) {
        merged.set(g.id, Math.min(20, Math.max(merged.get(g.id) || 0, g.qty)));
      }
    }

    state.cart = [...merged].map(([id, qty]) => ({ id, qty }));

    state.favorites = [...new Set([
      ...favs.ids,
      ...(mergeGuest ? state.favorites : [])
    ])];

  } catch (err) {
    console.warn("Could not load your saved cart:", err.message);
  }

  localStorage.setItem("tastigo-cart", JSON.stringify(state.cart));
  localStorage.setItem("tastigo-favorites", JSON.stringify(state.favorites));

  if (mergeGuest) queueSync();

  renderFoods();
  renderCart();
  updateCartCount();
}

async function signOut() {
  try { await Api.post("/auth/logout"); } catch { /* cookie may already be gone */ }
  setSignedOutUI();
  showToast("You're signed out");
}

const authSwitch = $("#authSwitch");
if (authSwitch) {
  authSwitch.addEventListener("click", () =>
    setAuthMode(auth.mode === "login" ? "register" : "login")
  );
}

const loginForm = $("#loginForm");
if (loginForm) {

  loginForm.addEventListener("submit", async event => {

    event.preventDefault();

    const email = $("#authEmail").value.trim();
    const password = $("#authPassword").value;
    const name = $("#authName").value.trim();

    if (!email || !password) return showAuthError("Enter your email and password.");
    if (auth.mode === "register" && !name) return showAuthError("Tell us your name.");
    if (password.length < 8 && auth.mode === "register") return showAuthError("Password must be at least 8 characters.");

    const submit = $("#authSubmit");
    submit.disabled = true;

    try {

      const body = auth.mode === "register" ? { name, email, password } : { email, password };
      const { user } = await Api.post(`/auth/${auth.mode}`, body);

      loginForm.reset();
      closeAll();

      await onSignedIn(user, { mergeGuest: true });

      showToast(
        auth.mode === "register"
          ? `Welcome to Tastigo, ${user.name.split(" ")[0]}!`
          : `Welcome back, ${user.name.split(" ")[0]}!`,
        "success"
      );

    } catch (err) {
      showAuthError(err.message);
    } finally {
      submit.disabled = false;
    }
  });
}

async function restoreSession() {
  try {
    const { user } = await Api.get("/auth/me");
    await onSignedIn(user, { mergeGuest: false });
  } catch {
    /* not signed in: stay in guest mode */
  }
}


// ---------- checkout ----------

document.addEventListener("click", async event => {

  if (event.target.id !== "checkoutBtn") return;

  if (!state.cart.length) return;

  if (!auth.user) {
    closeAll();
    openAuthModal("login");
    showToast("Sign in to place your order");
    return;
  }

  const address = currentAddress();
  const method = $("#paymentMethod") ? $("#paymentMethod").value : "cod";
  const button = event.target;

  button.disabled = true;
  button.textContent = "Placing order…";

  try {

    const { order } = await Api.post("/orders", {
      items: cartPayload(),
      coupon: state.coupon || undefined,
      address,
      paymentMethod: method
    });

    state.cart = [];
    state.coupon = "";
    state.quote = null;
    saveState();
    renderCart();
    updateCartCount();

    closeAll();
    showOrders([order], order.orderNo);
    openModal("#orderModal");
    showToast("Order placed successfully!", "success");

  } catch (err) {

    if (err.status === 401) {
      handleSessionExpired();
    } else {
      if (err.code && err.code.startsWith("COUPON")) {
        state.coupon = "";
        state.quote = null;
      }
      showToast(err.message);
    }

    renderCart();
  }
});


// ---------- orders & live tracking ----------

const STEP_INFO = {
  confirmed: ["Order confirmed", "Restaurant received your order"],
  preparing: ["Preparing food", "Your meal is being prepared"],
  out_for_delivery: ["Out for delivery", "Rider is heading your way"],
  delivered: ["Delivered", "Enjoy your meal!"]
};

let orderPoll = null;

function trackingHtml(order) {

  if (order.status === "cancelled") {
    return `<p class="muted">This order was cancelled.</p>`;
  }

  return `<div class="tracking">${
    order.steps.map((step, i) => {

      const cls = i < order.stepIndex || (i === order.stepIndex && step === "delivered")
        ? "done"
        : i === order.stepIndex ? "current" : "";

      const icon = cls === "done" ? "✓" : step === "out_for_delivery" ? "🛵" : i + 1;

      return `
        ${i ? '<div class="track-line"></div>' : ""}
        <div class="track-step ${cls}">
          <span>${icon}</span>
          <div><strong>${STEP_INFO[step][0]}</strong><small>${STEP_INFO[step][1]}</small></div>
        </div>`;
    }).join("")
  }</div>`;
}

function orderCardHtml(order, expanded) {

  const when = new Date(order.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

  const items = order.items
    .map(i => `${esc(i.name)} × ${i.qty}`)
    .join(", ");

  return `
    <div class="order-card" data-order="${esc(order.orderNo)}">
      <div class="order-head">
        <strong>#${esc(order.orderNo)}</strong>
        <span class="order-badge ${esc(order.status)}">${esc(order.status.replaceAll("_", " "))}</span>
      </div>
      <small class="muted">${esc(when)} · ${money(order.pricing.total)}${order.paymentStatus === "paid" ? " · paid" : " · pay on delivery"}</small>
      <p class="order-items">${items}</p>
      ${expanded ? trackingHtml(order) : ""}
      ${order.groupKind ? `<small class="group-tag">${order.groupKind === "pool" ? "🏠 Pool order" : "🍕 Table order"}${order.pricing.deliverySaving ? ` · saved ${money(order.pricing.deliverySaving)} on delivery` : ""}</small>` : ""}
      ${order.couponCode ? `<small class="muted">Coupon ${esc(order.couponCode)} saved you ${money(order.pricing.discount)}</small>` : ""}
      ${order.canCancel ? `<button class="cancel-order" data-cancel-order="${esc(order.orderNo)}">Cancel order</button>` : ""}
    </div>`;
}

function showOrders(orders, focusOrderNo) {

  const body = $("#orderModalBody");
  if (!body) return;

  if (!orders.length) {
    body.innerHTML = `
      <div class="modal-icon">📦</div>
      <span class="mini-label">YOUR ORDERS</span>
      <h2>No orders yet</h2>
      <p class="muted">Place your first order and track it here.</p>`;
    return;
  }

  const focus = orders.find(o => o.orderNo === focusOrderNo) || orders[0];

  body.innerHTML = `
    <div class="modal-icon">${focus.status === "delivered" ? "✅" : "📦"}</div>
    <span class="mini-label">ORDER TRACKING</span>
    <h2>${
      focus.status === "delivered" ? "Delivered. Enjoy!"
        : focus.status === "cancelled" ? "Order cancelled"
        : focus.status === "out_for_delivery" ? "Your order is on the way!"
        : "We're on it!"
    }</h2>
    ${orderCardHtml(focus, true)}
    ${
      orders.length > 1
        ? `<h3 class="order-history-title">Earlier orders</h3>` +
          orders.filter(o => o !== focus).map(o => orderCardHtml(o, false)).join("")
        : ""
    }`;

  body.dataset.focus = focus.orderNo;
}

async function openOrdersModal() {

  if (!auth.user) {
    openAuthModal("login");
    showToast("Sign in to see your orders");
    return;
  }

  try {
    const { orders } = await Api.get("/orders");
    showOrders(orders);
    openModal("#orderModal");
    startOrderPolling();
  } catch (err) {
    if (err.status === 401) handleSessionExpired();
    else showToast(err.message);
  }
}

// Status is derived from time on the server, so a light poll keeps the modal live while it is open.
function startOrderPolling() {

  clearInterval(orderPoll);

  orderPoll = setInterval(async () => {

    const modal = $("#orderModal");

    if (!modal || !modal.classList.contains("open")) {
      clearInterval(orderPoll);
      return;
    }

    try {
      const { orders } = await Api.get("/orders");
      showOrders(orders, $("#orderModalBody").dataset.focus);
    } catch { /* keep the last good view */ }

  }, 8000);
}

document.addEventListener("click", async event => {

  const btn = event.target.closest("[data-cancel-order]");
  if (!btn) return;

  btn.disabled = true;

  try {
    await Api.post(`/orders/${encodeURIComponent(btn.dataset.cancelOrder)}/cancel`);
    const { orders } = await Api.get("/orders");
    showOrders(orders, btn.dataset.cancelOrder);
    showToast("Order cancelled");
  } catch (err) {
    btn.disabled = false;
    showToast(err.message);
  }
});

// After placing an order, keep polling so the tracker advances.
const orderModalEl = $("#orderModal");
if (orderModalEl) {
  new MutationObserver(() => {
    if (orderModalEl.classList.contains("open")) startOrderPolling();
  }).observe(orderModalEl, { attributes: true, attributeFilter: ["class"] });
}


// ---------- Just Feed Me ----------

const jfm = { sessionId: null };

function jfmCardHtml(res) {

  const d = res.dish;

  return `
    <div class="jfm-card">
      <img src="${esc(d.img)}" alt="${esc(d.name)}">
      <div class="jfm-card-body">
        <span class="jfm-badge">${res.source === "llm" ? "✨ AI pick" : "★ Smart pick"}</span>
        <h3>${esc(d.name)}</h3>
        <small class="muted">${esc(d.restaurant)} · ⭐ ${d.rating} · ${esc(d.time)} · ${money(d.price)}</small>
        <p class="jfm-reason">${esc(res.reason)}</p>
        <div class="jfm-actions">
          <button class="primary-btn" data-jfm-add="${d.id}">Add to cart</button>
          <button class="jfm-swap" id="jfmSwap" ${res.swapAvailable ? "" : "disabled"}>
            ${res.swapAvailable ? "Swap (1 left)" : "Swap used"}
          </button>
        </div>
      </div>
    </div>`;
}

function renderJfm(res) {
  const box = $("#jfmResult");
  jfm.sessionId = res.sessionId;
  box.innerHTML = jfmCardHtml(res);
  box.classList.remove("hidden");
}

const jfmForm = $("#jfmForm");
if (jfmForm) {

  jfmForm.addEventListener("submit", async event => {

    event.preventDefault();

    const submit = $("#jfmSubmit");
    submit.disabled = true;
    submit.textContent = "Thinking…";

    try {

      const res = await Api.post("/just-feed-me", {
        mood: $("#jfmMood").value.trim(),
        budget: Number($("#jfmBudget").value),
        diet: $("#jfmDiet").value,
        note: $("#jfmNote").value.trim()
      });

      renderJfm(res);

    } catch (err) {
      showToast(err.message);
    } finally {
      submit.disabled = false;
      submit.textContent = "Feed me →";
    }
  });
}

document.addEventListener("click", async event => {

  const add = event.target.closest("[data-jfm-add]");

  if (add) {
    addToCart(Number(add.dataset.jfmAdd));
    return;
  }

  if (event.target.id === "jfmSwap" && jfm.sessionId) {

    const btn = event.target;
    btn.disabled = true;

    try {
      renderJfm(await Api.post(`/just-feed-me/${jfm.sessionId}/swap`));
    } catch (err) {
      showToast(err.message);
      if (err.status !== 409) btn.disabled = false;
    }
  }
});


// ============================================================
// INITIALIZE TASTIGO
// ============================================================

async function boot() {

  try {

    [restaurants, foods] = await Promise.all([
      Api.get("/restaurants"),
      Api.get("/foods")
    ]);

  } catch (err) {

    const grid = $("#foodGrid");

    if (grid) {
      grid.innerHTML = `
        <div class="empty-state">
          <div>⚠️</div>
          <h3>We couldn't load the menu</h3>
          <p>${esc(err.message)}</p>
        </div>`;
    }

    return;
  }

  addDynamicCuisinePills();

  renderFoods();

  renderRestaurants(false);

  renderCart();

  updateCartCount();

  await restoreSession();
}

// social.js waits on this so it can start after the catalogue and session are ready
window.tastigoReady = boot();


// ============================================================
// END OF SCRIPT
// ============================================================
