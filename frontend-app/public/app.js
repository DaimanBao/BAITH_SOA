const API = {
    auth: 'http://localhost:3000',
    product: 'http://localhost:3001',
    order: 'http://localhost:3002',
    report: 'http://localhost:3003'
};

const state = {
    token: localStorage.getItem('soa_token') || '',
    user: null,
    products: [],
    orders: [],
    orderReports: [],
    productReports: [],
    selectedOrderId: null,
    editingProductId: null
};

let activeTab = 'products';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[ch]));

const money = (value) => `${Number(value || 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} đ`;

let toastTimer = null;

function toast(message, type = 'success') {
    const el = $('#toast');
    el.textContent = message;
    el.className = `toast ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        el.className = 'toast hidden';
    }, 3000);
}

async function api(base, path, options = {}) {
    const { method = 'GET', body, headers = {}, auth = true } = options;
    const finalHeaders = { ...headers };

    if (body !== undefined) finalHeaders['Content-Type'] = 'application/json';
    if (auth && state.token) finalHeaders.Authorization = `Bearer ${state.token}`;

    let response;

    try {
        response = await fetch(`${base}${path}`, {
            method,
            headers: finalHeaders,
            body: body === undefined ? undefined : JSON.stringify(body)
        });
    } catch (networkError) {
        throw new Error(`Không thể kết nối tới ${base}. Vui lòng kiểm tra service đã chạy.`);
    }

    let data = null;
    try {
        data = await response.json();
    } catch (parseError) {
        data = null;
    }

    if (!response.ok) {
        const error = new Error((data && data.message) || `HTTP ${response.status}`);
        error.status = response.status;
        throw error;
    }

    return data;
}

// ===================== AUTH =====================

function updateAuthUI() {
    const loggedIn = !!state.token && !!state.user;
    $('#login-form').classList.toggle('hidden', loggedIn);
    $('#user-info').classList.toggle('hidden', !loggedIn);

    if (loggedIn) {
        $('#user-name').textContent = `Xin chào, ${state.user.userName}`;
    }
}

function requireLogin() {
    if (state.token && state.user) return true;
    toast('Vui lòng đăng nhập trước', 'error');
    return false;
}

async function verifySession() {
    if (!state.token) {
        state.user = null;
        updateAuthUI();
        return false;
    }

    try {
        const data = await api(API.auth, '/api/auth');
        state.user = data.user;
        updateAuthUI();
        return true;
    } catch (error) {
        state.token = '';
        state.user = null;
        localStorage.removeItem('soa_token');
        updateAuthUI();
        return false;
    }
}

async function handleLogin(event) {
    event.preventDefault();

    const userName = $('#login-username').value.trim();
    const password = $('#login-password').value;

    if (!userName || !password) {
        toast('Vui lòng nhập username và password', 'error');
        return;
    }

    try {
        const data = await api(API.auth, '/api/login', {
            method: 'POST',
            body: { userName, password },
            auth: false
        });

        state.token = data.token;
        localStorage.setItem('soa_token', data.token);
        state.user = null;

        await verifySession();
        toast('Đăng nhập thành công');
        await loadActiveTab();
    } catch (error) {
        toast(error.message, 'error');
    }
}

function handleLogout() {
    state.token = '';
    state.user = null;
    state.products = [];
    state.orders = [];
    state.orderReports = [];
    state.productReports = [];
    state.selectedOrderId = null;
    localStorage.removeItem('soa_token');

    updateAuthUI();
    renderProducts();
    renderOrders();
    renderReports();

    const detail = $('#order-detail');
    detail.classList.add('muted');
    detail.innerHTML = 'Chọn một đơn hàng để xem chi tiết.';

    toast('Đã đăng xuất');
}

// ===================== TABS =====================

function switchTab(tab) {
    activeTab = tab;
    $$('#tabs button').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tab));
    $$('.tab-panel').forEach((panel) => panel.classList.toggle('active', panel.id === `tab-${tab}`));
    loadActiveTab();
}

async function loadActiveTab() {
    if (!state.token || !state.user) return;

    if (activeTab === 'products') {
        await loadProducts();
    } else if (activeTab === 'orders') {
        await loadProducts();
        await loadOrders();
    } else if (activeTab === 'flow') {
        await loadProducts();
    } else if (activeTab === 'reports') {
        await loadReports();
    }
}

// ===================== PRODUCTS =====================

async function loadProducts() {
    if (!requireLogin()) return;

    try {
        state.products = await api(API.product, '/products');
        renderProducts();
        renderFlowProductOptions();
    } catch (error) {
        toast(error.message, 'error');
    }
}

function renderProducts() {
    const body = $('#products-body');

    if (!state.products.length) {
        body.innerHTML = '<tr><td colspan="6" class="muted">Chưa có sản phẩm.</td></tr>';
        return;
    }

    body.innerHTML = state.products.map((p) => `
        <tr>
            <td>${p.id}</td>
            <td>${escapeHtml(p.name)}</td>
            <td>${escapeHtml(p.description ?? '')}</td>
            <td>${money(p.price)}</td>
            <td>${p.quantity}</td>
            <td class="actions">
                <button class="small secondary" data-action="product-edit" data-id="${p.id}">Sửa</button>
                <button class="small danger" data-action="product-delete" data-id="${p.id}">Xóa</button>
            </td>
        </tr>
    `).join('');
}

function resetProductForm() {
    state.editingProductId = null;
    $('#product-form').reset();
    $('#product-id').value = '';
    $('#product-submit').textContent = 'Thêm';
    $('#product-cancel').classList.add('hidden');
}

function startEditProduct(id) {
    const product = state.products.find((p) => String(p.id) === String(id));
    if (!product) return;

    state.editingProductId = product.id;
    $('#product-id').value = product.id;
    $('#product-name').value = product.name;
    $('#product-description').value = product.description ?? '';
    $('#product-price').value = product.price;
    $('#product-quantity').value = product.quantity;
    $('#product-submit').textContent = 'Cập nhật';
    $('#product-cancel').classList.remove('hidden');
    $('#product-name').focus();
}

async function handleProductSubmit(event) {
    event.preventDefault();

    const payload = {
        name: $('#product-name').value.trim(),
        description: $('#product-description').value.trim() || null,
        price: Number($('#product-price').value),
        quantity: Number($('#product-quantity').value)
    };

    try {
        if (state.editingProductId) {
            await api(API.product, `/products/${state.editingProductId}`, {
                method: 'PUT',
                body: payload
            });
            toast('Cập nhật sản phẩm thành công');
        } else {
            await api(API.product, '/products', {
                method: 'POST',
                body: payload
            });
            toast('Thêm sản phẩm thành công');
        }

        resetProductForm();
        await loadProducts();
    } catch (error) {
        toast(error.message, 'error');
    }
}

function renderFlowProductOptions() {
    const select = $('#flow-product');
    if (!select) return;

    const current = select.value;

    if (!state.products.length) {
        select.innerHTML = '<option value="">-- Chưa có sản phẩm --</option>';
        return;
    }

    select.innerHTML = state.products.map((p) => `
        <option value="${p.id}" data-price="${p.price}" data-quantity="${p.quantity}">
            #${p.id} - ${escapeHtml(p.name)} | Tồn: ${p.quantity} | ${money(p.price)}
        </option>
    `).join('');

    if (current && state.products.some((p) => String(p.id) === current)) {
        select.value = current;
    }

    syncFlowCost();
}

function syncFlowCost() {
    const select = $('#flow-product');
    const costInput = $('#flow-cost');
    if (!select || !costInput) return;

    const option = select.selectedOptions[0];
    if (!option || !option.value) return;

    const price = Number(option.dataset.price || 0);
    costInput.value = Math.round(price * 0.6);
}

// ===================== ORDERS =====================

async function loadOrders() {
    if (!requireLogin()) return;

    try {
        state.orders = await api(API.order, '/orders');
        renderOrders();
    } catch (error) {
        toast(error.message, 'error');
    }
}

function renderOrders() {
    const body = $('#orders-body');

    if (!state.orders.length) {
        body.innerHTML = '<tr><td colspan="6" class="muted">Chưa có đơn hàng.</td></tr>';
        return;
    }

    body.innerHTML = state.orders.map((o) => `
        <tr>
            <td>${o.id}</td>
            <td>${escapeHtml(o.customer_name)}</td>
            <td>${escapeHtml(o.customer_email)}</td>
            <td>${money(o.total_amount)}</td>
            <td><span class="badge badge-${escapeHtml(o.status)}">${escapeHtml(o.status)}</span></td>
            <td class="actions">
                <button class="small secondary" data-action="order-detail" data-id="${o.id}">Chi tiết</button>
                <button class="small danger" data-action="order-delete" data-id="${o.id}">Xóa</button>
            </td>
        </tr>
    `).join('');
}

async function handleOrderSubmit(event) {
    event.preventDefault();

    const payload = {
        customer_name: $('#order-customer-name').value.trim(),
        customer_email: $('#order-customer-email').value.trim()
    };

    try {
        const data = await api(API.order, '/orders', {
            method: 'POST',
            body: payload
        });

        toast(`Đã tạo đơn hàng #${data.order.id}`);
        $('#order-form').reset();
        await loadOrders();
        await loadOrderDetail(data.order.id);
    } catch (error) {
        toast(error.message, 'error');
    }
}

