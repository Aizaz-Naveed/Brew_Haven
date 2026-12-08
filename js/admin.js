/**
 * Brew Haven — Admin Authentication & Full Roastery Command Center Controller
 * Handles Supabase Auth, Orders CRUD + CSV Export + Receipt Printing,
 * Menu Products CRUD + Availability Toggle, Categories Management,
 * Sales Analytics, and Customer Messages Inbox.
 */

// 1. Initialize Supabase Client (Use `supabaseClient` to avoid colliding with CDN's global `var supabase`)
const supabaseConfig = window.SUPABASE_CONFIG;

if (!supabaseConfig || !supabaseConfig.url || !supabaseConfig.anonKey) {
    console.error('Supabase configuration is missing. Please verify js/supabase-config.js.');
}

const supabaseClient = window.supabase.createClient(
    supabaseConfig.url,
    supabaseConfig.anonKey
);

// Detect current page context
const isDashboardPage = Boolean(document.getElementById('orders-container'));
const isLoginPage = Boolean(document.getElementById('admin-login-form'));

// Curated Unsplash fallback imagery for products without an explicit image_url
const FALLBACK_COFFEE_IMAGES = {
    espresso: 'https://images.unsplash.com/photo-1510591509098-f4fdc6d0ff04?auto=format&fit=crop&w=900&q=80',
    cappuccino: 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&w=900&q=80',
    latte: 'https://images.unsplash.com/photo-1561882468-9110e03e0f78?auto=format&fit=crop&w=900&q=80',
    mocha: 'https://images.unsplash.com/photo-1578314675249-a6910f80cc4e?auto=format&fit=crop&w=900&q=80',
    default: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=900&q=80'
};

// Local caches for instant client-side filtering & analytics
let cachedOrders = [];
let cachedProducts = [];
let cachedCategories = [];
let cachedMessages = [];

// ============================================================
// 2. SECURITY & SESSION CHECK (Runs immediately)
// ============================================================
async function enforceAuthGuard() {
    try {
        const { data, error } = await supabaseClient.auth.getSession();
        const session = data?.session || null;

        if (error) {
            console.error('Auth session check error:', error);
        }

        if (isDashboardPage) {
            if (!session) {
                console.warn('No active admin session found. Redirecting to admin.html...');
                window.location.href = 'admin.html';
                return null;
            }

            const emailBadge = document.getElementById('admin-user-email');
            if (emailBadge && session.user?.email) {
                emailBadge.textContent = session.user.email;
            }
            return session;
        }

        if (isLoginPage && session) {
            console.log('Existing session detected, redirecting to admin-dashboard.html...');
            window.location.href = 'admin-dashboard.html';
            return session;
        }

        return session;
    } catch (err) {
        console.error('Unexpected error checking auth session:', err);
        if (isDashboardPage) {
            window.location.href = 'admin.html';
        }
        return null;
    }
}

const sessionPromise = enforceAuthGuard();

// ============================================================
// 3. HELPER UTILITIES
// ============================================================
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    const div = document.createElement('div');
    div.textContent = String(str);
    return div.innerHTML;
}

function formatPrice(price) {
    const num = Number(price);
    if (Number.isNaN(num)) return 'Rs. 0';
    return `Rs. ${num % 1 === 0 ? num.toFixed(0) : num.toFixed(2)}`;
}

function formatOrderTimestamp(isoString) {
    if (!isoString) return 'Just now';
    try {
        const date = new Date(isoString);
        return date.toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
        });
    } catch {
        return isoString;
    }
}

function resolveProductImage(item) {
    if (item && item.image_url && item.image_url.trim() !== '') {
        return item.image_url.trim();
    }
    const key = ((item && item.name) || '').toLowerCase().trim();
    if (key.includes('espresso')) return FALLBACK_COFFEE_IMAGES.espresso;
    if (key.includes('cappuccino')) return FALLBACK_COFFEE_IMAGES.cappuccino;
    if (key.includes('latte')) return FALLBACK_COFFEE_IMAGES.latte;
    if (key.includes('mocha')) return FALLBACK_COFFEE_IMAGES.mocha;
    return FALLBACK_COFFEE_IMAGES.default;
}

function slugify(text) {
    return String(text || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '');
}

let toastTimer = null;

function showToast(message, type = 'success') {
    const toast = document.getElementById('admin-toast');
    if (!toast) {
        alert(message);
        return;
    }

    toast.textContent = message;
    toast.className = `admin-toast visible ${type}`;

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.remove('visible');
    }, 3400);
}

// ============================================================
// 4. ADMIN LOGIN PAGE LOGIC (admin.html)
// ============================================================
function initLoginPage() {
    const loginForm = document.getElementById('admin-login-form');
    const emailInput = document.getElementById('login-email');
    const passwordInput = document.getElementById('login-password');
    const errorBanner = document.getElementById('admin-login-error');
    const loginBtn = document.getElementById('admin-login-btn');

    if (!loginForm) return;

    function showLoginError(message) {
        errorBanner.textContent = message;
        errorBanner.classList.remove('hidden');
    }

    function clearLoginError() {
        errorBanner.textContent = '';
        errorBanner.classList.add('hidden');
    }

    loginForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearLoginError();

        const email = emailInput.value.trim();
        const password = passwordInput.value;

        if (!email || !password) {
            showLoginError('Please enter both your admin email and password.');
            return;
        }

        loginBtn.disabled = true;
        loginBtn.textContent = 'Signing In...';

        try {
            const { data, error } = await supabaseClient.auth.signInWithPassword({
                email,
                password
            });

            if (error) {
                console.error('Supabase Auth signInWithPassword error:', error);
                showLoginError(`Login failed: ${error.message}`);
                loginBtn.disabled = false;
                loginBtn.textContent = 'Sign In';
                return;
            }

            if (!data || !data.session) {
                showLoginError('Login did not return an active session. Please verify your account in Supabase Auth.');
                loginBtn.disabled = false;
                loginBtn.textContent = 'Sign In';
                return;
            }

            console.log('Login successful, redirecting...');
            loginBtn.textContent = 'Authenticated ✓ Redirecting...';
            window.location.href = 'admin-dashboard.html';
        } catch (err) {
            console.error('Unexpected admin sign-in error:', err);
            showLoginError(err.message || 'Invalid login credentials. Please try again.');
            loginBtn.disabled = false;
            loginBtn.textContent = 'Sign In';
        }
    });
}

