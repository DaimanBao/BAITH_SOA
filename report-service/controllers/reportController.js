const pool = require('../config/db');
const { getOrder } = require('../services/orderService');
const { getProduct } = require('../services/productService');

const isValidId = (id) => /^[1-9]\d*$/.test(String(id));

const toPositiveInt = (value) => {
    const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : null;
};

const toNonNegativeInt = (value) => {
    const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null;
};

const isNonNegativeNumber = (value) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0;

const round2 = (value) => Number(Number(value).toFixed(2));

// ===================== BÁO CÁO ĐƠN HÀNG =====================

// GET /reports/orders
const getOrderReports = async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM orders_reports ORDER BY id ASC'
        );

        res.status(200).json(result.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi lấy danh sách báo cáo đơn hàng'
        });
    }
};

// GET /reports/orders/:id
const getOrderReportById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: 'ID báo cáo đơn hàng không hợp lệ'
            });
        }

        const result = await pool.query(
            'SELECT * FROM orders_reports WHERE id = $1',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'Không tìm thấy báo cáo đơn hàng'
            });
        }

        const productReports = await pool.query(
            'SELECT * FROM product_reports WHERE order_report_id = $1 ORDER BY id ASC',
            [id]
        );

        res.status(200).json({
            ...result.rows[0],
            product_reports: productReports.rows
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi lấy chi tiết báo cáo đơn hàng'
        });
    }
};

