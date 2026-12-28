const pool = require('../config/db');
const { getProduct } = require('../services/productService');

const ORDER_STATUSES = ['pending', 'completed', 'cancelled'];

const isValidId = (id) => /^[1-9]\d*$/.test(String(id));

const toPositiveInt = (value) => {
    const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : null;
};

const isValidCustomer = (customerName, customerEmail) =>
    typeof customerName === 'string' &&
    customerName.trim().length > 0 &&
    customerName.length <= 255 &&
    typeof customerEmail === 'string' &&
    customerEmail.trim().length > 0 &&
    customerEmail.length <= 255 &&
    customerEmail.includes('@');

const getOrderWithItems = async (id) => {
    const orderResult = await pool.query(
        'SELECT * FROM orders WHERE id = $1',
        [id]
    );

    if (orderResult.rows.length === 0) {
        return null;
    }

    const itemsResult = await pool.query(
        'SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC',
        [id]
    );

    return {
        ...orderResult.rows[0],
        items: itemsResult.rows
    };
};

// GET /orders - Lấy danh sách đơn hàng
const getOrders = async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM orders ORDER BY id ASC');
        res.status(200).json(result.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi lấy danh sách đơn hàng'
        });
    }
};

// GET /orders/:id - Lấy chi tiết đơn hàng (kèm order_items)
const getOrderById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: 'ID đơn hàng không hợp lệ'
            });
        }

        const order = await getOrderWithItems(id);

        if (!order) {
            return res.status(404).json({
                message: 'Không tìm thấy đơn hàng'
            });
        }

        res.status(200).json(order);
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi lấy chi tiết đơn hàng'
        });
    }
};

// POST /orders - Tạo đơn hàng mới (kiểm tra tồn kho qua Product Service)
const createOrder = async (req, res) => {
    const client = await pool.connect();

    try {
        const {
            customer_name,
            customer_email,
            status = 'pending',
            items = []
        } = req.body;

        if (!isValidCustomer(customer_name, customer_email)) {
            return res.status(400).json({
                message: 'Thông tin khách hàng không hợp lệ'
            });
        }

        if (!ORDER_STATUSES.includes(status)) {
            return res.status(400).json({
                message: 'Trạng thái đơn hàng không hợp lệ'
            });
        }

        if (!Array.isArray(items)) {
            return res.status(400).json({
                message: 'Danh sách sản phẩm không hợp lệ'
            });
        }

        // Tổng số lượng yêu cầu theo từng sản phẩm
        const requestedByProduct = new Map();
        for (const item of items) {
            const productId = item ? toPositiveInt(item.product_id) : null;
            const quantity = item ? toPositiveInt(item.quantity) : null;

            if (!productId || !quantity) {
                return res.status(400).json({
                    message: 'Thông tin sản phẩm trong đơn hàng không hợp lệ'
                });
            }

            requestedByProduct.set(
                productId,
                (requestedByProduct.get(productId) || 0) + quantity
            );
        }

        // Kiểm tra tồn kho và lấy thông tin sản phẩm
        const productMap = new Map();
        for (const [productId, requestedQty] of requestedByProduct) {
            const product = await getProduct(productId, req.headers.authorization);

            if (!product) {
                return res.status(400).json({
                    message: `Không tìm thấy sản phẩm có ID ${productId}`
                });
            }

            if (Number(product.quantity) < requestedQty) {
                return res.status(400).json({
                    message: `Sản phẩm "${product.name}" không đủ tồn kho (còn ${product.quantity})`
                });
            }

            productMap.set(productId, product);
        }

        // Chuẩn bị dữ liệu order_items
        let totalAmount = 0;
        const preparedItems = [];

        for (const item of items) {
            const productId = toPositiveInt(item.product_id);
            const quantity = toPositiveInt(item.quantity);
            const product = productMap.get(productId);

            const unitPrice = item.unit_price === undefined
                ? Number(product.price)
                : item.unit_price;

            if (typeof unitPrice !== 'number' || !Number.isFinite(unitPrice) || unitPrice < 0) {
                return res.status(400).json({
                    message: 'Đơn giá sản phẩm không hợp lệ'
                });
            }

            const totalPrice = Number((unitPrice * quantity).toFixed(2));
            totalAmount += totalPrice;

            preparedItems.push({
                product_id: productId,
                product_name: product.name,
                quantity,
                unit_price: unitPrice,
                total_price: totalPrice
            });
        }

        totalAmount = Number(totalAmount.toFixed(2));

        await client.query('BEGIN');

        const orderResult = await client.query(
            `INSERT INTO orders (customer_name, customer_email, total_amount, status)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [customer_name.trim(), customer_email.trim(), totalAmount, status]
        );

        const order = orderResult.rows[0];
        const insertedItems = [];

        for (const item of preparedItems) {
            const itemResult = await client.query(
                `INSERT INTO order_items
                    (order_id, product_id, product_name, quantity, unit_price, total_price)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 RETURNING *`,
                [
                    order.id,
                    item.product_id,
                    item.product_name,
                    item.quantity,
                    item.unit_price,
                    item.total_price
                ]
            );

            insertedItems.push(itemResult.rows[0]);
        }

        await client.query('COMMIT');

        res.status(201).json({
            message: 'Tạo đơn hàng thành công',
            order: {
                ...order,
                items: insertedItems
            }
        });

    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error(error);

        res.status(error.status || 500).json({
            message: error.status ? error.message : 'Lỗi khi tạo đơn hàng'
        });
    } finally {
        client.release();
    }
};

// PUT /orders/:id - Cập nhật trạng thái / thông tin đơn hàng
const updateOrder = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: 'ID đơn hàng không hợp lệ'
            });
        }

        const existingResult = await pool.query(
            'SELECT * FROM orders WHERE id = $1',
            [id]
        );

        if (existingResult.rows.length === 0) {
            return res.status(404).json({
                message: 'Không tìm thấy đơn hàng'
            });
        }

        const current = existingResult.rows[0];
        const { customer_name, customer_email, status } = req.body;

        const nextName = customer_name === undefined ? current.customer_name : customer_name;
        const nextEmail = customer_email === undefined ? current.customer_email : customer_email;
        const nextStatus = status === undefined ? current.status : status;

        if (!isValidCustomer(nextName, nextEmail)) {
            return res.status(400).json({
                message: 'Thông tin khách hàng không hợp lệ'
            });
        }

        if (!ORDER_STATUSES.includes(nextStatus)) {
            return res.status(400).json({
                message: 'Trạng thái đơn hàng không hợp lệ'
            });
        }

        const result = await pool.query(
            `UPDATE orders
             SET customer_name = $1,
                 customer_email = $2,
                 status = $3,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $4
             RETURNING *`,
            [nextName.trim(), nextEmail.trim(), nextStatus, id]
        );

        res.status(200).json({
            message: 'Cập nhật đơn hàng thành công',
            order: result.rows[0]
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi cập nhật đơn hàng'
        });
    }
};

// DELETE /orders/:id - Xóa đơn hàng (order_items tự xóa theo CASCADE)
const deleteOrder = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: 'ID đơn hàng không hợp lệ'
            });
        }

        const result = await pool.query(
            'DELETE FROM orders WHERE id = $1 RETURNING *',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'Không tìm thấy đơn hàng'
            });
        }

        res.status(200).json({
            message: 'Xóa đơn hàng thành công',
            order: result.rows[0]
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi xóa đơn hàng'
        });
    }
};

module.exports = {
    getOrders,
    getOrderById,
    createOrder,
    updateOrder,
    deleteOrder
};