// ============================================================
// 5. DASHBOARD METRICS & TAB NAVIGATION
// ============================================================
function updateDashboardMetrics() {
    const totalEl = document.getElementById('kpi-total-orders');
    const activeEl = document.getElementById('kpi-active-orders');
    const completedEl = document.getElementById('kpi-completed-orders');
    const revenueEl = document.getElementById('kpi-total-revenue');
    const avgOrderEl = document.getElementById('kpi-avg-order');
    const menuCountEl = document.getElementById('kpi-menu-count');

    const badgeOrders = document.getElementById('tab-badge-orders');
    const badgeProducts = document.getElementById('tab-badge-products');
    const badgeCategories = document.getElementById('tab-badge-categories');
    const badgeMessages = document.getElementById('tab-badge-messages');

    const totalCount = cachedOrders.length;
    const activeCount = cachedOrders.filter((o) =>
        ['pending', 'preparing', 'ready'].includes((o.status || '').toLowerCase())
    ).length;
    const completedCount = cachedOrders.filter(
        (o) => (o.status || '').toLowerCase() === 'completed'
    ).length;
    const nonCancelledOrders = cachedOrders.filter(
        (o) => (o.status || '').toLowerCase() !== 'cancelled'
    );
    const totalRevenue = nonCancelledOrders.reduce(
        (sum, o) => sum + (Number(o.total_amount) || 0),
        0
    );
    const avgOrderValue = nonCancelledOrders.length > 0
        ? totalRevenue / nonCancelledOrders.length
        : 0;
    const activeProductsCount = cachedProducts.filter((p) => p.is_available !== false).length;
    const unreadMessagesCount = cachedMessages.filter((m) => !m.is_read).length;

    if (totalEl) totalEl.textContent = String(totalCount);
    if (activeEl) activeEl.textContent = String(activeCount);
    if (completedEl) completedEl.textContent = String(completedCount);
    if (revenueEl) revenueEl.textContent = formatPrice(totalRevenue);
    if (avgOrderEl) avgOrderEl.textContent = formatPrice(avgOrderValue);
    if (menuCountEl) menuCountEl.textContent = `${activeProductsCount} / ${cachedProducts.length}`;

    if (badgeOrders) badgeOrders.textContent = String(activeCount);
    if (badgeProducts) badgeProducts.textContent = String(cachedProducts.length);
    if (badgeCategories) badgeCategories.textContent = String(cachedCategories.length);
    if (badgeMessages) badgeMessages.textContent = String(unreadMessagesCount);
}

function switchAdminTab(tabName) {
    const tabButtons = document.querySelectorAll('.admin-tab-btn');
    const tabPanels = document.querySelectorAll('.admin-tab-panel');

    tabButtons.forEach((btn) => {
        const isActive = btn.getAttribute('data-tab') === tabName;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
    });

    tabPanels.forEach((panel) => {
        const isMatch = panel.id === `tab-panel-${tabName}`;
        panel.classList.toggle('hidden', !isMatch);
        panel.classList.toggle('active', isMatch);
    });

    if (tabName === 'analytics') {
        renderAnalyticsView();
    }
}

function initTabsNavigation() {
    const tabButtons = document.querySelectorAll('.admin-tab-btn');
    tabButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            const tab = btn.getAttribute('data-tab');
            if (tab) switchAdminTab(tab);
        });
    });
}

// ============================================================
// 6. ORDERS MANAGEMENT (Search, Filter, Update, Delete, Print, CSV)
// ============================================================
function getFilteredOrders() {
    const searchInput = document.getElementById('order-search-input');
    const statusFilter = document.getElementById('status-filter');
    const typeFilter = document.getElementById('type-filter');

    const query = (searchInput ? searchInput.value : '').toLowerCase().trim();
    const activeStatus = statusFilter ? statusFilter.value : 'all';
    const activeType = typeFilter ? typeFilter.value : 'all';

    return cachedOrders.filter((order) => {
        const statusMatch = activeStatus === 'all' || (order.status || 'pending').toLowerCase() === activeStatus;
        const typeMatch = activeType === 'all' || (order.order_type || 'pickup').toLowerCase() === activeType;

        if (!query) return statusMatch && typeMatch;

        const shortId = String(order.id || '').slice(0, 8).toLowerCase();
        const name = (order.customer_name || '').toLowerCase();
        const phone = (order.customer_phone || '').toLowerCase();
        const address = (order.delivery_address || '').toLowerCase();
        const itemsMatch = Array.isArray(order.order_items)
            && order.order_items.some((i) => (i.item_name || '').toLowerCase().includes(query));

        const searchMatch = shortId.includes(query)
            || name.includes(query)
            || phone.includes(query)
            || address.includes(query)
            || itemsMatch;

        return statusMatch && typeMatch && searchMatch;
    });
}