async function loadOrderDetail(id) {
    if (!requireLogin()) return;

    try {
        const order = await api(API.order, `/orders/${id}`);
        state.selectedOrderId = order.id;
        renderOrderDetail(order);
    } catch (error) {
        toast(error.message, 'error');
    }
}

function renderOrderDetail(order) {
    const container = $('#order-detail');
    container.classList.remove('muted');

    const statuses = ['pending', 'completed', 'cancelled'];
    const statusOptions = statuses
        .map((s) => `<option value="${s}" ${order.status === s ? 'selected' : ''}>${s}</option>`)
        .join('');

    const productOptions = state.products.length
        ? state.products.map((p) => `
            <option value="${p.id}" data-price="${p.price}">
                #${p.id} ${escapeHtml(p.name)} (tồn ${p.quantity}) - ${money(p.price)}
            </option>`).join('')
        : '<option value="">-- Chưa có sản phẩm --</option>';

    const itemsHtml = order.items && order.items.length
        ? order.items.map((item) => `
            <tr>
                <td>${item.id}</td>
                <td>${escapeHtml(item.product_name)}</td>
                <td>${item.quantity}</td>
                <td>${money(item.unit_price)}</td>
                <td>${money(item.total_price)}</td>
                <td><button class="small danger" data-action="item-delete" data-id="${item.id}">Xóa</button></td>
            </tr>`).join('')
        : '<tr><td colspan="6" class="muted">Đơn hàng chưa có sản phẩm.</td></tr>';

    container.innerHTML = `
        <div class="detail-head">
            <div><strong>Đơn #${order.id}</strong> &mdash; ${escapeHtml(order.customer_name)} (${escapeHtml(order.customer_email)})</div>
            <div><span class="badge badge-${escapeHtml(order.status)}">${escapeHtml(order.status)}</span></div>
        </div>

        <div class="inline-controls">
            <select id="detail-status">${statusOptions}</select>
            <button id="detail-status-btn" class="small">Cập nhật trạng thái</button>
        </div>

        <div class="table-wrapper">
            <table>
                <thead>
                    <tr><th>ID</th><th>Sản phẩm</th><th>SL</th><th>Đơn giá</th><th>Thành tiền</th><th></th></tr>
                </thead>
                <tbody>${itemsHtml}</tbody>
            </table>
        </div>
        <div class="total-row">Tổng tiền: ${money(order.total_amount)}</div>

        <h3>Thêm sản phẩm vào đơn</h3>
        <div class="inline-controls">
            <select id="detail-product">${productOptions}</select>
            <input id="detail-quantity" type="number" min="1" step="1" value="1" style="width:80px">
            <input id="detail-unit-price" type="number" min="0" step="0.01" placeholder="Đơn giá" style="width:120px">
            <button id="detail-add-item" class="small">Thêm sản phẩm</button>
        </div>
    `;

    const productSelect = $('#detail-product', container);
    const priceInput = $('#detail-unit-price', container);

    const syncPrice = () => {
        const option = productSelect.selectedOptions[0];
        if (option && option.value) priceInput.value = option.dataset.price;
    };

    productSelect.addEventListener('change', syncPrice);
    syncPrice();

    $('#detail-status-btn', container).addEventListener('click', async () => {
        try {
            await api(API.order, `/orders/${order.id}`, {
                method: 'PUT',
                body: { status: $('#detail-status', container).value }
            });
            toast('Cập nhật trạng thái thành công');
            await loadOrders();
            await loadOrderDetail(order.id);
        } catch (error) {
            toast(error.message, 'error');
        }
    });

    $('#detail-add-item', container).addEventListener('click', async () => {
        const productId = productSelect.value;
        if (!productId) {
            toast('Vui lòng chọn sản phẩm', 'error');
            return;
        }

        const quantity = Number($('#detail-quantity', container).value);
        const unitPrice = Number(priceInput.value);

        try {
            await api(API.order, '/order_items', {
                method: 'POST',
                body: {
                    order_id: order.id,
                    product_id: Number(productId),
                    quantity,
                    unit_price: unitPrice
                }
            });
            toast('Thêm sản phẩm vào đơn hàng thành công');
            await loadOrders();
            await loadOrderDetail(order.id);
        } catch (error) {
            toast(error.message, 'error');
        }
    });
}

