/**
 * Brew Haven — Admin Authentication & Dashboard Controller
 * Handles Supabase Auth sign-in, session guard, order fetching, and status updates.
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

// Local cache of fetched orders for instant status filtering
let cachedOrders = [];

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
            // If no active session on admin-dashboard.html, immediately redirect to admin.html
            if (!session) {
                console.warn('No active admin session found. Redirecting to admin.html...');
                window.location.href = 'admin.html';
                return null;
            }

            // Populate signed-in admin email badge
            const emailBadge = document.getElementById('admin-user-email');
            if (emailBadge && session.user?.email) {
                emailBadge.textContent = session.user.email;
            }
            return session;
        }

        if (isLoginPage && session) {
            // Already authenticated -> proceed straight to dashboard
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

// Run session guard immediately at script evaluation time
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

let toastTimer = null;

/**
 * Displays a toast notification at the bottom-right of the dashboard
 */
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
    }, 3200);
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
                email: email,
                password: password
            });

            if (error) {
                console.error('Supabase Auth signInWithPassword error:', error);
                showLoginError(`Login failed: ${error.message}`);
                loginBtn.disabled = false;
                loginBtn.textContent = 'Sign In';
                return;
            }

            if (!data || !data.session) {
                console.warn('Supabase Auth returned no session:', data);
                showLoginError('Login did not return an active session. Please check if "Email not confirmed" in Supabase Auth.');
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
// 5. ADMIN DASHBOARD LOGIC (admin-dashboard.html)
// ============================================================

/**
 * Updates the KPI summary counters at the top of the dashboard
 */
function updateDashboardMetrics(orders) {
    const totalEl = document.getElementById('kpi-total-orders');
    const activeEl = document.getElementById('kpi-active-orders');
    const completedEl = document.getElementById('kpi-completed-orders');
    const revenueEl = document.getElementById('kpi-total-revenue');

    const totalCount = orders.length;
    const activeCount = orders.filter((o) =>
        ['pending', 'preparing', 'ready'].includes((o.status || '').toLowerCase())
    ).length;
    const completedCount = orders.filter(
        (o) => (o.status || '').toLowerCase() === 'completed'
    ).length;
    const totalRevenue = orders
        .filter((o) => (o.status || '').toLowerCase() !== 'cancelled')
        .reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);

    if (totalEl) totalEl.textContent = String(totalCount);
    if (activeEl) activeEl.textContent = String(activeCount);
    if (completedEl) completedEl.textContent = String(completedCount);
    if (revenueEl) revenueEl.textContent = formatPrice(totalRevenue);
}

/**
 * Renders the orders table inside #orders-container
 */
function renderOrdersTable(orders) {
    const container = document.getElementById('orders-container');
    if (!container) return;

    const filterSelect = document.getElementById('status-filter');
    const activeFilter = filterSelect ? filterSelect.value : 'all';

    const filteredOrders = activeFilter === 'all'
        ? orders
        : orders.filter((o) => (o.status || 'pending').toLowerCase() === activeFilter);

    if (filteredOrders.length === 0) {
        container.innerHTML = `
            <div class="menu-state-box">
                <h3>No Orders Found</h3>
                <p>${
                    activeFilter === 'all'
                        ? 'No customer orders have been placed yet. Place an order on the storefront to see it appear here!'
                        : `There are currently no orders with status "${escapeHtml(activeFilter)}".`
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
                        <th>Current Status</th>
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

/**
 * Fetches all orders along with their related `order_items` from Supabase
 */
async function fetchOrders() {
    const container = document.getElementById('orders-container');
    if (!container) return;

    try {
        const { data: orders, error } = await supabaseClient
            .from('orders')
            .select('*, order_items(*)')
            .order('created_at', { ascending: false });

        if (error) {
            console.error('Supabase fetchOrders error details:', {
                message: error.message,
                code: error.code,
                details: error.details,
                hint: error.hint,
                fullError: error
            });
            throw error;
        }

        cachedOrders = orders || [];
        updateDashboardMetrics(cachedOrders);
        renderOrdersTable(cachedOrders);
    } catch (err) {
        console.error('Error fetching orders:', err);
        container.innerHTML = `
            <div class="menu-state-box">
                <h3>Unable to Load Orders</h3>
                <p>Error querying Supabase: ${escapeHtml(err.message || 'Check your authentication or database permissions.')}</p>
            </div>
        `;
    }
}

/**
 * Updates an order's status in the `orders` table in Supabase
 */
async function updateOrderStatus(orderId, newStatus, selectElement) {
    if (!orderId || !newStatus) return;

    if (selectElement) {
        selectElement.disabled = true;
    }

    try {
        const { error } = await supabaseClient
            .from('orders')
            .update({ status: newStatus })
            .eq('id', orderId);

        if (error) {
            console.error('Supabase updateOrderStatus error:', error);
            throw error;
        }

        // Update local cache and UI badge immediately
        const targetOrder = cachedOrders.find((o) => String(o.id) === String(orderId));
        if (targetOrder) {
            targetOrder.status = newStatus;
        }

        const badgeEl = document.getElementById(`badge-${orderId}`);
        if (badgeEl) {
            badgeEl.textContent = newStatus;
            badgeEl.className = `status-badge status-${newStatus}`;
        }

        updateDashboardMetrics(cachedOrders);
        showToast(`Order #${String(orderId).slice(0, 8).toUpperCase()} status updated to "${newStatus.toUpperCase()}".`, 'success');
    } catch (err) {
        console.error('Failed to update order status:', err);
        showToast(`Failed to update status: ${err.message || 'Database error'}`, 'error');
        renderOrdersTable(cachedOrders);
    } finally {
        if (selectElement) {
            selectElement.disabled = false;
        }
    }
}

