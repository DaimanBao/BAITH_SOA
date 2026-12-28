const BASE_URL = (process.env.ORDER_SERVICE_URL || 'http://localhost:3002').replace(/\/$/, '');

// Lấy chi tiết đơn hàng (kèm order_items) từ Order Service (BTH4)
const getOrder = async (orderId, authHeader) => {
    const response = await fetch(`${BASE_URL}/orders/${orderId}`, {
        method: 'GET',
        headers: {
            Authorization: authHeader
        },
        signal: AbortSignal.timeout(5000)
    });

    if (response.status === 404) {
        return null;
    }

    if (!response.ok) {
        const error = new Error('Không thể lấy thông tin đơn hàng từ Order Service');
        error.status = (response.status === 401 || response.status === 403)
            ? response.status
            : 502;
        throw error;
    }

    return response.json();
};

module.exports = { getOrder };