// ===================== MUA HÀNG =====================

async function handleFlowSubmit(event) {
    event.preventDefault();
    if (!requireLogin()) return;

    const logEl = $('#flow-log');
    logEl.textContent = '';
    const log = (message) => {
        logEl.textContent += (logEl.textContent ? '\n' : '') + message;
        logEl.scrollTop = logEl.scrollHeight;
    };

    const productId = Number($('#flow-product').value);
    const quantity = Number($('#flow-quantity').value);
    const customerName = $('#flow-customer-name').value.trim();
    const customerEmail = $('#flow-customer-email').value.trim();
    const costPerUnit = Number($('#flow-cost').value);
    const markCompleted = $('#flow-complete').checked;

    if (!productId || !Number.isInteger(quantity) || quantity <= 0) {
        toast('Thông tin sản phẩm không hợp lệ', 'error');
        return;
    }

    try {
        log('Bước 1: Lấy thông tin sản phẩm...');
        const product = await api(API.product, `/products/${productId}`);
        log(`✅ Sản phẩm #${product.id} - ${product.name} | tồn kho: ${product.quantity} | giá: ${money(product.price)}`);

        if (Number(product.quantity) < quantity) {
            throw new Error(`Không đủ tồn kho (còn ${product.quantity})`);
        }

        log('Bước 2: Tạo đơn hàng...');
        const orderData = await api(API.order, '/orders', {
            method: 'POST',
            body: { customer_name: customerName, customer_email: customerEmail }
        });
        const order = orderData.order;
        log(`✅ Đã tạo đơn hàng #${order.id}`);

        log('Bước 3: Thêm sản phẩm vào đơn hàng...');
        const unitPrice = Number(product.price);
        const itemData = await api(API.order, '/order_items', {
            method: 'POST',
            body: {
                order_id: order.id,
                product_id: productId,
                quantity,
                unit_price: unitPrice
            }
        });
        log(`✅ Đã thêm ${quantity} x ${product.name} (thành tiền ${money(itemData.item.total_price)})`);

        log('Bước 4: Cập nhật tồn kho sản phẩm...');
        const remaining = Number(product.quantity) - quantity;
        await api(API.product, `/products/${productId}`, {
            method: 'PUT',
            body: { quantity: remaining }
        });
        log(`✅ Tồn kho sản phẩm #${productId} còn ${remaining}`);

        if (markCompleted) {
            log('Bước 5: Cập nhật trạng thái đơn hàng...');
            await api(API.order, `/orders/${order.id}`, {
                method: 'PUT',
                body: { status: 'completed' }
            });
            log('✅ Trạng thái đơn hàng: completed');
        }

        log('Bước 6: Tạo báo cáo đơn hàng...');
        const orderReportData = await api(API.report, '/reports/orders', {
            method: 'POST',
            body: {
                order_id: order.id,
                items: [{ product_id: productId, cost: costPerUnit }]
            }
        });
        const orderReport = orderReportData.report;
        log(`✅ Báo cáo đơn hàng #${orderReport.id}: doanh thu ${money(orderReport.total_revenue)}, chi phí ${money(orderReport.total_cost)}, lợi nhuận ${money(orderReport.total_profit)}`);

        log('Bước 7: Tạo báo cáo sản phẩm...');
        const revenue = quantity * unitPrice;
        const cost = quantity * costPerUnit;
        const productReportData = await api(API.report, '/reports/products', {
            method: 'POST',
            body: {
                order_report_id: orderReport.id,
                items: [{
                    product_id: productId,
                    total_sold: quantity,
                    revenue,
                    cost
                }]
            }
        });
        log(`✅ Báo cáo sản phẩm #${productReportData.reports[0].id}: đã bán ${quantity}, doanh thu ${money(revenue)}, chi phí ${money(cost)}, lợi nhuận ${money(revenue - cost)}`);

        log('🎉 Hoàn tất quy trình mua hàng!');
        toast('Quy trình mua hàng hoàn tất');

        await loadProducts();
        await loadOrders();
        await loadOrderDetail(order.id);
        await loadReports();
    } catch (error) {
        log(`❌ ${error.message}`);
        toast(error.message, 'error');
    }
}