// POST /reports/orders
const createOrderReport = async (req, res) => {
    try {
        const { order_id, total_cost, items } = req.body;

        const orderId = toPositiveInt(order_id);

        if (!orderId) {
            return res.status(400).json({
                message: 'ID đơn hàng không hợp lệ'
            });
        }

        // Lấy dữ liệu đơn hàng từ Order Service (BTH4)
        const order = await getOrder(orderId, req.headers.authorization);

        if (!order) {
            return res.status(400).json({
                message: `Không tìm thấy đơn hàng có ID ${orderId}`
            });
        }

        const orderItems = Array.isArray(order.items) ? order.items : [];

        let totalRevenue = Number(order.total_amount);
        if (!Number.isFinite(totalRevenue)) {
            totalRevenue = orderItems.reduce(
                (sum, item) => sum + Number(item.total_price),
                0
            );
        }

        let computedCost = null;

        if (Array.isArray(items)) {
            const costMap = new Map();

            for (const item of items) {
                const productId = item ? toPositiveInt(item.product_id) : null;

                if (!productId || !isNonNegativeNumber(item.cost)) {
                    return res.status(400).json({
                        message: 'Thông tin chi phí sản phẩm không hợp lệ'
                    });
                }

                costMap.set(productId, item.cost);
            }

            computedCost = orderItems.reduce((sum, item) => {
                const cost = costMap.get(Number(item.product_id)) ?? 0;
                return sum + Number(item.quantity) * cost;
            }, 0);
        } else if (total_cost !== undefined) {
            if (!isNonNegativeNumber(total_cost)) {
                return res.status(400).json({
                    message: 'Tổng chi phí không hợp lệ'
                });
            }

            computedCost = total_cost;
        }

        const finalRevenue = round2(totalRevenue);
        const finalCost = round2(computedCost ?? 0);
        const finalProfit = round2(finalRevenue - finalCost);

        const result = await pool.query(
            `INSERT INTO orders_reports (order_id, total_revenue, total_cost, total_profit)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [orderId, finalRevenue, finalCost, finalProfit]
        );

        res.status(201).json({
            message: 'Tạo báo cáo đơn hàng thành công',
            report: result.rows[0]
        });
    } catch (error) {
        console.error(error);
        res.status(error.status || 500).json({
            message: error.status ? error.message : 'Lỗi khi tạo báo cáo đơn hàng'
        });
    }
};

// DELETE /reports/orders/:id
const deleteOrderReport = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: 'ID báo cáo đơn hàng không hợp lệ'
            });
        }

        const result = await pool.query(
            'DELETE FROM orders_reports WHERE id = $1 RETURNING *',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'Không tìm thấy báo cáo đơn hàng'
            });
        }

        res.status(200).json({
            message: 'Xóa báo cáo đơn hàng thành công',
            report: result.rows[0]
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi xóa báo cáo đơn hàng'
        });
    }
};

// ===================== BÁO CÁO SẢN PHẨM =====================

// GET /reports/products
const getProductReports = async (req, res) => {
    try {
        const { order_report_id } = req.query;

        if (order_report_id !== undefined) {
            if (!isValidId(order_report_id)) {
                return res.status(400).json({
                    message: 'ID báo cáo đơn hàng không hợp lệ'
                });
            }

            const result = await pool.query(
                'SELECT * FROM product_reports WHERE order_report_id = $1 ORDER BY id ASC',
                [order_report_id]
            );

            return res.status(200).json(result.rows);
        }

        const result = await pool.query(
            'SELECT * FROM product_reports ORDER BY id ASC'
        );

        res.status(200).json(result.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi lấy danh sách báo cáo sản phẩm'
        });
    }
};

// GET /reports/products/:id
const getProductReportById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: 'ID báo cáo sản phẩm không hợp lệ'
            });
        }

        const result = await pool.query(
            'SELECT * FROM product_reports WHERE id = $1',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'Không tìm thấy báo cáo sản phẩm'
            });
        }

        res.status(200).json(result.rows[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi lấy chi tiết báo cáo sản phẩm'
        });
    }
};

// POST /reports/products
const createProductReports = async (req, res) => {
    const client = await pool.connect();

    try {
        const body = req.body;
        let orderReportId = null;

        if (!Array.isArray(body) && body && typeof body === 'object') {
            if (body.order_report_id !== undefined && body.order_report_id !== null) {
                orderReportId = toPositiveInt(body.order_report_id);

                if (!orderReportId) {
                    return res.status(400).json({
                        message: 'ID báo cáo đơn hàng không hợp lệ'
                    });
                }
            }
        }

        let rawItems;

        if (Array.isArray(body)) {
            rawItems = body;
        } else if (body && Array.isArray(body.items)) {
            rawItems = body.items;
        } else if (body && body.product_id !== undefined) {
            rawItems = [body];
        } else {
            return res.status(400).json({
                message: 'Danh sách báo cáo sản phẩm không hợp lệ'
            });
        }

        if (rawItems.length === 0) {
            return res.status(400).json({
                message: 'Danh sách báo cáo sản phẩm rỗng'
            });
        }

        if (orderReportId) {
            const check = await pool.query(
                'SELECT id FROM orders_reports WHERE id = $1',
                [orderReportId]
            );

            if (check.rows.length === 0) {
                return res.status(400).json({
                    message: `Không tìm thấy báo cáo đơn hàng có ID ${orderReportId}`
                });
            }
        }

        const prepared = [];

        for (const item of rawItems) {
            const productId = item ? toPositiveInt(item.product_id) : null;
            const totalSold = item ? toNonNegativeInt(item.total_sold) : null;

            if (
                !productId ||
                totalSold === null ||
                !isNonNegativeNumber(item.revenue) ||
                !isNonNegativeNumber(item.cost)
            ) {
                return res.status(400).json({
                    message: 'Thông tin báo cáo sản phẩm không hợp lệ'
                });
            }

            // Xác thực sản phẩm tồn tại qua Product Service (BTH3)
            const product = await getProduct(productId, req.headers.authorization);

            if (!product) {
                return res.status(400).json({
                    message: `Không tìm thấy sản phẩm có ID ${productId}`
                });
            }

            const revenue = round2(item.revenue);
            const cost = round2(item.cost);

            prepared.push({
                product_id: productId,
                total_sold: totalSold,
                revenue,
                cost,
                profit: round2(revenue - cost)
            });
        }

        await client.query('BEGIN');

        const reports = [];

        for (const item of prepared) {
            const result = await client.query(
                `INSERT INTO product_reports
                    (order_report_id, product_id, total_sold, revenue, cost, profit)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 RETURNING *`,
                [
                    orderReportId,
                    item.product_id,
                    item.total_sold,
                    item.revenue,
                    item.cost,
                    item.profit
                ]
            );

            reports.push(result.rows[0]);
        }

        await client.query('COMMIT');

        res.status(201).json({
            message: 'Tạo báo cáo sản phẩm thành công',
            reports
        });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error(error);

        res.status(error.status || 500).json({
            message: error.status ? error.message : 'Lỗi khi tạo báo cáo sản phẩm'
        });
    } finally {
        client.release();
    }
};

// DELETE /reports/products/:id
const deleteProductReport = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: 'ID báo cáo sản phẩm không hợp lệ'
            });
        }

        const result = await pool.query(
            'DELETE FROM product_reports WHERE id = $1 RETURNING *',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'Không tìm thấy báo cáo sản phẩm'
            });
        }

        res.status(200).json({
            message: 'Xóa báo cáo sản phẩm thành công',
            report: result.rows[0]
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Lỗi khi xóa báo cáo sản phẩm'
        });
    }
};

module.exports = {
    getOrderReports,
    getOrderReportById,
    createOrderReport,
    deleteOrderReport,
    getProductReports,
    getProductReportById,
    createProductReports,
    deleteProductReport
};
