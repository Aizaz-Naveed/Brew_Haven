/**
 * Brew Haven — Main Frontend Controller
 * Connects to Supabase, renders the coffee menu dynamically, and handles customer orders.
 */

// 1. Initialize Supabase Client from window.SUPABASE_CONFIG (js/supabase-config.js)
const supabaseConfig = window.SUPABASE_CONFIG;

if (!supabaseConfig || !supabaseConfig.url || !supabaseConfig.anonKey) {
    console.error('Supabase configuration is missing. Please verify js/supabase-config.js.');
}

const supabaseClient = window.supabase.createClient(
    supabaseConfig.url,
    supabaseConfig.anonKey
);

// Track the user's selected fulfillment mode from the Hero toggle ('pickup' or 'delivery')
let selectedOrderMode = 'pickup';

// Local cache for instant category filtering
let allMenuItems = [];
let allCategories = [];
let activeCategoryId = 'all';

// Curated specialty coffee fallback images by drink name (Unsplash)
const CURATED_COFFEE_IMAGES = {
    espresso: 'https://images.unsplash.com/photo-1510591509098-f4fdc6d0ff04?auto=format&fit=crop&w=900&q=80',
    cappuccino: 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&w=900&q=80',
    latte: 'https://images.unsplash.com/photo-1561882468-9110e03e0f78?auto=format&fit=crop&w=900&q=80',
    default: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=900&q=80'
};

/**
 * Returns a high-resolution coffee image URL, falling back gracefully
 * if `image_url` is null/empty in the database.
 */
function resolveItemImage(item) {
    if (item.image_url && item.image_url.trim() !== '') {
        return item.image_url.trim();
    }
    const key = (item.name || '').toLowerCase().trim();
    if (key.includes('espresso')) return CURATED_COFFEE_IMAGES.espresso;
    if (key.includes('cappuccino')) return CURATED_COFFEE_IMAGES.cappuccino;
    if (key.includes('latte')) return CURATED_COFFEE_IMAGES.latte;
    return CURATED_COFFEE_IMAGES.default;
}

/**
 * Escapes HTML special characters to prevent XSS when rendering database text.
 */
function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

/**
 * Formats a numeric price value into "Rs. 250" format.
 */
function formatPrice(price) {
    const num = Number(price);
    if (Number.isNaN(num)) return 'Rs. —';
    return `Rs. ${num % 1 === 0 ? num.toFixed(0) : num.toFixed(2)}`;
}

/**
 * Renders the dynamic category filter pills above the menu grid
 */
function renderCategoryFilters() {
    const filterBar = document.getElementById('menu-category-filters');
    if (!filterBar) return;

    const pills = [
        { id: 'all', name: 'All Offerings' },
        ...allCategories.map((c) => ({ id: String(c.id), name: c.name }))
    ];

    filterBar.innerHTML = pills.map((pill) => {
        const isActive = activeCategoryId === pill.id;
        return `
            <button
                type="button"
                class="category-pill ${isActive ? 'active' : ''}"
                data-category-id="${escapeHtml(pill.id)}"
                role="tab"
                aria-selected="${isActive ? 'true' : 'false'}"
            >
                ${escapeHtml(pill.name)}
            </button>
        `;
    }).join('');
}

/**
 * Renders menu cards into `#menu-container` filtered by `activeCategoryId`
 */