// ===================== REPORTS =====================

async function loadReports() {
    if (!requireLogin()) return;

    try {
        const [orderReports, productReports] = await Promise.all([
            api(API.report, '/reports/orders'),
            api(API.report, '/reports/products')
        ]);

        state.orderReports = orderReports;
        state.productReports = productReports;
        renderReports();
    } catch (error) {
        toast(error.message, 'error');
    }
}

function renderReports() {
    const totalRevenue = state.orderReports.reduce((sum, r) => sum + Number(r.total_revenue), 0);
    const totalCost = state.orderReports.reduce((sum, r) => sum + Number(r.total_cost), 0);
    const totalProfit = state.orderReports.reduce((sum, r) => sum + Number(r.total_profit), 0);

    $('#report-stats').innerHTML = `
        <div class="stat-card">
            <div class="label">Tổng doanh thu</div>
            <div class="value">${money(totalRevenue)}</div>
        </div>
        <div class="stat-card">
            <div class="label">Tổng chi phí</div>
            <div class="value">${money(totalCost)}</div>
        </div>
        <div class="stat-card profit">
            <div class="label">Tổng lợi nhuận</div>
            <div class="value">${money(totalProfit)}</div>
        </div>
    `;

    const orderBody = $('#order-reports-body');
    orderBody.innerHTML = state.orderReports.length
        ? state.orderReports.map((r) => `
            <tr>
                <td>${r.id}</td>
                <td>${r.order_id}</td>
                <td>${money(r.total_revenue)}</td>
                <td>${money(r.total_cost)}</td>
                <td>${money(r.total_profit)}</td>
                <td class="actions">
                    <button class="small secondary" data-action="report-order-view" data-id="${r.id}">Chi tiết</button>
                    <button class="small danger" data-action="report-order-delete" data-id="${r.id}">Xóa</button>
                </td>
            </tr>`).join('')
        : '<tr><td colspan="6" class="muted">Chưa có báo cáo đơn hàng.</td></tr>';

    const productBody = $('#product-reports-body');
    productBody.innerHTML = state.productReports.length
        ? state.productReports.map((r) => `
            <tr>
                <td>${r.id}</td>
                <td>${r.order_report_id ?? '-'}</td>
                <td>${r.product_id}</td>
                <td>${r.total_sold}</td>
                <td>${money(r.revenue)}</td>
                <td>${money(r.cost)}</td>
                <td>${money(r.profit)}</td>
                <td><button class="small danger" data-action="report-product-delete" data-id="${r.id}">Xóa</button></td>
            </tr>`).join('')
        : '<tr><td colspan="8" class="muted">Chưa có báo cáo sản phẩm.</td></tr>';
}

