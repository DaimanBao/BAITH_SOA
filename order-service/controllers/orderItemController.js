const pool = require('../config/db');
const { getProduct } = require('../services/productService');

const isValidId = (id) => /^[1-9]\d*$/.test(String(id));

const toPositiveInt = (value) => {
    const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : null;
};

const recalcOrderTotal = async (client, orderId) => {
    const totalResult = await client.query(
        `SELECT COALESCE(SUM(total_price), 0) AS total
         FROM order_items
         WHERE order_id = $1`,
        [orderId]
    );

    const total = Number(totalResult.rows[0].total).toFixed(2);

    await client.query(
        `UPDATE orders
         SET total_amount = $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [total, orderId]
    );

    return total;
};

// GET /order_items - Lấy danh sách tất cả mặt hàng (có thể lọc ?order_id=)
const getOrderItems = async (req, res) => {
    try {
        const { order_id } = req.query;

        if (order_id !== undefined) {
            if (!isValidId(order_id)) {
                return res.status(400).json({
                    message: 'ID đơn hàng không hợp lệ'
                });
            }

            const result = await pool.query(
                'SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC',
                [order_id]
            );

            return res.status(200).json(result.rows);
        }

        const result = await pool.query('SELECT * FROM order_items ORDER BY id ASC');
        res.status(200).json(result.rows);

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi lấy danh sách mặt hàng'
        });
    }
};

// GET /order_items/:id - Lấy chi tiết một mặt hàng
const getOrderItemById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: 'ID mặt hàng không hợp lệ'
            });
        }

        const result = await pool.query(
            'SELECT * FROM order_items WHERE id = $1',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'Không tìm thấy mặt hàng trong đơn hàng'
            });
        }

        res.status(200).json(result.rows[0]);

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi lấy thông tin mặt hàng'
        });
    }
};

// POST /order_items - Tạo mặt hàng mới trong đơn hàng (kiểm tra tồn kho)
const createOrderItem = async (req, res) => {
    const client = await pool.connect();

    try {
        const { order_id, product_id, quantity, unit_price } = req.body;

        const orderId = toPositiveInt(order_id);
        const productId = toPositiveInt(product_id);
        const qty = toPositiveInt(quantity);

        if (!orderId || !productId || !qty) {
            return res.status(400).json({
                message: 'Thông tin mặt hàng không hợp lệ'
            });
        }

        const orderResult = await pool.query(
            'SELECT * FROM orders WHERE id = $1',
            [orderId]
        );

        if (orderResult.rows.length === 0) {
            return res.status(404).json({
                message: 'Không tìm thấy đơn hàng'
            });
        }

        const product = await getProduct(productId, req.headers.authorization);

        if (!product) {
            return res.status(400).json({
                message: `Không tìm thấy sản phẩm có ID ${productId}`
            });
        }

        if (Number(product.quantity) < qty) {
            return res.status(400).json({
                message: `Sản phẩm "${product.name}" không đủ tồn kho (còn ${product.quantity})`
            });
        }

        const price = unit_price === undefined ? Number(product.price) : unit_price;

        if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
            return res.status(400).json({
                message: 'Đơn giá sản phẩm không hợp lệ'
            });
        }

        const totalPrice = Number((price * qty).toFixed(2));

        await client.query('BEGIN');

        const itemResult = await client.query(
            `INSERT INTO order_items
                (order_id, product_id, product_name, quantity, unit_price, total_price)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *`,
            [orderId, productId, product.name, qty, price, totalPrice]
        );

        const orderTotal = await recalcOrderTotal(client, orderId);

        await client.query('COMMIT');

        res.status(201).json({
            message: 'Thêm mặt hàng vào đơn hàng thành công',
            item: itemResult.rows[0],
            order_total_amount: orderTotal
        });

    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error(error);

        res.status(error.status || 500).json({
            message: error.status ? error.message : 'Lỗi khi thêm mặt hàng'
        });
    } finally {
        client.release();
    }
};

// PUT /order_items/:id - Cập nhật mặt hàng
const updateOrderItem = async (req, res) => {
    const client = await pool.connect();

    try {
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: 'ID mặt hàng không hợp lệ'
            });
        }

        const existingResult = await pool.query(
            'SELECT * FROM order_items WHERE id = $1',
            [id]
        );

        if (existingResult.rows.length === 0) {
            return res.status(404).json({
                message: 'Không tìm thấy mặt hàng trong đơn hàng'
            });
        }

        const current = existingResult.rows[0];
        const { product_id, quantity, unit_price } = req.body;

        const nextProductId = product_id === undefined
            ? current.product_id
            : toPositiveInt(product_id);
        const nextQuantity = quantity === undefined
            ? current.quantity
            : toPositiveInt(quantity);
        const nextUnitPrice = unit_price === undefined
            ? Number(current.unit_price)
            : unit_price;

        if (!nextProductId || !nextQuantity) {
            return res.status(400).json({
                message: 'Thông tin mặt hàng không hợp lệ'
            });
        }

        if (typeof nextUnitPrice !== 'number' || !Number.isFinite(nextUnitPrice) || nextUnitPrice < 0) {
            return res.status(400).json({
                message: 'Đơn giá sản phẩm không hợp lệ'
            });
        }

        const product = await getProduct(nextProductId, req.headers.authorization);

        if (!product) {
            return res.status(400).json({
                message: `Không tìm thấy sản phẩm có ID ${nextProductId}`
            });
        }

        if (Number(product.quantity) < nextQuantity) {
            return res.status(400).json({
                message: `Sản phẩm "${product.name}" không đủ tồn kho (còn ${product.quantity})`
            });
        }

        const totalPrice = Number((nextUnitPrice * nextQuantity).toFixed(2));

        await client.query('BEGIN');

        const itemResult = await client.query(
            `UPDATE order_items
             SET product_id = $1,
                 product_name = $2,
                 quantity = $3,
                 unit_price = $4,
                 total_price = $5
             WHERE id = $6
             RETURNING *`,
            [
                nextProductId,
                product.name,
                nextQuantity,
                nextUnitPrice,
                totalPrice,
                id
            ]
        );

        const orderTotal = await recalcOrderTotal(client, current.order_id);

        await client.query('COMMIT');

        res.status(200).json({
            message: 'Cập nhật mặt hàng thành công',
            item: itemResult.rows[0],
            order_total_amount: orderTotal
        });

    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error(error);

        res.status(error.status || 500).json({
            message: error.status ? error.message : 'Lỗi khi cập nhật mặt hàng'
        });
    } finally {
        client.release();
    }
};

// DELETE /order_items/:id - Xóa một mặt hàng trong đơn hàng
const deleteOrderItem = async (req, res) => {
    const client = await pool.connect();

    try {
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: 'ID mặt hàng không hợp lệ'
            });
        }

        await client.query('BEGIN');

        const itemResult = await client.query(
            'DELETE FROM order_items WHERE id = $1 RETURNING *',
            [id]
        );

        if (itemResult.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({
                message: 'Không tìm thấy mặt hàng trong đơn hàng'
            });
        }

        const deletedItem = itemResult.rows[0];
        const orderTotal = await recalcOrderTotal(client, deletedItem.order_id);

        await client.query('COMMIT');

        res.status(200).json({
            message: 'Xóa mặt hàng thành công',
            item: deletedItem,
            order_total_amount: orderTotal
        });

    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi xóa mặt hàng'
        });
    } finally {
        client.release();
    }
};

module.exports = {
    getOrderItems,
    getOrderItemById,
    createOrderItem,
    updateOrderItem,
    deleteOrderItem
};
