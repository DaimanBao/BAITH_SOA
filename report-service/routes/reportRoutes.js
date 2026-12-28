const express = require('express');

const router = express.Router();

const {
    getOrderReports,
    getOrderReportById,
    createOrderReport,
    deleteOrderReport,
    getProductReports,
    getProductReportById,
    createProductReports,
    deleteProductReport
} = require('../controllers/reportController');

// Báo cáo đơn hàng
router.get('/orders', getOrderReports);
router.get('/orders/:id', getOrderReportById);
router.post('/orders', createOrderReport);
router.delete('/orders/:id', deleteOrderReport);

// Báo cáo sản phẩm
router.get('/products', getProductReports);
router.get('/products/:id', getProductReportById);
router.post('/products', createProductReports);
router.delete('/products/:id', deleteProductReport);

module.exports = router;