/**
 * Deletes an order from the `orders` table in Supabase (cascades to `order_items`)
 */
async function deleteOrder(orderId, deleteBtnElement) {
    if (!orderId) return;

    const confirmed = window.confirm(
        'Are you sure you want to delete this order? This action cannot be undone.'
    );
    if (!confirmed) return;

    if (deleteBtnElement) {
        deleteBtnElement.disabled = true;
    }

    try {
        const { error } = await supabaseClient
            .from('orders')
            .delete()
            .eq('id', orderId);

        if (error) {
            console.error('Supabase deleteOrder error:', error);
            throw error;
        }

        showToast('Order deleted successfully', 'success');
        await fetchOrders();
    } catch (err) {
        console.error('Failed to delete order:', err);
        showToast(`Failed to delete order: ${err.message || 'Database error'}`, 'error');
        if (deleteBtnElement) {
            deleteBtnElement.disabled = false;
        }
    }
}

/**
 * Initializes Dashboard listeners (Sign Out, Refresh, Filter, Status Select, and Delete Order delegation)
 */
async function initDashboardPage() {
    const session = await sessionPromise;
    if (!session) return; // Redirect already triggered by enforceAuthGuard()

    const signOutBtn = document.getElementById('sign-out-btn');
    const refreshBtn = document.getElementById('refresh-orders-btn');
    const statusFilter = document.getElementById('status-filter');
    const ordersContainer = document.getElementById('orders-container');

    // Sign Out button handler
    if (signOutBtn) {
        signOutBtn.addEventListener('click', async () => {
            signOutBtn.disabled = true;
            signOutBtn.textContent = 'Signing Out...';
            await supabaseClient.auth.signOut();
            window.location.href = 'admin.html';
        });
    }

    // Refresh orders button handler
    if (refreshBtn) {
        refreshBtn.addEventListener('click', async () => {
            refreshBtn.disabled = true;
            await fetchOrders();
            refreshBtn.disabled = false;
            showToast('Orders list refreshed from Supabase.', 'success');
        });
    }

    // Filter orders by status
    if (statusFilter) {
        statusFilter.addEventListener('change', () => {
            renderOrdersTable(cachedOrders);
        });
    }

    // Delegated listener for per-order <select class="order-status-select"> changes
    if (ordersContainer) {
        ordersContainer.addEventListener('change', (event) => {
            const selectEl = event.target.closest('.order-status-select');
            if (!selectEl) return;

            const orderId = selectEl.getAttribute('data-order-id');
            const newStatus = selectEl.value;
            updateOrderStatus(orderId, newStatus, selectEl);
        });

        // Delegated listener for per-order <button class="btn-delete-order"> clicks
        ordersContainer.addEventListener('click', (event) => {
            const deleteBtn = event.target.closest('.btn-delete-order');
            if (!deleteBtn || deleteBtn.disabled) return;

            const orderId = deleteBtn.getAttribute('data-delete-order-id');
            deleteOrder(orderId, deleteBtn);
        });
    }

    // Initial load of orders
    await fetchOrders();
}

// ============================================================
// 6. BOOTSTRAP ON DOM READY
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
    if (isLoginPage) {
        initLoginPage();
    }
    if (isDashboardPage) {
        initDashboardPage();
    }
});
