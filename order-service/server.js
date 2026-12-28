const express = require('express');
const cors = require('cors');
require('dotenv').config();

const pool = require('./config/db');

const authenticateToken = require('./middleware/authMiddleware');
const orderRoutes = require('./routes/orderRoutes');
const orderItemRoutes = require('./routes/orderItemRoutes');

const app = express();

const PORT = process.env.PORT || 3002;

app.use(cors());
app.use(express.json());

// Kiểm tra trạng thái service và database
app.get('/', async (req, res) => {
    try {
        await pool.query('SELECT 1');

        res.status(200).json({
            message: 'Order Service (BTH4) is running!',
            database: 'Connected'
        });
    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: 'Database connection failed'
        });
    }
});

// Bảo vệ toàn bộ router bằng Auth Service (BTH2)
app.use('/orders', authenticateToken, orderRoutes);
app.use('/order_items', authenticateToken, orderItemRoutes);

app.listen(PORT, () => {
    console.log(`Order Service đang chạy tại http://localhost:${PORT}`);
});
