const BASE_URL = (process.env.PRODUCT_SERVICE_URL || 'http://localhost:3001').replace(/\/$/, '');

// Lấy thông tin sản phẩm từ Product Service (BTH3)
const getProduct = async (productId, authHeader) => {
    const response = await fetch(`${BASE_URL}/products/${productId}`, {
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
        const error = new Error('Không thể lấy thông tin sản phẩm từ Product Service');
        error.status = (response.status === 401 || response.status === 403)
            ? response.status
            : 502;
        throw error;
    }

    return response.json();
};

module.exports = { getProduct };