function renderMenuGrid() {
    const menuContainer = document.getElementById('menu-container');
    if (!menuContainer) return;

    const filteredItems = activeCategoryId === 'all'
        ? allMenuItems
        : allMenuItems.filter((item) => String(item.category_id || '') === activeCategoryId);

    if (filteredItems.length === 0) {
        const activeCat = allCategories.find((c) => String(c.id) === activeCategoryId);
        menuContainer.innerHTML = `
            <div class="menu-state-box">
                <h3>${activeCat ? `No Items in "${escapeHtml(activeCat.name)}" Yet` : "Our Roasters Are Preparing Today's Menu"}</h3>
                <p>${
                    activeCat
                        ? 'Try selecting another category or view All Offerings.'
                        : 'No menu items were found in the database yet. Check back shortly!'
                }</p>
            </div>
        `;
        return;
    }

    menuContainer.innerHTML = filteredItems.map((item) => {
        const imageUrl = resolveItemImage(item);
        const categoryName = item.categories?.name || 'Signature Pour';
        const isAvailable = item.is_available !== false;
        const formattedPrice = formatPrice(item.price);

        return `
            <article class="menu-card" data-item-id="${escapeHtml(item.id)}">
                <div class="menu-card-media">
                    <img
                        src="${escapeHtml(imageUrl)}"
                        alt="${escapeHtml(item.name)}"
                        class="menu-card-img"
                        loading="lazy"
                    >
                    <span class="menu-card-badge">${escapeHtml(categoryName)}</span>
                </div>
                <div class="menu-card-body">
                    <div class="menu-card-header">
                        <h3>${escapeHtml(item.name)}</h3>
                        <span class="menu-card-price">${escapeHtml(formattedPrice)}</span>
                    </div>
                    <p class="menu-card-desc">
                        ${escapeHtml(item.description || 'Freshly roasted single-origin coffee prepared to order.')}
                    </p>
                    <div class="menu-card-footer">
                        <span class="availability-pill ${isAvailable ? '' : 'unavailable'}">
                            <span class="availability-dot"></span>
                            ${isAvailable ? 'Available Now' : 'Sold Out'}
                        </span>
                        <button
                            type="button"
                            class="btn-order-item"
                            data-id="${escapeHtml(item.id)}"
                            data-name="${escapeHtml(item.name)}"
                            data-price="${escapeHtml(String(item.price))}"
                            ${isAvailable ? '' : 'disabled'}
                        >
                            ${isAvailable ? 'Order Now' : 'Unavailable'}
                        </button>
                    </div>
                </div>
            </article>
        `;
    }).join('');
}

/**
 * Fetches categories and menu items from Supabase and renders both the filter bar and menu cards.
 */
async function fetchMenuItems() {
    const menuContainer = document.getElementById('menu-container');
    if (!menuContainer) return;

    // Show loading skeleton state
    menuContainer.innerHTML = `
        <div class="menu-state-box">
            <div class="spinner"></div>
            <p>Brewing our fresh menu from the roastery...</p>
        </div>
    `;

    try {
        const [categoriesResult, itemsResult] = await Promise.all([
            supabaseClient
                .from('categories')
                .select('*')
                .order('display_order', { ascending: true }),
            supabaseClient
                .from('menu_items')
                .select('*, categories(name)')
                .order('created_at', { ascending: true })
        ]);

        if (categoriesResult.error) {
            console.warn('Could not load categories filter bar:', categoriesResult.error.message);
        } else {
            allCategories = categoriesResult.data || [];
            renderCategoryFilters();
        }

        if (itemsResult.error) {
            throw itemsResult.error;
        }

        allMenuItems = itemsResult.data || [];
        renderMenuGrid();
    } catch (err) {
        console.error('Error fetching menu items from Supabase:', err);
        menuContainer.innerHTML = `
            <div class="menu-state-box">
                <h3>Unable to Load Menu</h3>
                <p>We couldn't reach the roastery database right now (${escapeHtml(err.message || 'Connection error')}).</p>
            </div>
        `;
    }
}

/**
 * Wires up click handling on the dynamic category filter pills
 */
function initCategoryFilterClicks() {
    const filterBar = document.getElementById('menu-category-filters');
    if (!filterBar) return;

    filterBar.addEventListener('click', (event) => {
        const pill = event.target.closest('.category-pill');
        if (!pill) return;

        const selectedId = pill.getAttribute('data-category-id') || 'all';
        activeCategoryId = selectedId;
        renderCategoryFilters();
        renderMenuGrid();
    });
}

/**
 * Synchronizes the Hero section "In-Store Pick Up" / "Express Delivery" buttons
 * with `selectedOrderMode` so the Checkout Modal opens with that default selection.
 */