function renderOrdersTable() {
    const container = document.getElementById('orders-container');
    if (!container) return;

    const filteredOrders = getFilteredOrders();

    if (filteredOrders.length === 0) {
        container.innerHTML = `
            <div class="menu-state-box">
                <h3>No Matching Orders Found</h3>
                <p>${
                    cachedOrders.length === 0
                        ? 'No customer orders have been placed yet. Place an order on the storefront to see it appear here!'
                        : 'Try clearing your search query or adjusting the status/type filters.'
                }</p>
            </div>
        `;
        return;
    }

    const statuses = [
        { value: 'pending', label: 'Pending' },
        { value: 'preparing', label: 'Preparing' },
        { value: 'ready', label: 'Ready' },
        { value: 'completed', label: 'Completed' },
        { value: 'cancelled', label: 'Cancelled' }
    ];

    const rowsHtml = filteredOrders.map((order) => {
        const currentStatus = (order.status || 'pending').toLowerCase();
        const isDelivery = (order.order_type || '').toLowerCase() === 'delivery';
        const shortId = String(order.id || '').slice(0, 8).toUpperCase();
        const items = Array.isArray(order.order_items) ? order.order_items : [];

        const itemsListHtml = items.length > 0
            ? items.map((item) => `
                <div class="order-item-line">
                    <span class="order-item-qty">${escapeHtml(item.quantity)}&times;</span>
                    <span class="order-item-name">${escapeHtml(item.item_name)}</span>
                    <span class="order-item-price">(${escapeHtml(formatPrice(item.unit_price))})</span>
                </div>
            `).join('')
            : '<span class="text-muted">No line items recorded</span>';

        const statusOptionsHtml = statuses.map((s) => `
            <option value="${s.value}" ${currentStatus === s.value ? 'selected' : ''}>
                ${s.label}
            </option>
        `).join('');

        return `
            <tr data-order-row="${escapeHtml(order.id)}">
                <td class="col-order-meta">
                    <span class="order-id-chip">#${escapeHtml(shortId)}</span>
                    <span class="order-timestamp">${escapeHtml(formatOrderTimestamp(order.created_at))}</span>
                </td>
                <td class="col-customer">
                    <strong class="customer-name">${escapeHtml(order.customer_name)}</strong>
                    <span class="customer-phone">📞 ${escapeHtml(order.customer_phone)}</span>
                    ${
                        isDelivery && order.delivery_address
                            ? `<span class="delivery-address-note">📍 ${escapeHtml(order.delivery_address)}</span>`
                            : ''
                    }
                </td>
                <td class="col-items">
                    ${itemsListHtml}
                </td>
                <td class="col-type">
                    <span class="type-badge ${isDelivery ? 'type-delivery' : 'type-pickup'}">
                        ${isDelivery ? '🚚 Delivery' : '☕ Pick Up'}
                    </span>
                </td>
                <td class="col-total">
                    <strong class="order-total-value">${escapeHtml(formatPrice(order.total_amount))}</strong>
                </td>
                <td class="col-status">
                    <span class="status-badge status-${escapeHtml(currentStatus)}" id="badge-${escapeHtml(order.id)}">
                        ${escapeHtml(currentStatus)}
                    </span>
                </td>
                <td class="col-action">
                    <div class="order-action-group">
                        <select
                            class="order-status-select"
                            data-order-id="${escapeHtml(order.id)}"
                            aria-label="Update status for order ${escapeHtml(shortId)}"
                        >
                            ${statusOptionsHtml}
                        </select>
                        <button
                            type="button"
                            class="btn-icon-neutral btn-print-order"
                            data-print-order-id="${escapeHtml(order.id)}"
                            title="Print Barista Ticket #${escapeHtml(shortId)}"
                            aria-label="Print Order Ticket ${escapeHtml(shortId)}"
                        >
                            🖨️
                        </button>
                        <button
                            type="button"
                            class="btn-delete-order"
                            data-delete-order-id="${escapeHtml(order.id)}"
                            title="Delete Order #${escapeHtml(shortId)}"
                            aria-label="Delete Order ${escapeHtml(shortId)}"
                        >
                            🗑️
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    container.innerHTML = `
        <div class="table-responsive">
            <table class="orders-table">
                <thead>
                    <tr>
                        <th>Order</th>
                        <th>Customer &amp; Details</th>
                        <th>Ordered Items</th>
                        <th>Type</th>
                        <th>Total</th>
                        <th>Status</th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>
        </div>
    `;
}

async function fetchOrders() {
    const container = document.getElementById('orders-container');
    if (!container) return;

    try {
        const { data: orders, error } = await supabaseClient
            .from('orders')
            .select('*, order_items(*)')
            .order('created_at', { ascending: false });

        if (error) {
            console.error('Supabase fetchOrders error:', error);
            throw error;
        }

        cachedOrders = orders || [];
        updateDashboardMetrics();
        renderOrdersTable();
        renderAnalyticsView();
    } catch (err) {
        console.error('Error fetching orders:', err);
        container.innerHTML = `
            <div class="menu-state-box">
                <h3>Unable to Load Orders</h3>
                <p>Error querying Supabase: ${escapeHtml(err.message || 'Check authentication or database permissions.')}</p>
            </div>
        `;
    }
}

async function updateOrderStatus(orderId, newStatus, selectElement) {
    if (!orderId || !newStatus) return;

    if (selectElement) selectElement.disabled = true;

    try {
        const { error } = await supabaseClient
            .from('orders')
            .update({ status: newStatus })
            .eq('id', orderId);

        if (error) throw error;

        const targetOrder = cachedOrders.find((o) => String(o.id) === String(orderId));
        if (targetOrder) targetOrder.status = newStatus;

        const badgeEl = document.getElementById(`badge-${orderId}`);
        if (badgeEl) {
            badgeEl.textContent = newStatus;
            badgeEl.className = `status-badge status-${newStatus}`;
        }

        updateDashboardMetrics();
        renderAnalyticsView();
        showToast(`Order #${String(orderId).slice(0, 8).toUpperCase()} status updated to "${newStatus.toUpperCase()}".`, 'success');
    } catch (err) {
        console.error('Failed to update order status:', err);
        showToast(`Failed to update status: ${err.message || 'Database error'}`, 'error');
        renderOrdersTable();
    } finally {
        if (selectElement) selectElement.disabled = false;
    }
}

async function deleteOrder(orderId, deleteBtnElement) {
    if (!orderId) return;

    const confirmed = window.confirm(
        'Are you sure you want to delete this order? This action cannot be undone.'
    );
    if (!confirmed) return;

    if (deleteBtnElement) deleteBtnElement.disabled = true;

    try {
        const { error } = await supabaseClient
            .from('orders')
            .delete()
            .eq('id', orderId);

        if (error) throw error;

        showToast('Order deleted successfully', 'success');
        await fetchOrders();
    } catch (err) {
        console.error('Failed to delete order:', err);
        showToast(`Failed to delete order: ${err.message || 'Database error'}`, 'error');
        if (deleteBtnElement) deleteBtnElement.disabled = false;
    }
}

/**
 * Generates and opens a clean Barista / Kitchen Receipt Ticket for printing
 */
function printOrderReceipt(orderId) {
    const order = cachedOrders.find((o) => String(o.id) === String(orderId));
    if (!order) return;

    const shortId = String(order.id).slice(0, 8).toUpperCase();
    const items = Array.isArray(order.order_items) ? order.order_items : [];
    const itemsRows = items.map((i) => `
        <tr>
            <td>${escapeHtml(i.quantity)}x ${escapeHtml(i.item_name)}</td>
            <td style="text-align:right;">${escapeHtml(formatPrice(Number(i.quantity) * Number(i.unit_price)))}</td>
        </tr>
    `).join('');

    const receiptWindow = window.open('', '_blank', 'width=420,height=640');
    if (!receiptWindow) {
        showToast('Pop-up blocked! Allow pop-ups to print kitchen receipts.', 'error');
        return;
    }

    receiptWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Brew Haven Ticket #${escapeHtml(shortId)}</title>
            <style>
                body { font-family: 'Courier New', monospace; padding: 24px; color: #1a1a1a; max-width: 340px; margin: 0 auto; }
                h2 { text-align: center; margin: 0 0 4px; font-size: 20px; }
                .sub { text-align: center; font-size: 12px; color: #555; margin-bottom: 16px; }
                .divider { border-top: 1px dashed #333; margin: 12px 0; }
                .meta { font-size: 13px; line-height: 1.6; }
                table { width: 100%; font-size: 13px; border-collapse: collapse; margin: 8px 0; }
                td { padding: 4px 0; }
                .total-row { font-weight: bold; font-size: 16px; }
                .footer { text-align: center; font-size: 11px; margin-top: 18px; color: #666; }
            </style>
        </head>
        <body>
            <h2>☕ BREW HAVEN</h2>
            <div class="sub">Artisanal Roastery &amp; Barista Ticket</div>
            <div class="divider"></div>
            <div class="meta">
                <strong>Order:</strong> #${escapeHtml(shortId)}<br>
                <strong>Date:</strong> ${escapeHtml(formatOrderTimestamp(order.created_at))}<br>
                <strong>Customer:</strong> ${escapeHtml(order.customer_name)}<br>
                <strong>Phone:</strong> ${escapeHtml(order.customer_phone)}<br>
                <strong>Mode:</strong> ${escapeHtml((order.order_type || 'pickup').toUpperCase())}<br>
                ${order.delivery_address ? `<strong>Address:</strong> ${escapeHtml(order.delivery_address)}<br>` : ''}
                <strong>Status:</strong> ${escapeHtml((order.status || 'pending').toUpperCase())}
            </div>
            <div class="divider"></div>
            <table>
                <tbody>
                    ${itemsRows || '<tr><td colspan="2">No line items</td></tr>'}
                </tbody>
            </table>
            <div class="divider"></div>
            <table>
                <tr class="total-row">
                    <td>TOTAL</td>
                    <td style="text-align:right;">${escapeHtml(formatPrice(order.total_amount))}</td>
                </tr>
            </table>
            <div class="footer">Thank you for choosing Brew Haven!</div>
            <script>window.onload = function() { window.print(); };</script>
        </body>
        </html>
    `);
    receiptWindow.document.close();
}

/**
 * Exports currently filtered orders to a downloadable CSV spreadsheet
 */
function exportOrdersToCSV() {
    const orders = getFilteredOrders();
    if (orders.length === 0) {
        showToast('No orders available to export.', 'error');
        return;
    }

    const csvEscape = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

    const headers = [
        'Order ID',
        'Created At',
        'Customer Name',
        'Phone',
        'Order Type',
        'Delivery Address',
        'Items',
        'Total Amount (PKR)',
        'Status'
    ];

    const rows = orders.map((o) => {
        const itemsStr = (o.order_items || [])
            .map((i) => `${i.quantity}x ${i.item_name} (Rs.${i.unit_price})`)
            .join('; ');

        return [
            o.id,
            o.created_at,
            o.customer_name,
            o.customer_phone,
            o.order_type,
            o.delivery_address || '',
            itemsStr,
            o.total_amount,
            o.status
        ].map(csvEscape).join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `brew-haven-orders-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast(`Exported ${orders.length} order(s) to CSV.`, 'success');
}

// ============================================================
// 7. MENU PRODUCTS MANAGEMENT (Add, Edit, Toggle Stock, Delete)
// ============================================================
function populateCategorySelects() {
    const filterSelect = document.getElementById('product-category-filter');
    const modalSelect = document.getElementById('product-category');

    const sorted = [...cachedCategories].sort((a, b) => (a.display_order || 0) - (b.display_order || 0));

    if (filterSelect) {
        const prevVal = filterSelect.value || 'all';
        filterSelect.innerHTML = `<option value="all">All Categories</option>` + sorted.map((c) => `
            <option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>
        `).join('');
        filterSelect.value = prevVal;
    }

    if (modalSelect) {
        const prevVal = modalSelect.value || '';
        modalSelect.innerHTML = `<option value="">Uncategorized</option>` + sorted.map((c) => `
            <option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>
        `).join('');
        modalSelect.value = prevVal;
    }
}

function getFilteredProducts() {
    const searchInput = document.getElementById('product-search-input');
    const categoryFilter = document.getElementById('product-category-filter');
    const availabilityFilter = document.getElementById('product-availability-filter');

    const query = (searchInput ? searchInput.value : '').toLowerCase().trim();
    const catId = categoryFilter ? categoryFilter.value : 'all';
    const avail = availabilityFilter ? availabilityFilter.value : 'all';

    return cachedProducts.filter((item) => {
        const catMatch = catId === 'all' || String(item.category_id || '') === catId;
        const isAvailable = item.is_available !== false;
        const availMatch = avail === 'all'
            || (avail === 'available' && isAvailable)
            || (avail === 'unavailable' && !isAvailable);

        if (!query) return catMatch && availMatch;

        const name = (item.name || '').toLowerCase();
        const desc = (item.description || '').toLowerCase();
        const catName = (item.categories?.name || '').toLowerCase();

        return catMatch && availMatch && (name.includes(query) || desc.includes(query) || catName.includes(query));
    });
}

function renderProductsTable() {
    const container = document.getElementById('products-container');
    if (!container) return;

    const products = getFilteredProducts();

    if (products.length === 0) {
        container.innerHTML = `
            <div class="menu-state-box">
                <h3>No Menu Products Found</h3>
                <p>${
                    cachedProducts.length === 0
                        ? 'Your menu is currently empty. Click "+ Add New Product" to create your first coffee item.'
                        : 'No menu products match your current search or filters.'
                }</p>
            </div>
        `;
        return;
    }

    const rowsHtml = products.map((item) => {
        const imgSrc = resolveProductImage(item);
        const categoryName = item.categories?.name || 'Uncategorized';
        const isAvailable = item.is_available !== false;

        return `
            <tr data-product-row="${escapeHtml(item.id)}">
                <td class="col-product-info">
                    <div class="product-row-identity">
                        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.name)}" class="admin-product-thumb" loading="lazy">
                        <div>
                            <strong class="product-row-name">${escapeHtml(item.name)}</strong>
                            <span class="product-row-desc">${escapeHtml(item.description || 'No description provided')}</span>
                        </div>
                    </div>
                </td>
                <td>
                    <span class="category-chip">${escapeHtml(categoryName)}</span>
                </td>
                <td>
                    <strong class="order-total-value">${escapeHtml(formatPrice(item.price))}</strong>
                </td>
                <td>
                    <button
                        type="button"
                        class="btn-stock-toggle ${isAvailable ? 'in-stock' : 'sold-out'}"
                        data-toggle-product-id="${escapeHtml(item.id)}"
                        data-current-available="${isAvailable ? 'true' : 'false'}"
                        title="Click to toggle availability"
                    >
                        <span class="stock-dot"></span>
                        ${isAvailable ? 'Available' : 'Sold Out'}
                    </button>
                </td>
                <td class="col-action">
                    <div class="order-action-group">
                        <button
                            type="button"
                            class="btn-edit-product"
                            data-edit-product-id="${escapeHtml(item.id)}"
                            title="Edit ${escapeHtml(item.name)}"
                        >
                            ✏️ Edit
                        </button>
                        <button
                            type="button"
                            class="btn-delete-order btn-delete-product"
                            data-delete-product-id="${escapeHtml(item.id)}"
                            data-delete-product-name="${escapeHtml(item.name)}"
                            title="Delete ${escapeHtml(item.name)}"
                            aria-label="Delete ${escapeHtml(item.name)}"
                        >
                            🗑️
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    container.innerHTML = `
        <div class="table-responsive">
            <table class="orders-table products-table">
                <thead>
                    <tr>
                        <th>Product</th>
                        <th>Category</th>
                        <th>Price</th>
                        <th>Availability</th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>
        </div>
    `;
}

async function fetchProducts() {
    const container = document.getElementById('products-container');
    if (!container) return;

    try {
        const { data: items, error } = await supabaseClient
            .from('menu_items')
            .select('*, categories(name)')
            .order('created_at', { ascending: false });

        if (error) throw error;

        cachedProducts = items || [];
        updateDashboardMetrics();
        renderProductsTable();
        renderCategoriesTable();
    } catch (err) {
        console.error('Error fetching menu products:', err);
        container.innerHTML = `
            <div class="menu-state-box">
                <h3>Unable to Load Menu Products</h3>
                <p>Supabase error: ${escapeHtml(err.message || 'Check permissions.')}</p>
            </div>
        `;
    }
}

async function toggleProductAvailability(productId, currentAvailable, btnEl) {
    if (!productId) return;
    const nextAvailable = !currentAvailable;

    if (btnEl) btnEl.disabled = true;

    try {
        const { error } = await supabaseClient
            .from('menu_items')
            .update({ is_available: nextAvailable, updated_at: new Date().toISOString() })
            .eq('id', productId);

        if (error) throw error;

        const target = cachedProducts.find((p) => String(p.id) === String(productId));
        if (target) target.is_available = nextAvailable;

        updateDashboardMetrics();
        renderProductsTable();
        showToast(
            `${target ? target.name : 'Product'} marked as ${nextAvailable ? 'Available Now' : 'Sold Out'}.`,
            'success'
        );
    } catch (err) {
        console.error('Failed to toggle availability:', err);
        showToast(`Failed to update availability: ${err.message}`, 'error');
        if (btnEl) btnEl.disabled = false;
    }
}

async function deleteProduct(productId, productName, btnEl) {
    if (!productId) return;

    const label = productName ? `"${productName}"` : 'this product';
    const confirmed = window.confirm(
        `Are you sure you want to permanently delete ${label} from the menu? This action cannot be undone.`
    );
    if (!confirmed) return;

    if (btnEl) btnEl.disabled = true;

    try {
        const { error } = await supabaseClient
            .from('menu_items')
            .delete()
            .eq('id', productId);

        if (error) throw error;

        showToast(`Product ${label} deleted successfully.`, 'success');
        await fetchProducts();
    } catch (err) {
        console.error('Failed to delete product:', err);
        showToast(`Failed to delete product: ${err.message || 'Database error'}`, 'error');
        if (btnEl) btnEl.disabled = false;
    }
}

/**
 * Product Add / Edit Modal Controller
 */
function initProductModal() {
    const modalOverlay = document.getElementById('product-modal');
    const closeBtn = document.getElementById('close-product-modal-btn');
    const cancelBtn = document.getElementById('cancel-product-modal-btn');
    const form = document.getElementById('product-form');

    const modalTitle = document.getElementById('product-modal-title');
    const editIdInput = document.getElementById('product-edit-id');
    const nameInput = document.getElementById('product-name');
    const priceInput = document.getElementById('product-price');
    const categorySelect = document.getElementById('product-category');
    const availableSelect = document.getElementById('product-available');
    const descInput = document.getElementById('product-description');
    const imageUrlInput = document.getElementById('product-image-url');
    const feedbackEl = document.getElementById('product-form-feedback');
    const saveBtn = document.getElementById('save-product-btn');

    const previewImg = document.getElementById('product-image-preview');
    const previewName = document.getElementById('preview-product-name');
    const previewPrice = document.getElementById('preview-product-price');

    if (!modalOverlay || !form) return;

    function updatePreview() {
        const nameVal = nameInput.value.trim() || 'New Coffee Creation';
        const priceVal = priceInput.value ? formatPrice(priceInput.value) : 'Rs. 0';
        const imgUrl = resolveProductImage({ name: nameVal, image_url: imageUrlInput.value });

        previewName.textContent = nameVal;
        previewPrice.textContent = priceVal;
        previewImg.src = imgUrl;
    }

    function showFormFeedback(msg, type = 'error') {
        feedbackEl.textContent = msg;
        feedbackEl.className = `checkout-feedback ${type}`;
    }

    function clearFormFeedback() {
        feedbackEl.textContent = '';
        feedbackEl.className = 'checkout-feedback hidden';
    }

    function openProductModal(product = null) {
        populateCategorySelects();
        clearFormFeedback();

        if (product) {
            modalTitle.textContent = `Edit Product: ${product.name}`;
            editIdInput.value = product.id;
            nameInput.value = product.name || '';
            priceInput.value = product.price ?? '';
            categorySelect.value = product.category_id || '';
            availableSelect.value = product.is_available === false ? 'false' : 'true';
            descInput.value = product.description || '';
            imageUrlInput.value = product.image_url || '';
            saveBtn.textContent = 'Update Product';
        } else {
            modalTitle.textContent = 'Add New Product';
            editIdInput.value = '';
            form.reset();
            availableSelect.value = 'true';
            saveBtn.textContent = 'Add Product to Menu';
        }

        saveBtn.disabled = false;
        updatePreview();

        modalOverlay.classList.add('active');
        modalOverlay.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
        setTimeout(() => nameInput.focus(), 80);
    }

    function closeProductModal() {
        modalOverlay.classList.remove('active');
        modalOverlay.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
    }

    // Expose opener for buttons & product table Edit clicks
    window.openAdminProductModal = openProductModal;

    // Live preview updates
    nameInput.addEventListener('input', updatePreview);
    priceInput.addEventListener('input', updatePreview);
    imageUrlInput.addEventListener('input', updatePreview);
    previewImg.addEventListener('error', () => {
        previewImg.src = FALLBACK_COFFEE_IMAGES.default;
    });

    // Close controls
    closeBtn.addEventListener('click', closeProductModal);
    cancelBtn.addEventListener('click', closeProductModal);
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) closeProductModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modalOverlay.classList.contains('active')) {
            closeProductModal();
        }
    });

    // Quick Add & Tab Add triggers
    const quickAddBtn = document.getElementById('quick-add-product-btn');
    const tabAddBtn = document.getElementById('open-add-product-btn');
    if (quickAddBtn) quickAddBtn.addEventListener('click', () => openProductModal(null));
    if (tabAddBtn) tabAddBtn.addEventListener('click', () => openProductModal(null));

    // Form submit: INSERT or UPDATE `menu_items`
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearFormFeedback();

        const editId = editIdInput.value.trim();
        const name = nameInput.value.trim();
        const price = parseFloat(priceInput.value);
        const categoryId = categorySelect.value.trim() || null;
        const isAvailable = availableSelect.value === 'true';
        const description = descInput.value.trim() || null;
        const imageUrl = imageUrlInput.value.trim() || null;

        if (!name) {
            showFormFeedback('Please enter a product name.');
            nameInput.focus();
            return;
        }
        if (Number.isNaN(price) || price < 0) {
            showFormFeedback('Please enter a valid price (0 or higher).');
            priceInput.focus();
            return;
        }

        saveBtn.disabled = true;
        saveBtn.textContent = editId ? 'Updating...' : 'Adding Product...';

        const payload = {
            name,
            price,
            category_id: categoryId,
            is_available: isAvailable,
            description,
            image_url: imageUrl,
            updated_at: new Date().toISOString()
        };

        try {
            if (editId) {
                const { error } = await supabaseClient
                    .from('menu_items')
                    .update(payload)
                    .eq('id', editId);

                if (error) throw error;
                showToast(`Updated "${name}" successfully!`, 'success');
            } else {
                const { error } = await supabaseClient
                    .from('menu_items')
                    .insert([payload]);

                if (error) throw error;
                showToast(`Added "${name}" to the storefront menu!`, 'success');
            }

            await fetchProducts();
            closeProductModal();
        } catch (err) {
            console.error('Failed to save product:', err);
            showFormFeedback(`Error saving product: ${err.message || 'Check database permissions.'}`);
            saveBtn.disabled = false;
            saveBtn.textContent = editId ? 'Update Product' : 'Add Product to Menu';
        }
    });
}

// ============================================================
// 8. CATEGORIES MANAGEMENT (List, Add, Delete)
// ============================================================
function renderCategoriesTable() {
    const container = document.getElementById('categories-container');
    if (!container) return;

    if (cachedCategories.length === 0) {
        container.innerHTML = `
            <div class="menu-state-box">
                <h3>No Categories Yet</h3>
                <p>Use the form on the left to create your first menu category.</p>
            </div>
        `;
        return;
    }

    const rowsHtml = cachedCategories.map((cat) => {
        const linkedCount = cachedProducts.filter(
            (p) => String(p.category_id) === String(cat.id)
        ).length;

        return `
            <tr>
                <td><strong>${escapeHtml(cat.name)}</strong></td>
                <td><code class="slug-code">${escapeHtml(cat.slug)}</code></td>
                <td>${escapeHtml(cat.display_order ?? 0)}</td>
                <td><span class="category-chip">${linkedCount} item${linkedCount === 1 ? '' : 's'}</span></td>
                <td class="col-action">
                    <button
                        type="button"
                        class="btn-delete-order btn-delete-category"
                        data-delete-category-id="${escapeHtml(cat.id)}"
                        data-delete-category-name="${escapeHtml(cat.name)}"
                        title="Delete Category ${escapeHtml(cat.name)}"
                    >
                        🗑️
                    </button>
                </td>
            </tr>
        `;
    }).join('');

    container.innerHTML = `
        <div class="table-responsive">
            <table class="orders-table categories-table">
                <thead>
                    <tr>
                        <th>Category Name</th>
                        <th>Slug</th>
                        <th>Display Order</th>
                        <th>Products</th>
                        <th>Action</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>
        </div>
    `;
}

async function fetchCategories() {
    const container = document.getElementById('categories-container');
    try {
        const { data: categories, error } = await supabaseClient
            .from('categories')
            .select('*')
            .order('display_order', { ascending: true });

        if (error) throw error;

        cachedCategories = categories || [];
        populateCategorySelects();
        updateDashboardMetrics();
        renderCategoriesTable();
    } catch (err) {
        console.error('Error fetching categories:', err);
        if (container) {
            container.innerHTML = `
                <div class="menu-state-box">
                    <h3>Unable to Load Categories</h3>
                    <p>${escapeHtml(err.message || 'Check permissions.')}</p>
                </div>
            `;
        }
    }
}

async function deleteCategory(categoryId, categoryName, btnEl) {
    if (!categoryId) return;

    const confirmed = window.confirm(
        `Delete category "${categoryName}"? Any menu items in this category will remain on the menu as Uncategorized.`
    );
    if (!confirmed) return;

    if (btnEl) btnEl.disabled = true;

    try {
        const { error } = await supabaseClient
            .from('categories')
            .delete()
            .eq('id', categoryId);

        if (error) throw error;

        showToast(`Category "${categoryName}" deleted.`, 'success');
        await Promise.all([fetchCategories(), fetchProducts()]);
    } catch (err) {
        console.error('Failed to delete category:', err);
        showToast(`Failed to delete category: ${err.message}`, 'error');
        if (btnEl) btnEl.disabled = false;
    }
}

function initCategoriesForm() {
    const form = document.getElementById('add-category-form');
    const nameInput = document.getElementById('category-name-input');
    const orderInput = document.getElementById('category-order-input');
    const submitBtn = document.getElementById('submit-category-btn');

    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = nameInput.value.trim();
        const displayOrder = parseInt(orderInput.value, 10) || 0;

        if (!name) {
            showToast('Please enter a category name.', 'error');
            nameInput.focus();
            return;
        }

        const slug = slugify(name);
        submitBtn.disabled = true;
        submitBtn.textContent = 'Creating...';

        try {
            const { error } = await supabaseClient
                .from('categories')
                .insert([{ name, slug, display_order: displayOrder }]);

            if (error) throw error;

            form.reset();
            orderInput.value = String(cachedCategories.length + 1);
            showToast(`Category "${name}" created!`, 'success');
            await fetchCategories();
        } catch (err) {
            console.error('Failed to create category:', err);
            showToast(`Could not create category: ${err.message}`, 'error');
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = '+ Create Category';
        }
    });
}

// ============================================================
// 9. SALES ANALYTICS & INSIGHTS VIEW
// ============================================================
function renderAnalyticsView() {
    const container = document.getElementById('analytics-container');
    if (!container) return;

    const nonCancelled = cachedOrders.filter((o) => (o.status || '').toLowerCase() !== 'cancelled');
    const pickupCount = nonCancelled.filter((o) => (o.order_type || 'pickup').toLowerCase() === 'pickup').length;
    const deliveryCount = nonCancelled.filter((o) => (o.order_type || '').toLowerCase() === 'delivery').length;
    const totalFulfillment = pickupCount + deliveryCount;

    const pickupPct = totalFulfillment ? Math.round((pickupCount / totalFulfillment) * 100) : 0;
    const deliveryPct = totalFulfillment ? 100 - pickupPct : 0;

    // Aggregate top-selling beverages from order_items
    const productStatsMap = {};
    nonCancelled.forEach((order) => {
        (order.order_items || []).forEach((item) => {
            const key = item.item_name || 'Unknown Item';
            if (!productStatsMap[key]) {
                productStatsMap[key] = { name: key, qty: 0, revenue: 0 };
            }
            const qty = Number(item.quantity) || 0;
            const unitPrice = Number(item.unit_price) || 0;
            productStatsMap[key].qty += qty;
            productStatsMap[key].revenue += qty * unitPrice;
        });
    });

    const topProducts = Object.values(productStatsMap)
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 6);

    const maxRev = topProducts.length > 0 ? Math.max(...topProducts.map((p) => p.revenue), 1) : 1;

    const topProductsHtml = topProducts.length > 0
        ? topProducts.map((p) => {
            const widthPct = Math.max(8, Math.round((p.revenue / maxRev) * 100));
            return `
                <div class="analytics-bar-row">
                    <div class="analytics-bar-labels">
                        <strong>${escapeHtml(p.name)}</strong>
                        <span>${p.qty} cups &bull; ${escapeHtml(formatPrice(p.revenue))}</span>
                    </div>
                    <div class="analytics-bar-track">
                        <div class="analytics-bar-fill" style="width: ${widthPct}%"></div>
                    </div>
                </div>
            `;
        }).join('')
        : '<p class="text-muted">No completed or active order items yet to analyze.</p>';

    // Order Status Breakdown
    const statusKeys = ['pending', 'preparing', 'ready', 'completed', 'cancelled'];
    const statusBreakdownHtml = statusKeys.map((st) => {
        const count = cachedOrders.filter((o) => (o.status || 'pending').toLowerCase() === st).length;
        const pct = cachedOrders.length ? Math.round((count / cachedOrders.length) * 100) : 0;
        return `
            <div class="status-breakdown-item">
                <span class="status-badge status-${st}">${st}</span>
                <div class="breakdown-right">
                    <strong>${count}</strong>
                    <span class="text-muted">(${pct}%)</span>
                </div>
            </div>
        `;
    }).join('');

    container.innerHTML = `
        <div class="admin-card-panel">
            <h3>Top-Selling Menu Items</h3>
            <p class="panel-desc">Ranked by gross revenue (excluding cancelled orders).</p>
            <div class="analytics-bars-list">
                ${topProductsHtml}
            </div>
        </div>

        <div class="admin-card-panel">
            <h3>Fulfillment Channel Split</h3>
            <p class="panel-desc">In-Store Pick Up vs. Express Delivery preference.</p>
            <div class="channel-split-grid">
                <div class="channel-box">
                    <span class="channel-icon">☕</span>
                    <strong>${pickupPct}%</strong>
                    <span>In-Store Pick Up (${pickupCount})</span>
                </div>
                <div class="channel-box">
                    <span class="channel-icon">🚚</span>
                    <strong>${deliveryPct}%</strong>
                    <span>Express Delivery (${deliveryCount})</span>
                </div>
            </div>
            <div class="split-progress-bar">
                <div class="split-pickup" style="width:${pickupPct}%"></div>
                <div class="split-delivery" style="width:${deliveryPct}%"></div>
            </div>

            <h3 style="margin-top: 28px;">Order Status Breakdown</h3>
            <div class="status-breakdown-list">
                ${statusBreakdownHtml}
            </div>
        </div>
    `;
}

// ============================================================
// 10. CUSTOMER MESSAGES INBOX (contact_messages)
// ============================================================
function renderMessagesTable() {
    const container = document.getElementById('messages-container');
    if (!container) return;

    if (cachedMessages.length === 0) {
        container.innerHTML = `
            <div class="menu-state-box">
                <h3>Inbox Is Empty</h3>
                <p>Customer inquiries submitted through the contact form will appear here.</p>
            </div>
        `;
        return;
    }

    const rowsHtml = cachedMessages.map((msg) => `
        <tr class="${msg.is_read ? '' : 'unread-message-row'}">
            <td>
                <strong>${escapeHtml(msg.name)}</strong>
                <span class="customer-phone">${escapeHtml(msg.email)}</span>
                <span class="order-timestamp">${escapeHtml(formatOrderTimestamp(msg.created_at))}</span>
            </td>
            <td class="col-message-text">
                <p>${escapeHtml(msg.message)}</p>
            </td>
            <td>
                <span class="status-badge ${msg.is_read ? 'status-completed' : 'status-pending'}">
                    ${msg.is_read ? 'Read' : 'Unread'}
                </span>
            </td>
            <td class="col-action">
                <div class="order-action-group">
                    <button
                        type="button"
                        class="btn-edit-product btn-toggle-msg"
                        data-msg-id="${escapeHtml(msg.id)}"
                        data-msg-read="${msg.is_read ? 'true' : 'false'}"
                    >
                        ${msg.is_read ? 'Mark Unread' : '✓ Mark Read'}
                    </button>
                    <button
                        type="button"
                        class="btn-delete-order btn-delete-msg"
                        data-delete-msg-id="${escapeHtml(msg.id)}"
                        title="Delete Message"
                    >
                        🗑️
                    </button>
                </div>
            </td>
        </tr>
    `).join('');

    container.innerHTML = `
        <div class="table-responsive">
            <table class="orders-table">
                <thead>
                    <tr>
                        <th>Sender</th>
                        <th>Message</th>
                        <th>Status</th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>
        </div>
    `;
}

async function fetchMessages() {
    const container = document.getElementById('messages-container');
    if (!container) return;

    try {
        const { data: msgs, error } = await supabaseClient
            .from('contact_messages')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) throw error;

        cachedMessages = msgs || [];
        updateDashboardMetrics();
        renderMessagesTable();
    } catch (err) {
        console.error('Error fetching contact messages:', err);
        container.innerHTML = `
            <div class="menu-state-box">
                <h3>Unable to Load Messages</h3>
                <p>${escapeHtml(err.message || 'Check permissions.')}</p>
            </div>
        `;
    }
}

async function toggleMessageRead(msgId, currentlyRead, btnEl) {
    if (!msgId) return;
    if (btnEl) btnEl.disabled = true;

    try {
        const { error } = await supabaseClient
            .from('contact_messages')
            .update({ is_read: !currentlyRead })
            .eq('id', msgId);

        if (error) throw error;
        await fetchMessages();
        showToast(`Message marked as ${!currentlyRead ? 'read' : 'unread'}.`, 'success');
    } catch (err) {
        console.error('Error updating message:', err);
        showToast(`Failed to update message: ${err.message}`, 'error');
        if (btnEl) btnEl.disabled = false;
    }
}

async function deleteMessage(msgId, btnEl) {
    if (!msgId) return;
    if (!window.confirm('Delete this customer message permanently?')) return;
    if (btnEl) btnEl.disabled = true;

    try {
        const { error } = await supabaseClient
            .from('contact_messages')
            .delete()
            .eq('id', msgId);

        if (error) throw error;
        showToast('Message deleted.', 'success');
        await fetchMessages();
    } catch (err) {
        console.error('Error deleting message:', err);
        showToast(`Failed to delete message: ${err.message}`, 'error');
        if (btnEl) btnEl.disabled = false;
    }
}

// ============================================================
// 11. DASHBOARD INITIALIZATION & EVENT WIRING
// ============================================================
async function initDashboardPage() {
    const session = await sessionPromise;
    if (!session) return;

    initTabsNavigation();
    initProductModal();
    initCategoriesForm();

    // Sign Out button
    const signOutBtn = document.getElementById('sign-out-btn');
    if (signOutBtn) {
        signOutBtn.addEventListener('click', async () => {
            signOutBtn.disabled = true;
            signOutBtn.textContent = 'Signing Out...';
            await supabaseClient.auth.signOut();
            window.location.href = 'admin.html';
        });
    }

    // Sync All button
    const refreshAllBtn = document.getElementById('refresh-all-btn');
    if (refreshAllBtn) {
        refreshAllBtn.addEventListener('click', async () => {
            refreshAllBtn.disabled = true;
            await Promise.all([fetchOrders(), fetchCategories(), fetchProducts(), fetchMessages()]);
            refreshAllBtn.disabled = false;
            showToast('All dashboard data synced with Supabase.', 'success');
        });
    }

    // Orders toolbar controls
    const refreshOrdersBtn = document.getElementById('refresh-orders-btn');
    const exportCsvBtn = document.getElementById('export-csv-btn');
    const orderSearchInput = document.getElementById('order-search-input');
    const statusFilter = document.getElementById('status-filter');
    const typeFilter = document.getElementById('type-filter');

    if (refreshOrdersBtn) {
        refreshOrdersBtn.addEventListener('click', async () => {
            refreshOrdersBtn.disabled = true;
            await fetchOrders();
            refreshOrdersBtn.disabled = false;
            showToast('Orders refreshed.', 'success');
        });
    }
    if (exportCsvBtn) exportCsvBtn.addEventListener('click', exportOrdersToCSV);
    if (orderSearchInput) orderSearchInput.addEventListener('input', renderOrdersTable);
    if (statusFilter) statusFilter.addEventListener('change', renderOrdersTable);
    if (typeFilter) typeFilter.addEventListener('change', renderOrdersTable);

    // Orders container delegated events (Status change, Print receipt, Delete order)
    const ordersContainer = document.getElementById('orders-container');
    if (ordersContainer) {
        ordersContainer.addEventListener('change', (event) => {
            const selectEl = event.target.closest('.order-status-select');
            if (!selectEl) return;
            updateOrderStatus(selectEl.getAttribute('data-order-id'), selectEl.value, selectEl);
        });

        ordersContainer.addEventListener('click', (event) => {
            const printBtn = event.target.closest('.btn-print-order');
            if (printBtn) {
                printOrderReceipt(printBtn.getAttribute('data-print-order-id'));
                return;
            }

            const deleteBtn = event.target.closest('.btn-delete-order');
            if (deleteBtn && !deleteBtn.disabled) {
                deleteOrder(deleteBtn.getAttribute('data-delete-order-id'), deleteBtn);
            }
        });
    }

    // Products toolbar filters & delegated table actions
    const productSearchInput = document.getElementById('product-search-input');
    const productCatFilter = document.getElementById('product-category-filter');
    const productAvailFilter = document.getElementById('product-availability-filter');

    if (productSearchInput) productSearchInput.addEventListener('input', renderProductsTable);
    if (productCatFilter) productCatFilter.addEventListener('change', renderProductsTable);
    if (productAvailFilter) productAvailFilter.addEventListener('change', renderProductsTable);

    const productsContainer = document.getElementById('products-container');
    if (productsContainer) {
        productsContainer.addEventListener('click', (event) => {
            const toggleBtn = event.target.closest('.btn-stock-toggle');
            if (toggleBtn && !toggleBtn.disabled) {
                const id = toggleBtn.getAttribute('data-toggle-product-id');
                const currentAvailable = toggleBtn.getAttribute('data-current-available') === 'true';
                toggleProductAvailability(id, currentAvailable, toggleBtn);
                return;
            }

            const editBtn = event.target.closest('.btn-edit-product');
            if (editBtn) {
                const id = editBtn.getAttribute('data-edit-product-id');
                const product = cachedProducts.find((p) => String(p.id) === String(id));
                if (product && window.openAdminProductModal) {
                    window.openAdminProductModal(product);
                }
                return;
            }

            const deleteBtn = event.target.closest('.btn-delete-product');
            if (deleteBtn && !deleteBtn.disabled) {
                const id = deleteBtn.getAttribute('data-delete-product-id');
                const name = deleteBtn.getAttribute('data-delete-product-name');
                deleteProduct(id, name, deleteBtn);
            }
        });
    }

    // Categories container delegated delete
    const categoriesContainer = document.getElementById('categories-container');
    if (categoriesContainer) {
        categoriesContainer.addEventListener('click', (event) => {
            const delBtn = event.target.closest('.btn-delete-category');
            if (!delBtn || delBtn.disabled) return;
            deleteCategory(
                delBtn.getAttribute('data-delete-category-id'),
                delBtn.getAttribute('data-delete-category-name'),
                delBtn
            );
        });
    }

    // Messages toolbar & delegated actions
    const refreshMsgsBtn = document.getElementById('refresh-messages-btn');
    if (refreshMsgsBtn) {
        refreshMsgsBtn.addEventListener('click', async () => {
            refreshMsgsBtn.disabled = true;
            await fetchMessages();
            refreshMsgsBtn.disabled = false;
            showToast('Messages refreshed.', 'success');
        });
    }

    const messagesContainer = document.getElementById('messages-container');
    if (messagesContainer) {
        messagesContainer.addEventListener('click', (event) => {
            const toggleBtn = event.target.closest('.btn-toggle-msg');
            if (toggleBtn && !toggleBtn.disabled) {
                toggleMessageRead(
                    toggleBtn.getAttribute('data-msg-id'),
                    toggleBtn.getAttribute('data-msg-read') === 'true',
                    toggleBtn
                );
                return;
            }

            const delBtn = event.target.closest('.btn-delete-msg');
            if (delBtn && !delBtn.disabled) {
                deleteMessage(delBtn.getAttribute('data-delete-msg-id'), delBtn);
            }
        });
    }

    // Initial parallel fetch of all roastery data
    await Promise.all([
        fetchCategories(),
        fetchProducts(),
        fetchOrders(),
        fetchMessages()
    ]);
}

// ============================================================
// 12. BOOTSTRAP ON DOM READY
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
    if (isLoginPage) {
        initLoginPage();
    }
    if (isDashboardPage) {
        initDashboardPage();
    }
});