async function viewOrderReport(id) {
    try {
        const report = await api(API.report, `/reports/orders/${id}`);
        const detail = $('#order-report-detail');
        detail.classList.remove('hidden', 'muted');

        const linked = report.product_reports || [];
        const rows = linked.length
            ? linked.map((r) => `
                <tr>
                    <td>${r.id}</td>
                    <td>${r.product_id}</td>
                    <td>${r.total_sold}</td>
                    <td>${money(r.revenue)}</td>
                    <td>${money(r.cost)}</td>
                    <td>${money(r.profit)}</td>
                </tr>`).join('')
            : '<tr><td colspan="6" class="muted">Không có báo cáo sản phẩm liên kết.</td></tr>';

        detail.innerHTML = `
            <div class="detail-head">
                <div><strong>Báo cáo đơn hàng #${report.id}</strong> (Đơn #${report.order_id})</div>
                <div>Doanh thu: ${money(report.total_revenue)} | Chi phí: ${money(report.total_cost)} | Lợi nhuận: ${money(report.total_profit)}</div>
            </div>
            <div class="table-wrapper">
                <table>
                    <thead>
                        <tr><th>ID</th><th>Sản phẩm</th><th>Đã bán</th><th>Doanh thu</th><th>Chi phí</th><th>Lợi nhuận</th></tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        `;
    } catch (error) {
        toast(error.message, 'error');
    }
}