function initOrderModeToggle() {
    const optionButtons = document.querySelectorAll('.order-options .option-btn');
    optionButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            optionButtons.forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');

            const mode = btn.getAttribute('data-mode');
            if (mode === 'pickup' || mode === 'delivery') {
                selectedOrderMode = mode;
            }
        });
    });
}

/**
 * Updates the Hero toggle buttons to reflect a given mode ('pickup' or 'delivery').
 */
function syncHeroToggleWithMode(mode) {
    selectedOrderMode = mode;
    const optionButtons = document.querySelectorAll('.order-options .option-btn');
    optionButtons.forEach((btn) => {
        const isMatch = btn.getAttribute('data-mode') === mode;
        btn.classList.toggle('active', isMatch);
    });
}

/**
 * Checkout Modal Controller
 */
function initCheckoutModal() {
    const modalOverlay = document.getElementById('checkout-modal');
    const closeBtn = document.getElementById('close-modal-btn');
    const cancelBtn = document.getElementById('cancel-modal-btn');
    const checkoutForm = document.getElementById('checkout-form');
    const menuContainer = document.getElementById('menu-container');

    // Form fields
    const itemIdInput = document.getElementById('order-item-id');
    const unitPriceRawInput = document.getElementById('order-unit-price-raw');
    const itemNameInput = document.getElementById('order-item-name');
    const unitPriceInput = document.getElementById('order-unit-price');
    const quantityInput = document.getElementById('order-quantity');
    const orderTypeSelect = document.getElementById('order-type');
    const deliveryAddressGroup = document.getElementById('delivery-address-group');
    const deliveryAddressInput = document.getElementById('delivery-address');
    const customerNameInput = document.getElementById('customer-name');
    const customerPhoneInput = document.getElementById('customer-phone');

    // Summary & feedback elements
    const modalItemTitle = document.getElementById('modal-item-title');
    const modalUnitPriceDisplay = document.getElementById('modal-unit-price-display');
    const orderSummaryCaption = document.getElementById('order-summary-caption');
    const orderTotalDisplay = document.getElementById('order-total-display');
    const feedbackBanner = document.getElementById('checkout-feedback');
    const submitBtn = document.getElementById('submit-order-btn');

    if (!modalOverlay || !checkoutForm) return;

    /**
     * Toggles the visibility and required state of the Delivery Address textarea
     */
    function updateDeliveryAddressVisibility() {
        const isDelivery = orderTypeSelect.value === 'delivery';
        deliveryAddressGroup.classList.toggle('hidden', !isDelivery);
        deliveryAddressInput.required = isDelivery;
    }

    /**
     * Recalculates and renders the live total amount (Quantity * Unit Price)
     */
    function updateLiveTotal() {
        const rawPrice = parseFloat(unitPriceRawInput.value) || 0;
        const qty = Math.max(1, parseInt(quantityInput.value, 10) || 1);
        const total = rawPrice * qty;

        orderSummaryCaption.textContent = `${qty} × ${formatPrice(rawPrice)}`;
        orderTotalDisplay.textContent = formatPrice(total);
    }

    /**
     * Displays a status message inside the modal
     */
    function showFeedback(message, type = 'error') {
        feedbackBanner.textContent = message;
        feedbackBanner.className = `checkout-feedback ${type}`;
    }

    function clearFeedback() {
        feedbackBanner.textContent = '';
        feedbackBanner.className = 'checkout-feedback hidden';
    }

    /**
     * Opens the checkout modal populated with the clicked menu card's item details
     */
    function openCheckoutModal({ id, name, price }) {
        const numericPrice = parseFloat(price) || 0;
        const formattedPrice = formatPrice(numericPrice);

        // Populate item identifiers & read-only inputs
        itemIdInput.value = id;
        unitPriceRawInput.value = String(numericPrice);
        itemNameInput.value = name;
        unitPriceInput.value = formattedPrice;

        // Populate header banner
        modalItemTitle.textContent = name;
        modalUnitPriceDisplay.textContent = formattedPrice;

        // Reset quantity and apply the active Hero Pick Up / Delivery preference
        quantityInput.value = '1';
        orderTypeSelect.value = selectedOrderMode;
        updateDeliveryAddressVisibility();
        updateLiveTotal();
        clearFeedback();

        // Ensure submit button is active
        submitBtn.disabled = false;
        submitBtn.textContent = 'Confirm & Place Order';

        // Reveal modal
        modalOverlay.classList.add('active');
        modalOverlay.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';

        // Focus customer name input for smooth UX
        setTimeout(() => customerNameInput.focus(), 80);
    }

    /**
     * Closes the checkout modal
     */
    function closeCheckoutModal() {
        modalOverlay.classList.remove('active');
        modalOverlay.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
    }

    // Event Delegation: Open modal when any ".btn-order-item" button in #menu-container is clicked
    if (menuContainer) {
        menuContainer.addEventListener('click', (event) => {
            const orderBtn = event.target.closest('.btn-order-item');
            if (!orderBtn || orderBtn.disabled) return;

            const itemData = {
                id: orderBtn.getAttribute('data-id'),
                name: orderBtn.getAttribute('data-name'),
                price: orderBtn.getAttribute('data-price')
            };
            openCheckoutModal(itemData);
        });
    }

    // Update live total when quantity changes
    quantityInput.addEventListener('input', updateLiveTotal);
    quantityInput.addEventListener('change', () => {
        if (!quantityInput.value || parseInt(quantityInput.value, 10) < 1) {
            quantityInput.value = '1';
        }
        updateLiveTotal();
    });

    // Toggle Delivery Address field when Order Type dropdown changes (and sync Hero buttons)
    orderTypeSelect.addEventListener('change', () => {
        updateDeliveryAddressVisibility();
        syncHeroToggleWithMode(orderTypeSelect.value);
    });

    // Close Modal handlers (Close X button, Cancel button, Backdrop click, Escape key)
    closeBtn.addEventListener('click', closeCheckoutModal);
    cancelBtn.addEventListener('click', closeCheckoutModal);

    modalOverlay.addEventListener('click', (event) => {
        if (event.target === modalOverlay) {
            closeCheckoutModal();
        }
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && modalOverlay.classList.contains('active')) {
            closeCheckoutModal();
        }
    });

    // Handle Order Form Submission to Supabase (`orders` -> `order_items`)
    checkoutForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearFeedback();

        const menuItemId = itemIdInput.value.trim();
        const itemName = itemNameInput.value.trim();
        const unitPrice = parseFloat(unitPriceRawInput.value) || 0;
        const quantity = parseInt(quantityInput.value, 10) || 0;
        const customerName = customerNameInput.value.trim();
        const customerPhone = customerPhoneInput.value.trim();
        const orderType = orderTypeSelect.value;
        const deliveryAddress = orderType === 'delivery' ? deliveryAddressInput.value.trim() : null;

        // Client-side validation
        if (!customerName) {
            showFeedback('Please enter your full name.', 'error');
            customerNameInput.focus();
            return;
        }

        if (!customerPhone) {
            showFeedback('Please enter a contact phone number.', 'error');
            customerPhoneInput.focus();
            return;
        }

        if (quantity < 1) {
            showFeedback('Quantity must be at least 1.', 'error');
            quantityInput.focus();
            return;
        }

        if (orderType === 'delivery' && !deliveryAddress) {
            showFeedback('Please provide your delivery address for Express Delivery.', 'error');
            deliveryAddressInput.focus();
            return;
        }

        const totalAmount = Number((quantity * unitPrice).toFixed(2));

        // Lock button during network submission
        submitBtn.disabled = true;
        submitBtn.textContent = 'Sending Order to Barista...';

        try {
            // Step 1: Insert row into `orders` table and return the newly created order via .select().single()
            const { data: createdOrder, error: orderError } = await supabaseClient
                .from('orders')
                .insert([
                    {
                        customer_name: customerName,
                        customer_phone: customerPhone,
                        order_type: orderType,
                        delivery_address: deliveryAddress,
                        status: 'pending',
                        total_amount: totalAmount
                    }
                ])
                .select()
                .single();

            if (orderError) {
                console.error('Supabase orders INSERT error details:', {
                    message: orderError.message,
                    code: orderError.code,
                    details: orderError.details,
                    hint: orderError.hint,
                    fullError: orderError
                });
                throw orderError;
            }

            const newOrderId = createdOrder.id;

            // Step 2: Insert row into `order_items` table linked via `order_id`
            const { error: itemError } = await supabaseClient
                .from('order_items')
                .insert([
                    {
                        order_id: newOrderId,
                        menu_item_id: menuItemId || null,
                        item_name: itemName,
                        quantity: quantity,
                        unit_price: unitPrice
                    }
                ]);

            if (itemError) {
                console.error('Supabase order_items INSERT error details:', {
                    message: itemError.message,
                    code: itemError.code,
                    details: itemError.details,
                    hint: itemError.hint,
                    fullError: itemError
                });
                throw itemError;
            }

            // Show confirmation banner inside the modal before closing
            const fulfillmentText = orderType === 'delivery'
                ? 'for Express Delivery'
                : 'for In-Store Pick Up';

            showFeedback(
                `Order confirmed! Thank you, ${customerName}. Your ${quantity}× ${itemName} (${formatPrice(totalAmount)}) is now being prepared ${fulfillmentText}.`,
                'success'
            );

            submitBtn.textContent = 'Order Placed ✓';

            // Reset customer fields & close the modal after a brief pause
            setTimeout(() => {
                checkoutForm.reset();
                closeCheckoutModal();
            }, 2200);
        } catch (err) {
            console.error('Failed to place order in Supabase:', err);
            showFeedback(
                `Could not place your order: ${err.message || 'Please check your connection and try again.'}`,
                'error'
            );
            submitBtn.disabled = false;
            submitBtn.textContent = 'Confirm & Place Order';
        }
    });
}