// ===================== GLOBAL EVENTS =====================

document.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;

    const { action, id } = button.dataset;

    if (action === 'product-edit') {
        startEditProduct(id);
        return;
    }

    if (action === 'product-delete') {
        if (!confirm('Xóa sản phẩm này?')) return;
        try {
            await api(API.product, `/products/${id}`, { method: 'DELETE' });
            toast('Đã xóa sản phẩm');
            if (String(state.editingProductId) === String(id)) resetProductForm();
            await loadProducts();
        } catch (error) {
            toast(error.message, 'error');
        }
        return;
    }

    if (action === 'order-detail') {
        await loadOrderDetail(id);
        return;
    }

    if (action === 'order-delete') {
        if (!confirm('Xóa đơn hàng này?')) return;
        try {
            await api(API.order, `/orders/${id}`, { method: 'DELETE' });
            toast('Đã xóa đơn hàng');

            if (String(state.selectedOrderId) === String(id)) {
                state.selectedOrderId = null;
                const detail = $('#order-detail');
                detail.classList.add('muted');
                detail.innerHTML = 'Chọn một đơn hàng để xem chi tiết.';
            }

            await loadOrders();
        } catch (error) {
            toast(error.message, 'error');
        }
        return;
    }

    if (action === 'item-delete') {
        if (!confirm('Xóa mặt hàng này khỏi đơn hàng?')) return;
        try {
            await api(API.order, `/order_items/${id}`, { method: 'DELETE' });
            toast('Đã xóa mặt hàng');
            await loadOrders();
            if (state.selectedOrderId) await loadOrderDetail(state.selectedOrderId);
        } catch (error) {
            toast(error.message, 'error');
        }
        return;
    }

    if (action === 'report-order-view') {
        await viewOrderReport(id);
        return;
    }

    if (action === 'report-order-delete') {
        if (!confirm('Xóa báo cáo đơn hàng này?')) return;
        try {
            await api(API.report, `/reports/orders/${id}`, { method: 'DELETE' });
            toast('Đã xóa báo cáo đơn hàng');
            $('#order-report-detail').classList.add('hidden');
            await loadReports();
        } catch (error) {
            toast(error.message, 'error');
        }
        return;
    }

    if (action === 'report-product-delete') {
        if (!confirm('Xóa báo cáo sản phẩm này?')) return;
        try {
            await api(API.report, `/reports/products/${id}`, { method: 'DELETE' });
            toast('Đã xóa báo cáo sản phẩm');
            await loadReports();
        } catch (error) {
            toast(error.message, 'error');
        }
    }
});

function bindEvents() {
    $('#login-form').addEventListener('submit', handleLogin);
    $('#logout-btn').addEventListener('click', handleLogout);
    $('#product-form').addEventListener('submit', handleProductSubmit);
    $('#product-cancel').addEventListener('click', resetProductForm);
    $('#order-form').addEventListener('submit', handleOrderSubmit);
    $('#flow-form').addEventListener('submit', handleFlowSubmit);
    $('#flow-product').addEventListener('change', syncFlowCost);
    $('#reports-refresh').addEventListener('click', loadReports);

    $$('#tabs button').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
}

async function init() {
    bindEvents();
    updateAuthUI();

    if (state.token) {
        const ok = await verifySession();
        if (ok) await loadActiveTab();
    }
}

document.addEventListener('DOMContentLoaded', init);