/**
 * Contact Us Form Controller — inserts customer inquiries into Supabase `contact_messages`
 */
function initContactForm() {
    const contactForm = document.getElementById('contact-form');
    const nameInput = document.getElementById('contact-name');
    const emailInput = document.getElementById('contact-email');
    const messageInput = document.getElementById('contact-message');
    const feedbackEl = document.getElementById('contact-feedback');
    const submitBtn = document.getElementById('contact-submit-btn');

    if (!contactForm) return;

    function showContactFeedback(msg, type = 'error') {
        feedbackEl.textContent = msg;
        feedbackEl.className = `checkout-feedback ${type}`;
    }

    function clearContactFeedback() {
        feedbackEl.textContent = '';
        feedbackEl.className = 'checkout-feedback hidden';
    }

    contactForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearContactFeedback();

        const name = nameInput.value.trim();
        const email = emailInput.value.trim();
        const message = messageInput.value.trim();

        if (!name) {
            showContactFeedback('Please enter your name.');
            nameInput.focus();
            return;
        }

        if (!email || !email.includes('@')) {
            showContactFeedback('Please enter a valid email address.');
            emailInput.focus();
            return;
        }

        if (!message) {
            showContactFeedback('Please enter your message before sending.');
            messageInput.focus();
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Sending Message...';

        try {
            const { error } = await supabaseClient
                .from('contact_messages')
                .insert([{ name, email, message, is_read: false }]);

            if (error) {
                console.error('Supabase contact_messages INSERT error:', error);
                throw error;
            }

            showContactFeedback(
                `Thank you, ${name}! Your message has been sent to our roastery team.`,
                'success'
            );
            contactForm.reset();
        } catch (err) {
            console.error('Failed to send contact message:', err);
            showContactFeedback(
                `Could not send message: ${err.message || 'Please try again later.'}`,
                'error'
            );
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Send Message to Roastery';
        }
    });
}

// Initialize on DOMContentLoaded
document.addEventListener('DOMContentLoaded', () => {
    initOrderModeToggle();
    initCategoryFilterClicks();
    initCheckoutModal();
    initContactForm();
    fetchMenuItems();
});
